'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Bar, ConfirmButton, Dialog, Ital, Kpi, NetTag, Seg, Status, TypeTag, useToast } from '@/components/ui';
import { useLaunch } from '@/components/Launch';
import { CaptionEditor } from '@/components/CaptionEditor';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { briefOf, ensurePlan } from '@/lib/plans';
import {
  DEFAULT_NETWORKS, DEFAULT_VOLUMES, JOURS, KIND, NET, NET_KINDS, NETWORKS, PRIO, RHYTHMS, fmtDate, fromKind, isoDay, kindOf, monthFromId, plain,
  type Kind, type Network, type Rhythm,
} from '@/lib/constants';
import type { Brief, Plan, Proposal, RhythmLine, Settings, Topic } from '@/lib/types';


export default function MonthPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const m = monthFromId(id);
  const { rows: plans } = useLive<Plan>('plans', { order: 'id' });
  const { rows: props } = useLive<Proposal>('proposals', { eq: ['plan_id', id] });
  const { rows: settingsRows } = useLive<Settings>('settings');
  const toast = useToast();
  const { launch, dialog } = useLaunch();
  const p = plans.find((x) => x.id === id);
  const settings = settingsRows[0];
  const [net, setNet] = useState<Network>('instagram');
  const [view, setView] = useState<'calendrier' | 'liste' | 'tendances'>('calendrier');
  const [kf, setKf] = useState<'tous' | Kind>('tous');
  const [editProp, setEditProp] = useState<Proposal | { new: true; date: string } | null>(null);
  const [editTopic, setEditTopic] = useState<Topic | 'new' | null>(null);
  const [redo, setRedo] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!m) return <main className="content"><p className="empty">Mois introuvable.</p></main>;

  const list = props.slice().sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const st = p?.status ?? 'vide';
  const brief = briefOf(p);
  const locked = st === 'en_preparation';
  const retained = list.filter((x) => x.status === 'retenue');
  const toAdd = retained.filter((x) => !x.item_id);
  const nets = NETWORKS.filter((n) => (brief.networks ?? DEFAULT_NETWORKS).includes(n.id) || list.some((x) => x.network === n.id));
  const netList = list.filter((x) => x.network === net && (kf === 'tous' || kindOf(x.type, x.format) === kf));

  async function saveBrief(next: Brief) {
    try {
      await ensurePlan(id, plans, { brief: next } as Partial<Plan>);
      return true;
    } catch (e) {
      toast('Enregistrement impossible : ' + (e instanceof Error ? e.message : ''));
      return false;
    }
  }
  async function run(mode: 'preparer' | 'mettre_a_jour' | 'refaire', next: Brief) {
    setBusy(true);
    if (await saveBrief(next)) await launch({ kind: 'strategie', mode, targets: [id] });
    setBusy(false);
  }
  async function setStatus(x: Proposal, status: Proposal['status']) {
    const { error } = await supabase().from('proposals').update({ status }).eq('id', x.id);
    if (error) toast('Enregistrement impossible : ' + error.message);
  }
  async function bulk(status: 'retenue' | 'proposee', allNetworks = false) {
    const ids = list.filter((x) => !x.item_id && x.status !== status && (status === 'proposee' || x.status !== 'ecartee') && (allNetworks || x.network === net)).map((x) => x.id);
    if (!ids.length) return;
    const { error } = await supabase().from('proposals').update({ status }).in('id', ids);
    if (error) toast('Enregistrement impossible : ' + error.message);
  }
  async function toBatch(launchNow = false) {
    if (!p || !toAdd.length) return;
    setBusy(true);
    const sb = supabase();
    try {
      let batchId = p.batch_id;
      let base = 0;
      if (batchId) {
        const { data } = await sb.from('batches').select('item_count').eq('id', batchId).maybeSingle();
        if (!data) batchId = null; else base = data.item_count ?? 0;
      }
      if (!batchId) {
        batchId = 'b' + Date.now().toString(36);
        const { error } = await sb.from('batches').insert({ id: batchId, name: p.name || `Stratégie ${p.month}`, month: p.month, source: `Stratégie ${p.month}`, plan_id: p.id, item_count: 0 });
        if (error) throw error;
      }
      const topicById = Object.fromEntries(brief.topics.map((t) => [t.id, t]));
      const rows = toAdd.map((x, k) => {
        const t = x.topic_id ? topicById[x.topic_id] : null;
        const notes = [x.notes, t ? `Sujet imposé : ${t.title}${t.details ? ` (${t.details})` : ''}` : '', x.hook ? `Accroche proposée : ${plain(x.hook)}` : '', x.trend ? `Tendance : ${x.trend}` : '', x.objective ? `Objectif : ${x.objective}` : '', x.pillar ? `Pilier : ${x.pillar}` : ''].filter(Boolean).join(' · ');
        return {
          id: `${batchId}-${String(base + k + 1).padStart(3, '0')}`, batch_id: batchId, idx: base + k + 1, network: x.network, type: x.type, format: x.format,
          caption: x.caption, ...(x.pin_title ? { pin_title: x.pin_title } : {}), hook: x.hook, month: p.month, date_iso: x.date, time: x.time, notes, proposal_id: x.id,
          animated: x.type === 'reel' || x.type === 'video',
        };
      });
      const { error: e1 } = await sb.from('items').insert(rows);
      if (e1) throw e1;
      for (let k = 0; k < rows.length; k++) await sb.from('proposals').update({ item_id: rows[k].id, batch_id: batchId }).eq('id', toAdd[k].id);
      await sb.from('batches').update({ item_count: base + rows.length }).eq('id', batchId);
      if (p.status !== 'converti' || p.batch_id !== batchId) await sb.from('plans').update({ status: 'converti', batch_id: batchId }).eq('id', p.id);
      if (launchNow) {
        // Si le lancement échoue, on reste ici pour afficher la demande à copier (le batch est déjà créé).
        if (await launch({ kind: 'batch', mode: 'batch', targets: [batchId] })) router.push(`/batchs/${batchId}`);
      } else {
        toast(base ? `${rows.length} contenu(s) ajouté(s) au batch.` : 'Batch de production créé. Lance la génération depuis sa page.');
        router.push(`/batchs/${batchId}`);
      }
    } catch (e) {
      toast('Création impossible : ' + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '')));
    }
    setBusy(false);
  }

  const rhythmFor = (n: Network): RhythmLine[] => {
    const r = p?.rhythm;
    if (Array.isArray(r)) return n === 'instagram' ? r : [];
    return (r?.[n] as RhythmLine[]) ?? [];
  };
  const kcount = (k: Kind) => list.filter((x) => kindOf(x.type, x.format) === k).length;

  return (
    <>
      <Bar crumb={<><Link href="/strategie">Stratégie</Link> · {m.month}</>} title={<>{p && list.length ? p.name : m.month} <Status s={st} /></>}>
        {p?.batch_id && <Link className="btn dark" href={`/batchs/${p.batch_id}`}>Voir le batch</Link>}
      </Bar>
      <main className="content">
        {st === 'en_preparation' && <div className="genbox"><Status s="en_preparation" /> Claude prépare ce mois en suivant ton brief (5 à 15 minutes). La page se met à jour toute seule.</div>}
        {st === 'erreur' && <div className="errbox">La dernière préparation a échoué{p?.error ? ` : ${p.error}` : ''}. Tu peux relancer depuis le brief.</div>}

        <BriefPanel
          key={p?.updated_at ?? 'new'} brief={brief} list={list} status={st} busy={busy} settings={settings}
          onSave={async (b) => { if (await saveBrief(b)) toast('Brief enregistré.'); }}
          onLaunch={(b) => run(list.length && (st === 'proposition' || st === 'converti') ? 'mettre_a_jour' : 'preparer', b)}
          onRedo={() => setRedo(true)}
          onTopic={(t) => setEditTopic(t)}
          onDeleteTopic={(t) => saveBrief({ ...brief, topics: brief.topics.filter((x) => x.id !== t.id) })}
          defaultOpen={!list.length}
        />

        {list.length > 0 && (
          <>
            <div className="kpis">
              <Kpi n={list.length} label="contenus proposés" />
              {nets.map((n) => <Kpi key={n.id} n={list.filter((x) => x.network === n.id).length} label={n.label} />)}
              <Kpi n={kcount('reel') + kcount('video')} label="vidéos (reels + TikTok)" />
              <Kpi n={retained.length} label="retenus" />
            </div>
            {(p?.summary || (p?.pillars ?? []).length > 0) && (
              <div className="lead">
                <section className="panel"><div className="ptitle"><h2>Angle du mois</h2></div><div className="pbody">
                  <div className="summary">{p?.summary}</div>
                  {(p?.objectives ?? []).length > 0 && <ul className="obj">{p!.objectives.map((o, i) => <li key={i}>{o}</li>)}</ul>}
                  {(p?.pillars ?? []).length > 0 && <div className="pillars">{p!.pillars.map((x) => (
                    <div className="pill" key={x.name}><div style={{ display: 'flex', gap: 8 }}><span style={{ fontWeight: 500 }}>{x.name}</span><span className="note" style={{ marginLeft: 'auto' }}>{x.share} %</span></div><div className="pb"><i style={{ width: `${x.share}%` }} /></div></div>
                  ))}</div>}
                </div></section>
                <section className="panel"><div className="ptitle"><h2>Rythme de publication</h2></div><div className="pbody" style={{ display: 'grid', gap: 14 }}>
                  {NETWORKS.map((n) => rhythmFor(n.id).length > 0 && (
                    <div key={n.id} style={{ display: 'grid', gap: 6 }}><NetTag n={n.id} />
                      <div className="rhythm">{rhythmFor(n.id).map((r, i) => <div key={i}><b>{r.perWeek}</b><span><span style={{ fontWeight: 500 }}>{r.label}</span><br /><span className="note">{r.why}</span></span><small>{r.slots}</small></div>)}</div>
                    </div>
                  ))}
                </div></section>
              </div>
            )}
          </>
        )}

        {(list.length > 0 || st === 'proposition' || st === 'converti') && (
          <section className="panel">
            <div className="tabs" role="tablist" aria-label="Réseaux">
              {nets.map((n) => (
                <button key={n.id} role="tab" type="button" aria-selected={net === n.id && view !== 'tendances'} style={{ ['--tc' as string]: n.color }} onClick={() => { setNet(n.id); setKf('tous'); if (view === 'tendances') setView('calendrier'); }}>
                  {n.label}<span className="n">{list.filter((x) => x.network === n.id).length}</span>
                </button>
              ))}
              <button role="tab" type="button" aria-selected={view === 'tendances'} onClick={() => setView('tendances')}>Tendances<span className="n">{(p?.trends ?? []).length}</span></button>
            </div>
            {view !== 'tendances' && (
              <div className="ptitle">
                <span className="note" style={{ marginRight: 'auto' }}>{NET[net].hint}</span>
                {NET_KINDS[net].length > 1 && <Seg label="Type" value={kf} onChange={setKf} options={[['tous', 'Tous'], ...NET_KINDS[net].map((k) => [k, KIND[k].label] as [Kind, string])]} />}
                <Seg label="Affichage" value={view} onChange={setView} options={[['calendrier', 'Calendrier'], ['liste', 'Liste']]} />
                <button type="button" className="sm" onClick={() => setEditProp({ new: true, date: `${m.year}-${String(m.monthIndex + 1).padStart(2, '0')}-01` })}>+ Ajouter</button>
                {!locked && <><button type="button" className="sm" onClick={() => bulk('retenue')}>Tout retenir ({NET[net].label})</button><button type="button" className="sm" onClick={() => bulk('proposee')}>Réinitialiser</button></>}
              </div>
            )}
            {view === 'calendrier' && <Calendar year={m.year} monthIndex={m.monthIndex} list={netList} plan={p} net={net} onOpen={setEditProp} onAdd={(d) => setEditProp({ new: true, date: d })} />}
            {view === 'liste' && <ProposalList list={netList} brief={brief} onOpen={setEditProp} onToggle={(x, on) => setStatus(x, on ? 'retenue' : 'proposee')} />}
            {view === 'tendances' && <Trends plan={p} />}
          </section>
        )}

        {list.length > 0 && (
          <div className="selbar">
            <span style={{ display: 'grid', gap: 2 }}>
              <span><b>{toAdd.length}</b> contenu(s) à produire{p?.batch_id ? ` · ${retained.length - toAdd.length} déjà en production` : ''}</span>
              <span style={{ fontSize: 12, opacity: 0.75 }}>
                {toAdd.length
                  ? nets.map((n) => `${n.label} ${toAdd.filter((x) => x.network === n.id).length}`).join(' · ')
                  : 'Retiens les contenus à produire : case à cocher en vue Liste, bouton « Retenir » dans un contenu, ou « Tout retenir ».'}
              </span>
            </span>
            <span className="sp" />
            {!locked && list.some((x) => x.status === 'proposee' && !x.item_id) && <button type="button" className="sm" disabled={busy} onClick={() => bulk('retenue', true)}>Tout retenir ({nets.length} réseaux)</button>}
            {p?.batch_id && <Link className="btn sm" href={`/batchs/${p.batch_id}`}>Ouvrir le batch</Link>}
            <button type="button" className="sm" disabled={!toAdd.length || busy || locked} onClick={() => toBatch(false)}>
              {p?.batch_id ? 'Ajouter au batch sans lancer' : 'Créer le batch sans lancer'}
            </button>
            <button type="button" className="pri" disabled={!toAdd.length || busy || locked} onClick={() => toBatch(true)}>
              {busy ? 'Création…' : `Lancer la production (${toAdd.length})`}
            </button>
          </div>
        )}
      </main>

      {editProp && (
        <ProposalDialog
          planId={id} plans={plans} brief={brief} net={'new' in editProp ? net : editProp.network}
          proposal={'new' in editProp ? null : editProp} defaultDate={'new' in editProp ? editProp.date : ''} count={list.length}
          onClose={() => setEditProp(null)}
        />
      )}
      {editTopic && (
        <TopicDialog topic={editTopic === 'new' ? null : editTopic} month={m} onClose={() => setEditTopic(null)}
          onSave={async (t) => {
            const topics = brief.topics.some((x) => x.id === t.id) ? brief.topics.map((x) => (x.id === t.id ? t : x)) : [...brief.topics, t];
            if (await saveBrief({ ...brief, topics })) { setEditTopic(null); toast('Sujet enregistré.'); }
          }} />
      )}
      {redo && (
        <Dialog title={<>Tout refaire ?</>} narrow onClose={() => setRedo(false)}>
          <p style={{ margin: 0 }}>Claude reprend la stratégie de {m.month} depuis zéro : nouvelle veille, nouveau rythme, nouvelles propositions sur les réseaux du brief, en suivant ton brief.</p>
          <p style={{ margin: 0 }}><b>Toutes les propositions actuelles seront supprimées</b>, y compris celles retenues ou ajoutées à la main. Seuls les contenus déjà envoyés en production sont gardés.</p>
          <div className="acts">
            <button type="button" className="dark" disabled={busy} onClick={async () => { setRedo(false); await run('refaire', brief); }}>Tout refaire</button>
            <button type="button" onClick={() => setRedo(false)}>Annuler</button>
          </div>
        </Dialog>
      )}
      {dialog}
    </>
  );
}

/* ================================================================== brief */
function BriefPanel({ brief, list, status, busy, settings, onSave, onLaunch, onRedo, onTopic, onDeleteTopic, defaultOpen }: {
  brief: Brief; list: Proposal[]; status: string; busy: boolean; settings?: Settings; defaultOpen: boolean;
  onSave: (b: Brief) => void; onLaunch: (b: Brief) => void; onRedo: () => void; onTopic: (t: Topic | 'new') => void; onDeleteTopic: (t: Topic) => void;
}) {
  const [recos, setRecos] = useState(brief.recos);
  const [avoid, setAvoid] = useState(brief.avoid);
  const [rhythm, setRhythm] = useState<Rhythm>(brief.rhythm);
  const [networks, setNetworks] = useState<Network[]>(brief.networks?.length ? brief.networks : settings?.networks?.length ? settings.networks : DEFAULT_NETWORKS);
  const draft = (): Brief => ({ ...brief, recos: recos.trim(), avoid: avoid.trim(), rhythm, networks });
  const vol = { ...DEFAULT_VOLUMES, ...(settings?.volumes ?? {}) };
  const hasList = list.length > 0;
  const canUpdate = hasList && (status === 'proposition' || status === 'converti');
  const locked = status === 'en_preparation';

  return (
    <details className="panel brief" open={defaultOpen}>
      <summary className="ptitle"><h2>Brief du mois</h2><span className="note" style={{ marginRight: 'auto' }}>{brief.topics.length} sujet(s) · rythme {RHYTHMS.find((r) => r.id === brief.rhythm)?.label.toLowerCase()}{brief.recos ? ' · recommandations' : ''}{brief.avoid ? ' · à éviter' : ''}</span><span aria-hidden="true">▾</span></summary>
      <div className="pbody" style={{ display: 'grid', gap: 16 }}>
        <p className="note" style={{ margin: 0 }}>Tes consignes passent avant les tendances : chaque sujet incontournable est traité par au moins un contenu, à la date et sur le réseau indiqués.</p>
        <div>
          <div className="acts" style={{ marginBottom: 8 }}><b style={{ fontWeight: 500, marginRight: 'auto' }}>Sujets à aborder</b><button type="button" className="sm" onClick={() => onTopic('new')}>+ Ajouter un sujet</button></div>
          {brief.topics.length ? (
            <div className="scroll"><table><thead><tr><th>Priorité</th><th>Sujet</th><th>Date</th><th>Réseau · format</th><th>Couverture</th><th /></tr></thead><tbody>
              {brief.topics.map((t) => {
                const n = list.filter((x) => x.topic_id === t.id).length;
                return (
                  <tr key={t.id}>
                    <td><Status s={t.priority === 'incontournable' ? 'retenue' : 'proposee'} label={PRIO[t.priority]} /></td>
                    <td><div style={{ fontWeight: 500 }}>{t.title}</div>{t.details && <div className="note">{t.details}</div>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{t.date ? fmtDate(t.date) : 'Libre'}</td>
                    <td>{t.network && t.network !== 'tous' ? NET[t.network].label : 'Tous'}{t.kind && t.kind !== 'libre' ? ` · ${KIND[t.kind as Kind]?.label ?? t.kind}` : ''}</td>
                    <td>{hasList ? (n ? <span className="chip">{n} contenu(s)</span> : <Status s="erreur" label="Non couvert" />) : <span className="note">—</span>}</td>
                    <td><div className="acts" style={{ flexWrap: 'nowrap' }}><button type="button" className="sm" onClick={() => onTopic(t)}>Modifier</button><ConfirmButton onConfirm={() => onDeleteTopic(t)}>✕</ConfirmButton></div></td>
                  </tr>
                );
              })}
            </tbody></table></div>
          ) : <p className="note" style={{ margin: 0 }}>Aucun sujet imposé. Exemple : « Sortie du Journal d’Elia » le 12, incontournable, en reel Instagram et en vidéo TikTok.</p>}
        </div>
        <div className="form">
          <label>Recommandations pour ce mois<textarea value={recos} onChange={(e) => setRecos(e.target.value)} placeholder="Ton, angle, formats à pousser, ce qui a bien marché le mois dernier…" /></label>
          <label>À éviter<textarea value={avoid} onChange={(e) => setAvoid(e.target.value)} placeholder="Sujets, mots, formats à ne pas utiliser ce mois-ci…" /></label>
          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <label>Rythme<select value={rhythm} onChange={(e) => setRhythm(e.target.value as Rhythm)}>{RHYTHMS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
            <div style={{ display: 'grid', gap: 4 }}>
              {NETWORKS.map((n) => (
                <label key={n.id} className="row" style={{ fontSize: 13 }}>
                  <input type="checkbox" checked={networks.includes(n.id)} onChange={(e) => setNetworks((s) => (e.target.checked ? [...s, n.id] : s.filter((x) => x !== n.id)))} />
                  {n.label}
                  <span className="note" style={{ marginLeft: 'auto' }}>
                    {n.id === 'instagram' || n.id === 'facebook'
                      ? (() => { const k = vol[n.id][rhythm]; return `${k.post + k.carrousel + k.story + k.reel} (${k.post} posts, ${k.carrousel} carr., ${k.story} stories, ${k.reel} reels)`; })()
                      : vol[n.id][rhythm]}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="acts">
          <button type="button" onClick={() => onSave(draft())} disabled={busy}>Enregistrer le brief</button>
          {locked ? <span className="note">Préparation en cours…</span> : (
            <>
              <button type="button" className="pri" disabled={busy || !networks.length} onClick={() => onLaunch(draft())}>{canUpdate ? 'Mettre à jour la proposition avec ce brief' : 'Lancer la proposition'}</button>
              {hasList && <button type="button" className="danger" disabled={busy} onClick={onRedo}>Tout refaire</button>}
              {canUpdate && <span className="note">La mise à jour garde les contenus retenus, ajoutés à la main ou en production, et remplace les autres.</span>}
            </>
          )}
        </div>
      </div>
    </details>
  );
}

function TopicDialog({ topic, month, onClose, onSave }: { topic: Topic | null; month: { year: number; monthIndex: number }; onClose: () => void; onSave: (t: Topic) => void }) {
  const [t, setT] = useState<Topic>(topic ?? { id: 't' + Date.now().toString(36), title: '', priority: 'incontournable', network: 'tous', kind: 'libre', details: '' });
  const mm = String(month.monthIndex + 1).padStart(2, '0');
  const last = new Date(month.year, month.monthIndex + 1, 0).getDate();
  const kinds: Kind[] = t.network && t.network !== 'tous' ? NET_KINDS[t.network] : [];
  return (
    <Dialog title={topic ? 'Modifier le sujet' : <>Nouveau sujet</>} narrow onClose={onClose}>
      <div className="form">
        <label style={{ gridColumn: '1/-1' }}>Sujet<input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="Ex. : sortie du Journal d’Elia" /></label>
        <label>Priorité<select value={t.priority} onChange={(e) => setT({ ...t, priority: e.target.value as Topic['priority'] })}><option value="incontournable">Incontournable</option><option value="souhaite">Souhaité</option></select></label>
        <label>Date (option)<input type="date" min={`${month.year}-${mm}-01`} max={`${month.year}-${mm}-${last}`} value={t.date ?? ''} onChange={(e) => setT({ ...t, date: e.target.value })} /></label>
        <label>Réseau<select value={t.network ?? 'tous'} onChange={(e) => setT({ ...t, network: e.target.value as Topic['network'], kind: 'libre' })}><option value="tous">Tous les réseaux</option>{NETWORKS.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select></label>
        {kinds.length > 1 && <label>Format souhaité<select value={t.kind ?? 'libre'} onChange={(e) => setT({ ...t, kind: e.target.value })}><option value="libre">Au choix de Claude</option>{kinds.map((k) => <option key={k} value={k}>{KIND[k].label}</option>)}</select></label>}
        <label style={{ gridColumn: '1/-1' }}>Détails pour Claude<textarea value={t.details ?? ''} onChange={(e) => setT({ ...t, details: e.target.value })} placeholder="Le message clé, les faits à citer, un lien, un code promo, une contrainte…" /></label>
      </div>
      <div className="acts"><button className="pri" type="button" disabled={!t.title.trim()} onClick={() => onSave({ ...t, title: t.title.trim(), details: t.details?.trim() })}>Enregistrer</button><button type="button" onClick={onClose}>Annuler</button></div>
    </Dialog>
  );
}

/* ================================================================== calendrier / liste / tendances */
function Calendar({ year, monthIndex, list, plan, net, onOpen, onAdd }: { year: number; monthIndex: number; list: Proposal[]; plan?: Plan; net: Network; onOpen: (p: Proposal) => void; onAdd: (d: string) => void }) {
  const first = new Date(year, monthIndex, 1);
  const lead = (first.getDay() + 6) % 7;
  const last = new Date(year, monthIndex + 1, 0).getDate();
  const cells = Math.ceil((lead + last) / 7) * 7;
  const by: Record<string, Proposal[]> = {};
  list.forEach((x) => { if (x.date) (by[x.date] ??= []).push(x); });
  const mo: Record<string, string[]> = {};
  (plan?.moments ?? []).forEach((x) => (mo[x.date] ??= []).push(x.label));
  briefOf(plan).topics.filter((t) => t.date && (!t.network || t.network === 'tous' || t.network === net)).forEach((t) => (mo[t.date!] ??= []).push('★ ' + t.title));
  return (
    <div className="cal">
      {JOURS.map((d) => <div key={d} className="dh">{d}</div>)}
      {Array.from({ length: cells }, (_, k) => {
        const d = new Date(year, monthIndex, 1 - lead + k);
        const iso = isoDay(d);
        const out = d.getMonth() !== monthIndex;
        return (
          <div key={iso} className={`d ${out ? 'out' : ''}`}>
            <div className="n"><b>{d.getDate()}</b><span className="wd">{JOURS[(d.getDay() + 6) % 7]}</span>{!out && <button type="button" className="add" aria-label={`Ajouter un contenu le ${d.getDate()}`} onClick={() => onAdd(iso)}>+</button>}</div>
            {(mo[iso] ?? []).map((l, i) => <div key={i} className="mo">{l}</div>)}
            {(by[iso] ?? []).map((x) => {
              const k = kindOf(x.type, x.format);
              return (
                <button key={x.id} type="button" className={`ev ${x.status}`} style={{ ['--tc' as string]: KIND[k].color }} onClick={() => onOpen(x)}>
                  <span className="m"><span>{x.time}</span><span>{KIND[k].label}</span>{x.topic_id && <span title="Sujet du brief">★</span>}{x.origin === 'manuel' && <span title="Ajouté à la main">✎</span>}</span>
                  <span className="h hook"><Ital text={x.hook} /></span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function ProposalList({ list, brief, onOpen, onToggle }: { list: Proposal[]; brief: Brief; onOpen: (p: Proposal) => void; onToggle: (p: Proposal, on: boolean) => void }) {
  if (!list.length) return <p className="empty">Aucune proposition pour ce filtre.</p>;
  const tname = (id: string | null) => brief.topics.find((t) => t.id === id)?.title;
  return (
    <div className="scroll"><table><thead><tr><th style={{ width: 40 }} /><th>Date</th><th>Type</th><th>Accroche</th><th>Sujet · pilier</th><th>Tendance</th><th>Objectif</th><th>Statut</th></tr></thead><tbody>
      {list.map((x) => (
        <tr key={x.id} className="click" onClick={() => onOpen(x)}>
          <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Retenir" checked={x.status === 'retenue'} disabled={!!x.item_id} onChange={(e) => onToggle(x, e.target.checked)} /></td>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(x.date)}<div className="note">{x.time}</div></td>
          <td><TypeTag type={x.type} format={x.format} /></td>
          <td className="hook"><Ital text={x.hook} /></td>
          <td>{x.topic_id && <div><span className="star">★</span>{tname(x.topic_id) ?? 'Sujet du brief'}</div>}<div className="note">{x.pillar}{x.origin === 'manuel' ? ' · ajouté à la main' : ''}</div></td>
          <td className="note">{x.trend}</td>
          <td className="note">{x.objective}</td>
          <td><Status s={x.status} />{x.item_id && <div className="note">en production</div>}</td>
        </tr>
      ))}
    </tbody></table></div>
  );
}

function Trends({ plan }: { plan?: Plan }) {
  const trends = plan?.trends ?? [];
  return (
    <div className="pbody" style={{ display: 'grid', gap: 16 }}>
      {(plan?.kpis ?? []).length > 0 && <div><b style={{ fontWeight: 500 }}>Indicateurs suivis</b><div className="acts" style={{ marginTop: 8 }}>{plan!.kpis.map((k) => <span key={k} className="chip">{k}</span>)}</div></div>}
      <div className="trends">
        {trends.length ? trends.map((t, i) => (
          <article key={i} className="trend">
            <b style={{ fontWeight: 500 }}>{t.title}</b><p>{t.insight}</p><div className="use">{t.use}</div>
            {t.source?.url?.startsWith('https://') && <a href={t.source.url} target="_blank" rel="noopener noreferrer">{t.source.label || 'Source'} ↗</a>}
          </article>
        )) : <p className="note">Pas de tendances enregistrées.</p>}
      </div>
    </div>
  );
}

/* ================================================================== proposition */
function ProposalDialog({ planId, plans, brief, net, proposal, defaultDate, count, onClose }: {
  planId: string; plans: Plan[]; brief: Brief; net: Network; proposal: Proposal | null; defaultDate: string; count: number; onClose: () => void;
}) {
  const toast = useToast();
  const isNew = !proposal;
  const [network, setNetwork] = useState<Network>(proposal?.network ?? net);
  const [kind, setKind] = useState<Kind>(proposal ? kindOf(proposal.type, proposal.format) : NET_KINDS[net][0]);
  const [f, setF] = useState({
    date: proposal?.date ?? defaultDate, time: proposal?.time ?? '12:00', hook: proposal?.hook ?? '', caption: proposal?.caption ?? '',
    notes: proposal?.notes ?? '', topic_id: proposal?.topic_id ?? '', pin_title: proposal?.pin_title ?? '',
  });
  useEffect(() => { if (!NET_KINDS[network].includes(kind)) setKind(NET_KINDS[network][0]); }, [network, kind]);
  const inBatch = !!proposal?.item_id;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function save(status?: Proposal['status']) {
    if (!f.hook.trim() && status !== 'ecartee') { toast('Ajoute une accroche.'); return; }
    const { type, format } = fromKind(kind);
    const { pin_title, ...rest } = f;
    // Titre d'épingle : envoyé seulement s'il sert (la colonne vient de la migration 0011).
    const pinTitle = network === 'pinterest' && (pin_title.trim() || proposal?.pin_title) ? { pin_title: pin_title.trim() || null } : {};
    const data = { ...rest, ...pinTitle, caption: (rest.caption ?? '').replace(/\r\n?/g, '\n'), topic_id: rest.topic_id || null, network, type, format, ...(status ? { status } : {}) };
    const sb = supabase();
    try {
      if (isNew) {
        await ensurePlan(planId, plans);
        const { error } = await sb.from('proposals').insert({ id: `${planId}-m${Date.now().toString(36)}`, plan_id: planId, idx: count + 1, ...data, status: 'retenue', origin: 'manuel' });
        if (error) throw error;
        toast('Contenu ajouté et retenu.');
      } else {
        const { error } = await sb.from('proposals').update(data).eq('id', proposal.id);
        if (error) throw error;
        toast(status === 'retenue' ? 'Retenu pour la production.' : status === 'ecartee' ? 'Contenu écarté.' : 'Contenu enregistré.');
      }
      onClose();
    } catch (e) {
      toast('Enregistrement impossible : ' + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '')));
    }
  }
  async function remove() {
    const { error } = await supabase().from('proposals').delete().eq('id', proposal!.id);
    if (error) toast('Suppression impossible : ' + error.message); else { toast('Contenu supprimé.'); onClose(); }
  }

  return (
    <Dialog title={isNew ? <>Nouveau contenu</> : <span className="hook" style={{ fontSize: 26 }}><Ital text={proposal.hook} /></span>} narrow onClose={onClose} extra={proposal && <Status s={proposal.status} />}>
      {isNew ? <p className="note" style={{ margin: 0 }}>Ajouté à la main : il est retenu d’office, et Claude ne le remplace pas lors d’une mise à jour.</p> : (
        <div className="acts"><NetTag n={proposal.network} /><TypeTag type={proposal.type} format={proposal.format} />{proposal.pillar && <span className="chip">{proposal.pillar}</span>}{proposal.objective && <span className="chip">Objectif : {proposal.objective}</span>}{proposal.trend && <span className="chip">Tendance : {proposal.trend}</span>}</div>
      )}
      {inBatch && <p className="note" style={{ margin: 0 }}>Déjà en production : seule la légende se modifie ici (elle est reprise dans le batch et la publication). Pour le reste, passe par le batch.</p>}
      <div className="form">
        <label>Réseau<select value={network} onChange={(e) => setNetwork(e.target.value as Network)} disabled={inBatch}>{NETWORKS.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select></label>
        <label>Type<select value={kind} onChange={(e) => setKind(e.target.value as Kind)} disabled={inBatch || NET_KINDS[network].length < 2}>{NET_KINDS[network].map((k) => <option key={k} value={k}>{KIND[k].label}</option>)}</select></label>
        <label>Date<input type="date" value={f.date ?? ''} onChange={set('date')} disabled={inBatch} /></label>
        <label>Heure<input type="time" value={f.time ?? ''} onChange={set('time')} disabled={inBatch} /></label>
        {brief.topics.length > 0 && <label style={{ gridColumn: '1/-1' }}>Sujet du brief<select value={f.topic_id ?? ''} onChange={set('topic_id')} disabled={inBatch}><option value="">Aucun</option>{brief.topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}
        <label style={{ gridColumn: '1/-1' }}>Accroche du visuel (*italique* pour la serif)<input value={f.hook} onChange={set('hook')} disabled={inBatch} placeholder="Ex. : Elia tient *ton journal.*" /></label>
        {!inBatch && network === 'pinterest' && <label style={{ gridColumn: '1/-1' }}>Titre de l’épingle (vide = l’accroche)<input value={f.pin_title ?? ''} onChange={set('pin_title')} maxLength={100} /></label>}
        {!inBatch && <label style={{ gridColumn: '1/-1' }}>{kind === 'story' ? 'Brief de la story' : network === 'pinterest' ? 'Description de l’épingle' : 'Légende'}<textarea style={{ minHeight: 140 }} value={f.caption ?? ''} onChange={set('caption')} /></label>}
        <label style={{ gridColumn: '1/-1' }}>Consignes pour la production<input value={f.notes ?? ''} onChange={set('notes')} disabled={inBatch} /></label>
      </div>
      {inBatch && <CaptionEditor network={proposal.network} type={proposal.type} hook={proposal.hook} caption={proposal.caption} pinTitle={proposal.pin_title} itemId={proposal.item_id} proposalId={proposal.id} />}
      {!inBatch && (
        <div className="acts">
          {isNew ? <><button className="pri" type="button" onClick={() => save()}>Ajouter au mois</button><button type="button" onClick={onClose}>Annuler</button></> : (
            <>
              <button className="pri" type="button" onClick={() => save('retenue')}>Retenir</button>
              <button type="button" onClick={() => save('ecartee')}>Écarter</button>
              {proposal.origin === 'manuel' && <ConfirmButton onConfirm={remove} label="Supprimer ?">Supprimer</ConfirmButton>}
              <span className="sp" />
              <button className="dark" type="button" onClick={() => save()}>Enregistrer</button>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
