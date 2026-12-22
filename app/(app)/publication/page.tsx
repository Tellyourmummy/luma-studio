'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Bar, Ital, Kpi, NetTag, Seg, Status, TypeTag, useToast } from '@/components/ui';
import { slideImage } from '@/components/media';
import { fmtAgo } from '@/components/BufferSettings';
import { InstaGrid } from '@/components/InstaGrid';
import { useLive, useSignedUrls } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { firstMonthId, fmtDate, isHttps, monthFromId, startOf, type Network } from '@/lib/constants';
import type { BufferPostRow, Item, NotionLink, PinBoard, Plan, Proposal, Settings } from '@/lib/types';

type Row = { key: string; date: string | null; time: string | null; network: Network; type: string; format: string; hook: string | null; item?: Item; proposal?: Proposal };
type Issue = { code: string; label: string } | null;

const BUF_LABEL: Record<string, string> = { en_cours: 'Envoi…', planifie: 'Planifié', publie: 'Publié', erreur: 'Erreur Buffer' };
const isVideo = (t: string) => t === 'reel' || t === 'video';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function issueOf(r: Row, channels: Partial<Record<Network, string>>): Issue {
  const i = r.item;
  if (!i) return { code: 'a_produire', label: 'Pas encore produit' };
  if (i.buffer_status === 'planifie' || i.buffer_status === 'publie' || i.buffer_status === 'en_cours') return null;
  if (i.status === 'visuel_manquant') return { code: 'visuel', label: 'Visuel à fournir' };
  if (i.status !== 'pret') return { code: 'pas_pret', label: 'Design pas encore prêt' };
  if (!channels[i.network]) return { code: 'compte', label: 'Compte non associé' };
  if (!i.date_iso) return { code: 'date', label: 'Sans date' };
  const due = new Date(`${i.date_iso}T${/^\d{1,2}:\d{2}/.test(i.time ?? '') ? i.time : '18:30'}:00`);
  if (due.getTime() < Date.now() + 10 * 60_000) return { code: 'date', label: 'Date passée' };
  if (isVideo(i.type) && !(i.videos ?? []).length) return { code: 'video', label: 'Vidéo à générer' };
  if (!isVideo(i.type) && !(i.slides ?? []).length) return { code: 'visuels', label: 'Visuels manquants' };
  return null;
}

function PublicationPage() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { rows: plans } = useLive<Plan>('plans', { order: 'id' });
  const { rows: settingsRows } = useLive<Settings>('settings');
  const cfg = settingsRows[0]?.buffer ?? {};
  const channels = cfg.channels ?? {};
  const configured = !!cfg.organization_id && Object.values(channels).some(Boolean);

  const first = firstMonthId(settingsRows[0]);
  const start = startOf(settingsRows[0]);
  const asked = params.get('mois');
  const monthId = (asked && asked >= start ? asked : null) || plans.find((p) => p.id >= first && ['converti', 'proposition'].includes(p.status))?.id || first;
  const month = monthFromId(monthId)?.month ?? '';
  const { rows: items, setRows: setItems } = useLive<Item>('items', { eq: ['month', month], enabled: !!month });
  const { rows: proposals } = useLive<Proposal>('proposals', { eq: ['plan_id', monthId] });
  const { rows: bposts } = useLive<BufferPostRow>('buffer_posts', { order: 'due_at' });
  const { rows: notion } = useLive<NotionLink>('notion_links');
  const notionOf = (r: Row) => { const id = r.item?.proposal_id ?? r.proposal?.id; return id ? notion.find((l) => l.proposal_id === id) : undefined; };
  const url = useSignedUrls(items.flatMap((i) => (i.slides ?? []).flatMap((s) => [s.bg, s.fg])));

  const [filter, setFilter] = useState<'tous' | 'a_planifier' | 'planifies' | 'a_regler'>('tous');
  const [view, setView] = useState<'liste' | 'grille'>('liste');
  const [run, setRun] = useState<{ done: number; total: number; label: string; errors: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Pinterest : tableau de chaque épingle (choisi par Claude, modifiable).
  const pins = items.filter((i) => i.network === 'pinterest');
  const [boards, setBoards] = useState<{ serviceId: string; name: string }[] | null>(null);
  const pinMode = cfg.pinterest_board_mode ?? 'auto';
  useEffect(() => {
    if (!pins.length || !channels.pinterest || boards) return;
    fetch('/api/buffer/pin-board').then((r) => r.json()).then((b) => setBoards(b.boards ?? [])).catch(() => setBoards([]));
  }, [pins.length, channels.pinterest, boards]);
  const pinLocked = (i: Item) => i.buffer_status === 'planifie' || i.buffer_status === 'publie' || i.buffer_status === 'en_cours';
  const pinsToChoose = pins.filter((i) => i.status === 'pret' && !i.pin_board && !pinLocked(i));
  async function setBoard(ids: string[], board: string) {
    setBusy('pins');
    let done = 0, errors = 0;
    for (let k = 0; k < ids.length; k += 40) {
      const res = await fetch('/api/buffer/pin-board', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_ids: ids.slice(k, k + 40), board }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { toast(body.error || 'Choix du tableau impossible.'); break; }
      const got = (body.boards ?? {}) as Record<string, PinBoard | { error: string }>;
      setItems((list) => list.map((x) => (got[x.id] && !('error' in got[x.id]) ? { ...x, pin_board: got[x.id] as PinBoard } : x)));
      for (const v of Object.values(got)) { if ('error' in v) errors++; else done++; }
    }
    setBusy(null);
    if (done || errors) toast(board === 'auto' ? `${done} épingle(s) rangée(s) par Claude${errors ? `, ${errors} en erreur` : ''}.` : 'Tableau enregistré.');
  }
  const stop = useRef(false);
  const uploads = useRef<number[]>([]);

  const rows: Row[] = useMemo(() => {
    const out: Row[] = items.map((i) => ({ key: i.id, date: i.date_iso, time: i.time, network: i.network, type: i.type, format: i.format, hook: i.hook, item: i }));
    const produced = new Set(items.map((i) => i.proposal_id).filter(Boolean));
    for (const p of proposals) if (p.status === 'retenue' && !p.item_id && !produced.has(p.id)) out.push({ key: p.id, date: p.date, time: p.time, network: p.network, type: p.type, format: p.format, hook: p.hook, proposal: p });
    return out.sort((a, b) => `${a.date ?? '9'}${a.time ?? ''}`.localeCompare(`${b.date ?? '9'}${b.time ?? ''}`));
  }, [items, proposals]);

  const issues = useMemo(() => Object.fromEntries(rows.map((r) => [r.key, issueOf(r, channels)])), [rows, channels]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = rows.filter((r) => r.item && !issues[r.key] && !r.item.buffer_status || (r.item?.buffer_status === 'erreur' && !issues[r.key]));
  const planned = rows.filter((r) => r.item?.buffer_status === 'planifie' || r.item?.buffer_status === 'en_cours');
  const published = rows.filter((r) => r.item?.buffer_status === 'publie');
  const toFix = rows.filter((r) => issues[r.key] || r.item?.buffer_status === 'erreur');
  const postOf = (i?: Item) => (i?.buffer_post_ids ?? []).map((id) => bposts.find((p) => p.id === id)).find(Boolean);

  const shown = rows.filter((r) => filter === 'tous' ? true
    : filter === 'a_planifier' ? ready.includes(r)
    : filter === 'planifies' ? planned.includes(r) || published.includes(r)
    : toFix.includes(r));

  /** Compose les écrans en JPEG, les dépose dans le stockage puis demande la planification. */
  async function scheduleOne(i: Item) {
    const paths: string[] = [];
    if (!isVideo(i.type)) {
      const slides = i.network === 'pinterest' ? i.slides.slice(0, 1) : i.slides;
      // Buffer accepte 30 envois de fichiers par minute : on garde de la marge.
      const now = Date.now();
      uploads.current = uploads.current.filter((t) => now - t < 60_000);
      if (uploads.current.length + slides.length > 24) await sleep(60_000 - (now - uploads.current[0]) + 500);
      for (let k = 0; k < slides.length; k++) {
        const blob = await slideImage(slides[k], 'image/jpeg', 0.92);
        const path = `buffer/${i.id}/${k + 1}.jpg`;
        const { error } = await supabase().storage.from('media').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
        if (error) throw new Error('Dépôt de l’image impossible : ' + error.message);
        paths.push(path);
      }
      uploads.current.push(...slides.map(() => Date.now()));
    } else uploads.current.push(Date.now());
    const res = await fetch('/api/buffer/schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_id: i.id, paths }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(body.error || `Erreur ${res.status}`) as Error & { status?: number }; e.status = res.status; throw e; }
  }

  async function scheduleAll(list: Row[]) {
    const todo = list.map((r) => r.item!).filter(Boolean);
    if (!todo.length) return;
    stop.current = false;
    let errors = 0;
    for (let k = 0; k < todo.length; k++) {
      if (stop.current) break;
      const i = todo[k];
      setRun({ done: k, total: todo.length, errors, label: `${fmtDate(i.date_iso)} · ${i.network} · ${String(i.hook ?? '').replace(/\*/g, '').slice(0, 60)}` });
      try { await scheduleOne(i); } catch (e) {
        errors++;
        const err = e as Error & { status?: number };
        if (err.status === 429 || err.status === 503 || err.status === 401) { toast(err.message); break; }
      }
    }
    setRun(null);
    toast(stop.current ? 'Planification arrêtée.' : errors ? `Planification terminée : ${errors} contenu(s) en erreur, voir « À régler ».` : 'Tous les contenus sont planifiés sur Buffer.');
  }

  async function single(i: Item) {
    setBusy(i.id);
    try { await scheduleOne(i); toast('Contenu planifié sur Buffer.'); } catch (e) { toast((e as Error).message); }
    setBusy(null);
  }
  async function remove(i: Item) {
    setBusy(i.id);
    const res = await fetch('/api/buffer/unschedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_id: i.id }) });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    toast(res.ok ? 'Retiré de Buffer.' : body.error || 'Retrait impossible.');
  }
  async function sync() {
    setBusy('sync');
    const res = await fetch('/api/buffer/sync', { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    toast(!res.ok ? body.error || 'Actualisation impossible.' : body.skipped === 'recent' ? 'Déjà actualisé il y a moins de 10 minutes.' : body.skipped ? 'Buffer n’est pas encore configuré.' : 'État des posts actualisé.');
  }

  const months = useMemo(() => {
    const ids = new Set(plans.filter((p) => p.id >= start && (p.status === 'converti' || p.batch_id)).map((p) => p.id));
    ids.add(monthId);
    return [...ids].sort();
  }, [plans, monthId, start]);

  return (
    <>
      <Bar crumb="Diffuser" title={<>Publication <span className="note" style={{ fontWeight: 400, fontSize: 14 }}>{month}</span></>}>
        <select aria-label="Mois" value={monthId} onChange={(e) => router.replace(`/publication?mois=${e.target.value}`)} style={{ minHeight: 36 }}>
          {months.map((id) => <option key={id} value={id}>{monthFromId(id)?.month}</option>)}
        </select>
        <button type="button" onClick={sync} disabled={busy === 'sync' || !configured}>{busy === 'sync' ? 'Actualisation…' : 'Actualiser'}</button>
        {pinMode === 'auto' && channels.pinterest && pinsToChoose.length > 0 && <button type="button" disabled={busy === 'pins'} onClick={() => setBoard(pinsToChoose.map((i) => i.id), 'auto')} title="Claude range chaque épingle dans le tableau le plus pertinent ; tu peux ensuite changer">{busy === 'pins' ? 'Claude choisit…' : `Choisir les tableaux Pinterest (${pinsToChoose.length})`}</button>}
        <button type="button" className="pri" disabled={!configured || !ready.length || !!run} onClick={() => scheduleAll(ready)}>Planifier sur Buffer ({ready.length})</button>
      </Bar>
      <main className="content">
        {settingsRows.length > 0 && !configured && (
          <div className="genbox">Buffer n’est pas encore branché. Ajoute la clé dans Vercel puis associe les comptes dans <Link href="/reglages#buffer">Réglages → Buffer</Link>.</div>
        )}
        <div className="kpis">
          <Kpi n={rows.length} label="contenus du mois" />
          <Kpi n={ready.length} label="prêts à planifier" />
          <Kpi n={planned.length} label="planifiés" color="var(--info)" />
          <Kpi n={published.length} label="publiés" color="var(--ok)" />
          <Kpi n={toFix.length} label="à régler" color={toFix.length ? 'var(--warn)' : undefined} />
        </div>
        {rows.length > 0 && <div className="pbar" role="img" aria-label={`${planned.length + published.length} sur ${rows.length} planifiés`}><span style={{ width: `${((planned.length + published.length) / rows.length) * 100}%` }} /></div>}

        {run && (
          <section className="panel runbox" aria-live="polite">
            <div className="acts">
              <b>Planification {run.done + 1}/{run.total}</b>
              <span className="note" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{run.label}</span>
              {run.errors > 0 && <span className="st erreur">{run.errors} erreur(s)</span>}
              <button type="button" className="sm" onClick={() => { stop.current = true; }}>Arrêter</button>
            </div>
            <div className="pbar"><span style={{ width: `${(run.done / run.total) * 100}%` }} /></div>
            <span className="note">Garde cette page ouverte pendant l’envoi (les images sont préparées par ton navigateur).</span>
          </section>
        )}

        <section className="panel">
          <div className="ptitle">
            <h2>Calendrier de publication</h2>
            <Seg value={view} onChange={setView} label="Affichage" options={[['liste', 'Liste'], ['grille', 'Grille Instagram']]} />
            <span style={{ flex: 1 }} />
            {view === 'liste' && <Seg value={filter} onChange={setFilter} label="Filtre" options={[['tous', 'Tous'], ['a_planifier', `À planifier (${ready.length})`], ['planifies', `Planifiés (${planned.length + published.length})`], ['a_regler', `À régler (${toFix.length})`]]} />}
          </div>
          {view === 'grille' ? <InstaGrid items={items} proposals={proposals} url={url} /> : !shown.length ? <p className="pbody note">{rows.length ? 'Rien dans ce filtre.' : `Aucun contenu retenu pour ${month}.`}</p> : (
            <div className="scroll"><table className="pubtable">
              <thead><tr><th>Date</th><th>Réseau</th><th>Format</th><th>Accroche</th><th>Buffer</th><th style={{ width: 1 }}><span className="hide">Actions</span></th></tr></thead>
              <tbody>{shown.map((r) => {
                const i = r.item, iss = issues[r.key], post = postOf(i), nl = notionOf(r);
                const thumb = i?.slides?.[0] ? url(i.slides[0].bg) : null;
                return (
                  <tr key={r.key}>
                    <td className="nowrap">{fmtDate(r.date)}<span className="note"> · {r.time || '18:30'}</span></td>
                    <td><NetTag n={r.network} /></td>
                    <td><TypeTag type={r.type} format={r.format} /></td>
                    <td>
                      <div className="pubhook">
                        {thumb ? <img src={thumb} alt="" /> : <span className="ph" />}
                        <span>{r.hook ? <span className="hook"><Ital text={r.hook} /></span> : <span className="note">Sans accroche</span>}
                          {i && <Link className="note sub" href={`/batchs/${i.batch_id}`}>Voir dans le batch</Link>}
                          {nl && isHttps(nl.page_url) && <a className="note sub" href={nl.page_url} target="_blank" rel="noopener noreferrer">Notion{nl.notion_state ? ` : ${nl.notion_state}` : ''} ↗</a>}
                          {i && i.network === 'pinterest' && channels.pinterest && (
                            <span className="pinboard" title={i.pin_board?.reason ?? undefined}>
                              <select aria-label="Tableau Pinterest" value={i.pin_board?.id ?? ''} disabled={pinLocked(i) || busy === 'pins' || !boards}
                                onChange={(e) => setBoard([i.id], e.target.value || 'auto')}>
                                <option value="">{pinMode === 'auto' ? 'Tableau : choisi par Claude à la planification' : 'Tableau des réglages'}</option>
                                {(boards ?? []).map((b) => <option key={b.serviceId} value={b.serviceId}>{b.name}</option>)}
                                {i.pin_board && !(boards ?? []).some((b) => b.serviceId === i.pin_board!.id) && <option value={i.pin_board.id}>{i.pin_board.name}</option>}
                              </select>
                              {i.pin_board && <span className="note">{i.pin_board.by === 'claude' ? 'choisi par Claude' : 'choisi par l’équipe'}</span>}
                            </span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td>
                      {i?.buffer_status ? <Status s={i.buffer_status === 'planifie' ? 'en_cours' : i.buffer_status === 'publie' ? 'termine' : i.buffer_status === 'en_cours' ? 'demande' : 'erreur'} label={BUF_LABEL[i.buffer_status]} />
                        : iss ? <Status s={iss.code === 'a_produire' || iss.code === 'pas_pret' ? 'en_attente' : 'a_reprendre'} label={iss.label} />
                        : <Status s="proposee" label="Prêt à planifier" />}
                      {i?.buffer_status === 'erreur' && i.buffer_error && <div className="note err">{i.buffer_error}</div>}
                      {i && i.buffer_status !== 'erreur' && iss && i.buffer_status == null && iss.code === 'video' && <Link className="note sub" href={`/batchs/${i.batch_id}`}>Générer les vidéos dans le batch</Link>}
                    </td>
                    <td className="nowrap">
                      {post?.external_link && <a className="btn sm ghost" href={post.external_link} target="_blank" rel="noopener noreferrer" title="Voir la publication"><ExternalLink size={14} /></a>}
                      {i && !iss && (!i.buffer_status || i.buffer_status === 'erreur') && <button type="button" className="sm" disabled={!!run || busy === i.id || !configured} onClick={() => single(i)}>{busy === i.id ? '…' : 'Planifier'}</button>}
                      {i && i.buffer_status === 'planifie' && <>
                        <button type="button" className="sm ghost" disabled={!!run || busy === i.id} onClick={() => single(i)} title="Renvoie les visuels et la légende actuels">Replanifier</button>
                        <button type="button" className="sm ghost danger" disabled={!!run || busy === i.id} onClick={() => remove(i)}>Retirer</button>
                      </>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
        {configured && <p className="note">États Buffer actualisés chaque matin et à la demande (dernière actualisation : {fmtAgo(cfg.last_sync)}). Les posts sont programmés en publication automatique à l’heure indiquée (heure de Madrid).</p>}
      </main>
    </>
  );
}

export default function Publication() {
  return <Suspense fallback={null}><PublicationPage /></Suspense>;
}
