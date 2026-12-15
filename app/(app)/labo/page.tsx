'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Check, ExternalLink, FlaskConical, RotateCcw, X } from 'lucide-react';
import { Bar, ConfirmButton, Dialog, Kpi, NetTag, Status, useToast } from '@/components/ui';
import { useLive, useSignedUrls } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import type { BufferPostRow, Item, LabRun, Layout, Settings } from '@/lib/types';

type Tab = 'valider' | 'catalogue' | 'ecartes' | 'runs';
type M = Record<string, number>;

const FORMAT: Record<Layout['format'], string> = { post: 'Post 4:5', story: 'Story 9:16', tiktok: 'TikTok 9:16', pin: 'Épingle 2:3' };
const ROLE: Record<Layout['role'], string> = { couverture: 'Couverture', interieur: 'Slide intérieure', fin: 'Slide de fin', seul: 'Visuel seul' };
const fmtDay = (d?: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const pct = (v?: number) => (v === undefined ? '—' : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);
const nf = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const interactions = (m: M) => ['reactions', 'likes', 'comments', 'shares', 'saves', 'reposts'].reduce((a, k) => a + (typeof m[k] === 'number' && !(k === 'likes' && typeof m.reactions === 'number') ? m[k] : 0), 0);

type Perf = { uses: number; published: number; rate?: number; views: number; inter: number; rateSum: number; rateN: number };

export default function Labo() {
  const toast = useToast();
  const { rows: layouts, loading, setRows: setLayouts } = useLive<Layout>('layouts', { order: 'code' });
  const { rows: runs, setRows: setRuns } = useLive<LabRun>('lab_runs', { order: 'id', ascending: false });
  const { rows: items } = useLive<Item>('items');
  const { rows: bposts } = useLive<BufferPostRow>('buffer_posts');
  const { rows: settingsRows } = useLive<Settings>('settings');
  const settings = settingsRows[0];
  const [tab, setTab] = useState<Tab | null>(null);
  const [zoom, setZoom] = useState<Layout | null>(null);
  const [launch, setLaunch] = useState(false);

  const byStatus = (s: Layout['status'][]) => layouts.filter((l) => s.includes(l.status));
  const pending = byStatus(['proposee']);
  const catalogue = byStatus(['validee']);
  const ecartes = byStatus(['refusee', 'retiree']);
  const current = tab ?? (pending.length ? 'valider' : 'catalogue');
  const active = runs.find((r) => r.status === 'demande' || r.status === 'en_cours');

  // Aperçus : fichiers du site (« /labo/… ») ou fichiers du stockage (runs suivants).
  const signed = useSignedUrls(layouts.map((l) => (l.preview_url && !l.preview_url.startsWith('/') ? l.preview_url : null)));
  const src = (l: Layout) => (!l.preview_url ? null : l.preview_url.startsWith('/') ? l.preview_url : signed(l.preview_url));

  // Performance : contenus qui utilisent le modèle, et leurs posts Buffer publiés.
  const perf = useMemo(() => {
    const posts = new Map<string, BufferPostRow[]>();
    for (const p of bposts) if (p.item_id) posts.set(p.item_id, [...(posts.get(p.item_id) ?? []), p]);
    const out = new Map<string, Perf>();
    const rates: number[] = [];
    for (const p of bposts) if (p.status === 'sent' && typeof p.metrics?.engagementRate === 'number') rates.push(p.metrics.engagementRate);
    for (const it of items) for (const code of new Set(it.layouts ?? [])) {
      const o = out.get(code) ?? { uses: 0, published: 0, views: 0, inter: 0, rateSum: 0, rateN: 0 };
      o.uses += 1;
      const sent = (posts.get(it.id) ?? []).filter((p) => p.status === 'sent');
      if (sent.length) o.published += 1;
      for (const p of sent) {
        const m = p.metrics ?? {};
        o.views += m.views ?? m.impressions ?? 0;
        o.inter += interactions(m);
        if (typeof m.engagementRate === 'number') { o.rateSum += m.engagementRate; o.rateN += 1; }
      }
      o.rate = o.rateN ? o.rateSum / o.rateN : undefined;
      out.set(code, o);
    }
    const avg = rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : undefined;
    return { by: out, avg };
  }, [items, bposts]);

  async function decide(l: Layout, status: Layout['status']) {
    const { data: auth } = await supabase().auth.getUser();
    const { error } = await supabase().from('layouts').update({ status, decided_by: auth.user?.id ?? null, decided_at: new Date().toISOString() }).eq('code', l.code);
    if (error) return toast('Enregistrement impossible : ' + error.message);
    setLayouts((x) => x.map((y) => (y.code === l.code ? { ...y, status } : y)));
    toast(status === 'validee' ? `${l.code} validé : il entre dans les prochaines créations.` : status === 'refusee' ? `${l.code} refusé.` : status === 'retiree' ? `${l.code} retiré du catalogue.` : `${l.code} remis à valider.`);
  }
  async function saveFeedback(l: Layout, feedback: string) {
    if ((l.feedback ?? '') === feedback) return;
    const { error } = await supabase().from('layouts').update({ feedback: feedback.trim() || null }).eq('code', l.code);
    if (!error) setLayouts((x) => x.map((y) => (y.code === l.code ? { ...y, feedback: feedback.trim() || null } : y)));
    toast(error ? 'Commentaire non enregistré : ' + error.message : 'Commentaire enregistré : le labo le lira au prochain run.');
  }

  async function cancelRun(r: LabRun) {
    const has = layouts.some((l) => l.run_id === r.id);
    const q = has ? supabase().from('lab_runs').update({ status: 'a_valider', error: null }).eq('id', r.id) : supabase().from('lab_runs').delete().eq('id', r.id);
    const { error } = await q;
    if (error) return toast('Annulation impossible : ' + error.message);
    setRuns((x) => (has ? x.map((y) => (y.id === r.id ? { ...y, status: 'a_valider' as const, error: null } : y)) : x.filter((y) => y.id !== r.id)));
    toast(has ? `${r.id} arrêté : ses modèles déjà livrés restent à valider.` : `${r.id} annulé.`);
  }
  const runOf = (id: string | null) => runs.find((r) => r.id === id);
  const groups = useMemo(() => {
    const g = new Map<string, Layout[]>();
    for (const l of pending) g.set(l.run_id ?? '—', [...(g.get(l.run_id ?? '—') ?? []), l]);
    return [...g.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [pending]);

  const card = (l: Layout, mode: Tab) => {
    const p = perf.by.get(l.code);
    const s = src(l);
    return (
      <article key={l.code} className="card labcard">
        <button type="button" className="labthumb" onClick={() => setZoom(l)} aria-label={`Agrandir l’aperçu de ${l.code} ${l.name}`}>
          {s ? <img src={s} alt={`Aperçu du modèle ${l.name} : démo et titre long`} loading="lazy" /> : <span className="ph">Aperçu en cours d’export</span>}
        </button>
        <div className="cbody">
          <div className="labhead"><span className="code">{l.code}</span><b>{l.name}</b>{mode !== 'valider' && <Status s={l.status} />}</div>
          <div className="labmeta">
            <span className="chip">{FORMAT[l.format]}</span><span className="chip">{ROLE[l.role]}</span>
            {l.networks.map((n) => <NetTag key={n} n={n} />)}
          </div>
          {l.description && <p className="labdesc">{l.description}</p>}
          <details className="labfields"><summary>Champs à remplir ({Object.keys(l.fields ?? {}).length})</summary>
            <ul>{Object.entries(l.fields ?? {}).map(([k, v]) => <li key={k}><code>{k}</code> {v}</li>)}</ul>
          </details>
          {mode === 'catalogue' && (
            <div className="labperf" aria-label="Utilisation et résultats">
              <span><b>{p?.uses ?? 0}</b> contenu{(p?.uses ?? 0) > 1 ? 's' : ''}</span>
              <span><b>{p?.published ?? 0}</b> publié{(p?.published ?? 0) > 1 ? 's' : ''}</span>
              {p?.published ? <>
                <span title="Taux d’engagement moyen des posts publiés avec ce modèle">Engagement <b>{pct(p.rate)}</b>{perf.avg !== undefined && <em> · compte {pct(perf.avg)}</em>}</span>
                <span>Vues <b>{nf.format(p.views)}</b> · interactions <b>{nf.format(p.inter)}</b></span>
              </> : <span className="note">Pas encore de résultats</span>}
            </div>
          )}
          {(mode === 'valider' || l.feedback) && (
            <label className="labfb">Commentaire pour le labo
              <textarea rows={2} defaultValue={l.feedback ?? ''} placeholder={mode === 'valider' ? 'Ex. : garder la pastille mais titre plus grand ; à tester en story' : ''} onBlur={(e) => saveFeedback(l, e.target.value)} />
            </label>
          )}
          <div className="cacts">
            {mode === 'valider' && <>
              <button type="button" className="sm pri" onClick={() => decide(l, 'validee')}><Check size={15} />Valider</button>
              <button type="button" className="sm" onClick={() => decide(l, 'refusee')}><X size={15} />Refuser</button>
            </>}
            {mode === 'catalogue' && <button type="button" className="sm ghost" onClick={() => decide(l, 'retiree')}>Retirer du catalogue</button>}
            {mode === 'ecartes' && <>
              <button type="button" className="sm" onClick={() => decide(l, 'validee')}><Check size={15} />Valider</button>
              <button type="button" className="sm ghost" onClick={() => decide(l, 'proposee')}><RotateCcw size={14} />Remettre à valider</button>
            </>}
            {l.figma_url && <a className="btn sm ghost" href={l.figma_url} target="_blank" rel="noreferrer">Figma<ExternalLink size={13} /></a>}
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <Bar crumb="Produire" title="Labo">
        <button type="button" className="pri" disabled={!!active} onClick={() => setLaunch(true)} title={active ? `${active.id} en cours` : undefined}><FlaskConical size={16} />Lancer un run</button>
      </Bar>
      <main className="content">
        <p className="note" style={{ margin: 0, maxWidth: 760 }}>
          Le labo invente de nouvelles mises en page à la charte (testées avec un titre long et contrôlées : styles, couleurs, marges).
          Un modèle n’entre dans les créations qu’une fois <b>validé</b> ; Claude varie ensuite les modèles d’un post à l’autre et suit leurs résultats.
          {settings && <> {settings.lab_auto ? <>Run automatique le {settings.lab_day} de chaque mois ({settings.lab_count} modèles).</> : <>Run automatique désactivé.</>} <Link href="/reglages#labo">Régler</Link></>}
        </p>
        <div className="kpis">
          <Kpi n={pending.length} label="à valider" color={pending.length ? 'var(--warn)' : undefined} />
          <Kpi n={catalogue.length} label="modèles validés" />
          <Kpi n={[...perf.by.keys()].filter((c) => catalogue.some((l) => l.code === c)).length} label="déjà utilisés" />
          <Kpi n={runs.length} label="runs" />
        </div>
        {active && (
          <div className="panel" role="status" style={{ padding: "12px 16px", fontSize: 14 }}>
            <Status s={active.status} /> <b>{active.title ?? active.id}</b> — {active.count} modèles demandés le {fmtDay(active.requested_at)}.
            {active.error ? <span className="errtxt"> {active.error}</span> : <span className="note"> Claude les dessine dans Figma ; ils arriveront ici à valider (alerte Slack).</span>}
            {' '}<ConfirmButton className="sm ghost" label="Confirmer l’annulation ?" onConfirm={() => cancelRun(active)}>Annuler ce run</ConfirmButton>
          </div>
        )}

        <section className="panel">
          <div className="tabs" role="tablist" aria-label="Modèles">
            {([['valider', 'À valider', pending.length], ['catalogue', 'Catalogue', catalogue.length], ['ecartes', 'Refusés et retirés', ecartes.length], ['runs', 'Runs', runs.length]] as [Tab, string, number][]).map(([k, label, n]) => (
              <button key={k} type="button" role="tab" aria-selected={current === k} onClick={() => setTab(k)}>{label} <span className="n">{n}</span></button>
            ))}
          </div>
          <div className="labbody">
            {loading && <p className="note">Chargement…</p>}
            {!loading && current === 'valider' && (pending.length === 0
              ? <div className="empty">Rien à valider. Lance un run pour recevoir de nouveaux modèles.</div>
              : groups.map(([rid, list]) => {
                const r = runOf(rid);
                return (
                  <div key={rid} className="labgroup">
                    <div className="labgh">
                      <h2>{r?.title ?? rid}</h2>
                      <span className="note">{list.length} modèle{list.length > 1 ? 's' : ''} · {fmtDay(r?.finished_at ?? r?.requested_at)}</span>
                      {r?.figma_page_url && <a className="btn sm ghost" href={r.figma_page_url} target="_blank" rel="noreferrer">Page Figma du run<ExternalLink size={13} /></a>}
                    </div>
                    {r?.notes && <p className="note" style={{ margin: 0 }}>{r.notes}</p>}
                    <div className="labgrid">{list.map((l) => card(l, 'valider'))}</div>
                  </div>
                );
              }))}
            {!loading && current === 'catalogue' && (catalogue.length === 0
              ? <div className="empty">Aucun modèle validé pour l’instant : les créations utilisent les recettes de base du design system.</div>
              : <div className="labgrid">{catalogue.map((l) => card(l, 'catalogue'))}</div>)}
            {!loading && current === 'ecartes' && (ecartes.length === 0
              ? <div className="empty">Aucun modèle refusé ou retiré.</div>
              : <div className="labgrid">{ecartes.map((l) => card(l, 'ecartes'))}</div>)}
            {!loading && current === 'runs' && (runs.length === 0 ? <div className="empty">Aucun run.</div> : (
              <div className="scroll"><table>
                <thead><tr><th>Run</th><th>Statut</th><th>Modèles</th><th>Demandé le</th><th>Origine</th><th>Ce qui était demandé</th><th><span className="hide">Liens</span></th></tr></thead>
                <tbody>{runs.map((r) => {
                  const mine = layouts.filter((l) => l.run_id === r.id);
                  return (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 500 }}>{r.title ?? r.id}<div className="note">{r.id}</div></td>
                      <td><Status s={r.status} />{r.error && <div className="errtxt">{r.error}</div>}</td>
                      <td className="nowrap">{mine.length ? <>{mine.filter((l) => l.status === 'validee').length} validé(s) / {mine.length}</> : r.count + ' demandés'}</td>
                      <td className="note nowrap">{fmtDay(r.requested_at)}</td>
                      <td className="note">{r.source === 'cron' ? 'Automatique' : 'Studio'}</td>
                      <td className="note" style={{ maxWidth: 360 }}>{r.notes ?? '—'}</td>
                      <td>{r.figma_page_url && <a className="btn sm ghost" href={r.figma_page_url} target="_blank" rel="noreferrer">Figma<ExternalLink size={13} /></a>}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            ))}
          </div>
        </section>
      </main>

      {zoom && (
        <Dialog title={<>{zoom.code} · {zoom.name}</>} onClose={() => setZoom(null)}
          extra={zoom.figma_url ? <a className="btn sm ghost" href={zoom.figma_url} target="_blank" rel="noreferrer">Ouvrir dans Figma<ExternalLink size={13} /></a> : undefined}>
          {src(zoom) && <img src={src(zoom)!} alt={`Aperçu du modèle ${zoom.name}`} style={{ width: '100%', height: 'auto', borderRadius: 10, background: '#F3EEE8' }} />}
          <p className="note" style={{ margin: 0 }}>À gauche le contenu de démonstration, à droite le test avec un titre long. Les photos définitives sont générées à la production.</p>
        </Dialog>
      )}
      {launch && <LaunchDialog defaultCount={settings?.lab_count ?? 6} onClose={() => setLaunch(false)} />}
    </>
  );
}

function LaunchDialog({ defaultCount, onClose }: { defaultCount: number; onClose: () => void }) {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [count, setCount] = useState(defaultCount);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<{ text: string; message: string } | null>(null);

  async function go() {
    setBusy(true);
    try {
      const res = await fetch('/api/labo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes, count }) });
      const body = await res.json();
      if (!res.ok) toast(body.error || 'Lancement impossible.');
      else if (body.ok) { toast(`${body.id} lancé : Claude dessine ${count} modèles dans Figma.`, 6000); onClose(); }
      else setManual({ text: body.text, message: body.error });
    } catch { toast('Lancement impossible.'); }
    setBusy(false);
  }

  if (manual) return (
    <Dialog title="Lancement à faire à la main" narrow onClose={onClose}>
      <div className="errbox">{manual.message}</div>
      <p style={{ margin: 0 }}>Le run est créé. Colle ce texte dans la routine « Luma Studio — Production » (claude.ai/code/routines → Exécuter) :</p>
      <div className="pre">{manual.text}</div>
      <div className="acts">
        <button type="button" className="pri" onClick={() => { navigator.clipboard?.writeText(manual.text); toast('Copié.'); }}>Copier</button>
        <button type="button" onClick={onClose}>Fermer</button>
      </div>
    </Dialog>
  );

  return (
    <Dialog title="Lancer un run du labo" narrow onClose={onClose}>
      <p style={{ margin: 0 }}>Claude relit la charte, les modèles déjà validés ou refusés (et vos commentaires), les résultats publiés, puis dessine de nouveaux modèles dans Figma. Ils arrivent ici à valider.</p>
      <label>Ce que tu veux explorer (facultatif)
        <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex. : plus de formats TikTok type « fausse conversation », des couvertures sans photo, une slide de fin qui pousse à l’enregistrement…" />
      </label>
      <label>Nombre de modèles
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 4, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}</select>
      </label>
      <p className="note" style={{ margin: 0 }}>Une alerte Slack prévient quand les modèles sont prêts. Aucune photo n’est générée (crédits Figma AI préservés) : les aperçus utilisent une photo de démonstration.</p>
      <div className="acts">
        <button type="button" className="pri" disabled={busy} onClick={go}>{busy ? 'Lancement…' : 'Lancer le run'}</button>
        <button type="button" onClick={onClose}>Annuler</button>
      </div>
    </Dialog>
  );
}
