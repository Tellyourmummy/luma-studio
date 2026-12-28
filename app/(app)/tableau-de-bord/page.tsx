'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ExternalLink } from 'lucide-react';
import { Bar, Ital, NetTag, Seg, Status, TypeTag, useToast } from '@/components/ui';
import { fmtAgo } from '@/components/BufferSettings';
import { useLive } from '@/lib/hooks';
import { firstMonthId, fmtDate, inCalendar, isoDay, MOIS, monthFromId, NET, plain, type Network } from '@/lib/constants';
import { reviewCounts } from '@/lib/review';
import type { Batch, BufferPostRow, BufferStat, Item, Plan, Proposal, Run, Settings } from '@/lib/types';

type M = Record<string, number>;
type Scope = 'tous' | Network;
const NETS: Network[] = ['instagram', 'facebook', 'tiktok', 'pinterest'];
const nf = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const fmtN = (v?: number) => (v === undefined || Number.isNaN(v) ? '—' : nf.format(v));
const has = (m: M, k: string) => typeof m[k] === 'number';
const pick = (m: M, ...keys: string[]) => { for (const k of keys) if (has(m, k)) return m[k]; return undefined; };
const interactions = (m: M) => {
  const parts = [pick(m, 'reactions', 'likes'), m.comments, m.shares, m.saves, m.reposts].filter((x): x is number => typeof x === 'number');
  return parts.length ? parts.reduce((a, b) => a + b, 0) : undefined;
};
const KPIS: { key: string; label: string; get: (m: M) => number | undefined; pct?: boolean; hint?: string }[] = [
  { key: 'views', label: 'Vues', get: (m) => pick(m, 'views', 'impressions') },
  { key: 'reach', label: 'Portée', get: (m) => pick(m, 'reach', 'viewers') },
  { key: 'inter', label: 'Interactions', get: interactions, hint: 'J’aime, commentaires, partages, enregistrements' },
  { key: 'rate', label: 'Taux d’engagement', get: (m) => pick(m, 'engagementRate'), pct: true },
  { key: 'saves', label: 'Enregistrements', get: (m) => pick(m, 'saves') },
  { key: 'follows', label: 'Nouveaux abonnés', get: (m) => pick(m, 'follows'), hint: 'Instagram, posts du fil' },
  { key: 'posts', label: 'Posts publiés', get: (m) => pick(m, 'postCount') },
];

/** Additionne les métriques de plusieurs réseaux (moyenne pour les pourcentages). */
function merge(list: M[]): M {
  const out: M = {}; const cnt: M = {};
  for (const m of list) for (const [k, v] of Object.entries(m)) { out[k] = (out[k] ?? 0) + v; cnt[k] = (cnt[k] ?? 0) + 1; }
  if (has(out, 'engagementRate')) out.engagementRate /= cnt.engagementRate;
  return out;
}

type Todo = { id: string; label: React.ReactNode; detail?: string; href: string; cta: string; level: 'urgent' | 'normal' | 'setup' };

function Delta({ cur, prev, pct }: { cur?: number; prev?: number; pct?: boolean }) {
  if (cur === undefined || prev === undefined) return null;
  if (prev === 0) return cur > 0 ? <span className="delta up">nouveau</span> : null;
  const d = pct ? cur - prev : ((cur - prev) / prev) * 100;
  if (Math.abs(d) < 0.5) return <span className="delta">stable</span>;
  const up = d > 0;
  return <span className={`delta ${up ? 'up' : 'down'}`}>{up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{up ? '+' : '−'}{Math.abs(d).toLocaleString('fr-FR', { maximumFractionDigits: pct ? 1 : 0 })}{pct ? ' pt' : ' %'}</span>;
}

export default function Dashboard() {
  const toast = useToast();
  const { rows: allPlans } = useLive<Plan>('plans', { order: 'id' });
  const { rows: allProposals } = useLive<Proposal>('proposals');
  const { rows: allBatches } = useLive<Batch>('batches', { order: 'created_at', ascending: false });
  const { rows: allItems } = useLive<Item>('items');
  const { rows: allRuns } = useLive<Run>('runs', { order: 'created_at', ascending: false });
  const { rows: stats } = useLive<BufferStat>('buffer_stats');
  const { rows: bposts } = useLive<BufferPostRow>('buffer_posts', { order: 'due_at', ascending: false });
  const { rows: settingsRows } = useLive<Settings>('settings');
  const settings = settingsRows[0];
  // Rien d'antérieur au début du calendrier (réglage) : ni dans les chiffres de production, ni dans la to-do.
  const plans = useMemo(() => allPlans.filter((p) => inCalendar(p.id, settings)), [allPlans, settings]);
  const proposals = useMemo(() => allProposals.filter((p) => inCalendar(p.plan_id, settings)), [allProposals, settings]);
  const batches = useMemo(() => allBatches.filter((b) => inCalendar(b.plan_id || b.month, settings)), [allBatches, settings]);
  const items = useMemo(() => allItems.filter((i) => inCalendar(i.month, settings)), [allItems, settings]);
  const runs = useMemo(() => allRuns.filter((r) => r.kind !== 'strategie' || inCalendar(r.targets[0], settings)), [allRuns, settings]);
  const cfg = settings?.buffer ?? {};
  const bufferOn = !!cfg.organization_id && Object.values(cfg.channels ?? {}).some(Boolean);
  const [scope, setScope] = useState<Scope>('tous');
  const [slack, setSlack] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);
  useEffect(() => { fetch('/api/slack').then((r) => r.json()).then((b) => setSlack(!!b.configured)).catch(() => setSlack(null)); }, []);

  const now = new Date();
  const today = isoDay(now);
  const curId = firstMonthId(settings, now);
  const curM = monthFromId(curId)!;
  const nextD = new Date(curM.year, curM.monthIndex + 1, 1);
  const nextId = `p${nextD.getFullYear()}${String(nextD.getMonth() + 1).padStart(2, '0')}`;

  // ------------------------------------------------------------------ performances
  const nets = scope === 'tous' ? NETS.filter((n) => cfg.channels?.[n]) : [scope];
  const cur = merge(stats.filter((s) => s.period === 'courante' && nets.includes(s.network)).map((s) => s.metrics));
  const prev = merge(stats.filter((s) => s.period === 'precedente' && nets.includes(s.network)).map((s) => s.metrics));
  const kpis = KPIS.map((k) => ({ ...k, cur: k.get(cur), prev: k.get(prev) })).filter((k) => k.cur !== undefined || k.prev !== undefined);
  const statsAt = stats.map((s) => s.metrics_updated_at).filter(Boolean).sort().at(-1);

  const since = now.getTime() - 30 * 86_400_000;
  const top = bposts
    .filter((p) => p.status === 'sent' && p.sent_at && new Date(p.sent_at).getTime() >= since && (scope === 'tous' || p.network === scope))
    .map((p) => ({ p, inter: interactions(p.metrics) ?? 0, item: items.find((i) => i.id === p.item_id) }))
    .sort((a, b) => b.inter - a.inter || (pick(b.p.metrics, 'views', 'impressions') ?? 0) - (pick(a.p.metrics, 'views', 'impressions') ?? 0))
    .slice(0, 5);

  // ------------------------------------------------------------------ production des mois en cours
  const monthStats = (id: string) => {
    const label = monthFromId(id)?.month ?? '';
    const retained = proposals.filter((p) => p.plan_id === id && p.status === 'retenue');
    const its = items.filter((i) => i.month === label);
    return {
      id, label, plan: plans.find((p) => p.id === id), retained: retained.length,
      ready: its.filter((i) => i.status === 'pret').length,
      planned: its.filter((i) => i.buffer_status === 'planifie' || i.buffer_status === 'publie').length,
      published: its.filter((i) => i.buffer_status === 'publie').length,
    };
  };
  const months = [monthStats(curId), monthStats(nextId)];

  const upcoming = items
    .filter((i) => i.date_iso && i.date_iso >= today && i.date_iso <= isoDay(new Date(now.getTime() + 7 * 86_400_000)))
    .sort((a, b) => `${a.date_iso}${a.time ?? ''}`.localeCompare(`${b.date_iso}${b.time ?? ''}`))
    .slice(0, 8);

  // ------------------------------------------------------------------ à faire
  const todos: Todo[] = useMemo(() => {
    const t: Todo[] = [];
    const day = settings?.auto_strategy_day ?? 15;
    const next = plans.find((p) => p.id === nextId);
    const b = next?.brief;
    const emptyBrief = !b || (!(b.topics ?? []).length && !b.recos && !b.avoid);
    // La stratégie de « nextId » part toute seule le jour réglé du mois « curId ».
    const launchAt = new Date(curM.year, curM.monthIndex, day, 8);
    const daysLeft = (launchAt.getTime() - now.getTime()) / 86_400_000;
    if ((!next || next.status === 'brouillon') && emptyBrief && settings?.auto_strategy && daysLeft > 0) {
      t.push({ id: 'brief', level: daysLeft <= 5 ? 'urgent' : 'normal', href: `/strategie/${nextId}`, cta: 'Écrire',
        label: <>Écrire le brief de <b>{MOIS[nextD.getMonth()].toLowerCase()}</b></>, detail: `La stratégie se lance toute seule le ${day} ${MOIS[curM.monthIndex].toLowerCase()}${curM.year !== now.getFullYear() ? ` ${curM.year}` : ''}.` });
    }
    for (const p of plans) {
      const props = proposals.filter((x) => x.plan_id === p.id);
      const pending = props.filter((x) => x.status === 'proposee').length;
      if (p.status === 'proposition' && pending) t.push({ id: `tri-${p.id}`, level: 'normal', href: `/strategie/${p.id}`, cta: 'Trier', label: <>Trier les propositions de <b>{p.month}</b></>, detail: `${pending} en attente de « Retenir » ou « Écarter ».` });
      const toProduce = props.filter((x) => x.status === 'retenue' && !x.item_id).length;
      if (toProduce && p.status !== 'en_preparation') t.push({ id: `prod-${p.id}`, level: 'normal', href: `/strategie/${p.id}`, cta: 'Lancer', label: <>Lancer la production de <b>{p.month}</b></>, detail: `${toProduce} contenu(s) retenu(s) pas encore produit(s).` });
      if (p.status === 'erreur') t.push({ id: `err-${p.id}`, level: 'urgent', href: `/strategie/${p.id}`, cta: 'Voir', label: <>La stratégie de <b>{p.month}</b> a échoué</>, detail: p.error ?? undefined });
    }
    for (const bt of batches) {
      const its = items.filter((i) => i.batch_id === bt.id);
      const err = its.filter((i) => i.status === 'erreur').length;
      const redo = its.filter((i) => i.status === 'a_reprendre').length;
      const miss = its.filter((i) => i.status === 'visuel_manquant').length;
      const vids = its.filter((i) => i.status === 'pret' && (i.type === 'reel' || i.type === 'video') && !(i.videos ?? []).length && (i.date_iso ?? '9') >= today).length;
      if (err) t.push({ id: `berr-${bt.id}`, level: 'urgent', href: `/batchs/${bt.id}`, cta: 'Corriger', label: <>{err} contenu{err > 1 ? 's' : ''} en erreur</>, detail: bt.name });
      if (redo && bt.status !== 'demande' && bt.status !== 'en_cours') t.push({ id: `bredo-${bt.id}`, level: 'normal', href: `/batchs/${bt.id}`, cta: 'Relancer', label: <>{redo} contenu{redo > 1 ? 's' : ''} à reprendre</>, detail: `${bt.name} · relance la génération du batch.` });
      if (miss) t.push({ id: `bmiss-${bt.id}`, level: 'normal', href: `/batchs/${bt.id}`, cta: 'Déposer', label: <>{miss} visuel{miss > 1 ? 's' : ''} à fournir</>, detail: `${bt.name} · couverture de livre, produit… Claude l’intègre ensuite.` });
      const toCheck = reviewCounts(its).a_valider;
      if (toCheck) t.push({ id: `bval-${bt.id}`, level: 'normal', href: `/validation?batch=${bt.id}`, cta: 'Valider', label: <>{toCheck} contenu{toCheck > 1 ? 's' : ''} à valider</>, detail: bt.name });
      if (vids) t.push({ id: `bvid-${bt.id}`, level: 'normal', href: `/batchs/${bt.id}`, cta: 'Générer', label: <>{vids} vidéo{vids > 1 ? 's' : ''} à générer</>, detail: `${bt.name} · studio vidéo.` });
    }
    if (bufferOn) {
      for (const id of [curId, nextId]) {
        const label = monthFromId(id)!.month;
        const ready = items.filter((i) => i.month === label && i.status === 'pret' && !i.buffer_status && (i.date_iso ?? '') > today && ((i.type !== 'reel' && i.type !== 'video') || (i.videos ?? []).length)).length;
        if (ready) t.push({ id: `pub-${id}`, level: 'normal', href: `/publication?mois=${id}`, cta: 'Planifier', label: <>Planifier <b>{label}</b> sur Buffer</>, detail: `${ready} contenu${ready > 1 ? 's' : ''} prêt${ready > 1 ? 's' : ''}.` });
      }
      const berr = items.filter((i) => i.buffer_status === 'erreur');
      if (berr.length) t.push({ id: 'buferr', level: 'urgent', href: `/publication?mois=${plans.find((p) => p.month === berr[0].month)?.id ?? curId}`, cta: 'Voir', label: <>{berr.length} publication{berr.length > 1 ? 's' : ''} en erreur</>, detail: berr[0].buffer_error ?? undefined });
      const missed = items.filter((i) => i.status === 'pret' && !i.buffer_status && i.date_iso && i.date_iso < today && i.date_iso >= isoDay(new Date(now.getTime() - 14 * 86_400_000))).length;
      if (missed) t.push({ id: 'missed', level: 'urgent', href: `/publication?mois=${curId}`, cta: 'Voir', label: <>{missed} contenu{missed > 1 ? 's' : ''} non publié{missed > 1 ? 's' : ''} à temps</>, detail: 'Leur date est passée sans planification.' });
      if (cfg.last_sync_error) t.push({ id: 'syncerr', level: 'urgent', href: '/reglages#buffer', cta: 'Voir', label: <>Actualisation Buffer en échec</>, detail: cfg.last_sync_error });
    } else if (settings) {
      t.push({ id: 'setup-buffer', level: 'setup', href: '/reglages#buffer', cta: 'Brancher', label: <>Brancher Buffer</>, detail: 'Pour planifier les publications et voir les statistiques.' });
    }
    if (slack === false) t.push({ id: 'setup-slack', level: 'setup', href: '/reglages#slack', cta: 'Brancher', label: <>Brancher les alertes Slack</> });
    const failed = runs.filter((r) => (r.status === 'erreur' || r.status === 'non_configure') && Date.now() - new Date(r.created_at).getTime() < 3 * 86_400_000).slice(0, 1);
    for (const r of failed) t.push({ id: `run-${r.id}`, level: 'urgent', href: r.kind === 'batch' ? `/batchs/${r.targets[0]}` : r.kind === 'labo' ? '/labo' : `/strategie/${r.targets[0]}`, cta: 'Voir', label: <>Un lancement de Claude n’a pas abouti</>, detail: r.error ?? undefined });
    const order = { urgent: 0, normal: 1, setup: 2 };
    return t.sort((a, b) => order[a.level] - order[b.level]);
  }, [plans, proposals, batches, items, runs, settings, slack, bufferOn]); // eslint-disable-line react-hooks/exhaustive-deps

  async function sync() {
    setSyncing(true);
    const res = await fetch('/api/buffer/sync', { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setSyncing(false);
    toast(!res.ok ? body.error || 'Actualisation impossible.' : body.skipped === 'recent' ? 'Déjà actualisé il y a moins de 10 minutes.' : body.skipped ? 'Buffer n’est pas encore configuré.' : 'Statistiques actualisées.');
  }

  return (
    <>
      <Bar crumb="Accueil" title="Tableau de bord">
        {bufferOn && <span className="note">Statistiques : {fmtAgo(cfg.last_sync)}</span>}
        {bufferOn && <button type="button" onClick={sync} disabled={syncing}>{syncing ? 'Actualisation…' : 'Actualiser'}</button>}
      </Bar>
      <main className="content dash">
        <div className="dmain">
          <section className="panel">
            <div className="ptitle">
              <h2>Performances</h2><span className="note">30 derniers jours, comparés aux 30 jours d’avant</span>
              <span style={{ flex: 1 }} />
              <Seg value={scope} onChange={setScope} label="Réseau" options={[['tous', 'Tous'], ...NETS.filter((n) => cfg.channels?.[n]).map((n) => [n, NET[n].label] as [Scope, string])]} />
            </div>
            {!bufferOn ? (
              <div className="pbody empty">Les statistiques arriveront dès que Buffer sera branché (<Link href="/reglages#buffer">Réglages → Buffer</Link>).</div>
            ) : !kpis.length ? (
              <div className="pbody empty">Pas encore de statistiques : elles apparaissent après la première actualisation, et Buffer met jusqu’à 24 h à remonter les chiffres d’un nouveau post.</div>
            ) : (
              <>
                <div className="kcards">
                  {kpis.map((k) => (
                    <div key={k.key} className="kcard" title={k.hint}>
                      <span className="kl">{k.label}</span>
                      <b>{k.pct ? (k.cur === undefined ? '—' : `${k.cur.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`) : fmtN(k.cur)}</b>
                      <span className="kd"><Delta cur={k.cur} prev={k.prev} pct={k.pct} />{k.prev !== undefined && <span className="note">avant : {k.pct ? `${k.prev.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : fmtN(k.prev)}</span>}</span>
                    </div>
                  ))}
                </div>
                {statsAt && <p className="note" style={{ margin: '0 18px 14px' }}>Chiffres remontés par les réseaux via Buffer le {fmtAgo(statsAt)}. Un 0 peut vouloir dire que le réseau ne fournit pas la mesure.</p>}
              </>
            )}
          </section>

          {bufferOn && (
            <section className="panel">
              <div className="ptitle"><h2>Meilleurs posts</h2><span className="note">Publiés ces 30 derniers jours, classés par interactions</span></div>
              {!top.length ? <p className="pbody note">Aucun post publié via Buffer sur la période.</p> : (
                <div className="scroll"><table>
                  <thead><tr><th>Post</th><th>Réseau</th><th className="num">Vues</th><th className="num">Interactions</th><th className="num">Engagement</th><th style={{ width: 1 }} /></tr></thead>
                  <tbody>{top.map(({ p, inter, item }) => (
                    <tr key={p.id}>
                      <td><div className="tp">{item?.hook ? <span className="hook"><Ital text={item.hook} /></span> : <span>{plain(p.text).slice(0, 90) || 'Sans texte'}</span>}<span className="note">{fmtDate(p.sent_at?.slice(0, 10))}</span></div></td>
                      <td>{p.network && <NetTag n={p.network} />}</td>
                      <td className="num">{fmtN(pick(p.metrics, 'views', 'impressions'))}</td>
                      <td className="num">{fmtN(inter)}</td>
                      <td className="num">{has(p.metrics, 'engagementRate') ? `${p.metrics.engagementRate.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : '—'}</td>
                      <td>{p.external_link && <a className="btn sm ghost" href={p.external_link} target="_blank" rel="noopener noreferrer" aria-label="Voir la publication"><ExternalLink size={14} /></a>}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </section>
          )}

          <div className="dgrid">
            <section className="panel">
              <div className="ptitle"><h2>Production</h2></div>
              <div className="pbody" style={{ display: 'grid', gap: 18 }}>
                {months.map((m) => (
                  <div key={m.id} className="mprog">
                    <div className="acts"><Link href={`/strategie/${m.id}`}><b>{m.label}</b></Link>{m.plan ? <Status s={m.plan.status} /> : <Status s="vide" label="À planifier" />}<span style={{ flex: 1 }} /><Link className="note" href={`/publication?mois=${m.id}`}>Publication</Link></div>
                    {m.retained ? (
                      <>
                        {[['Produits', m.ready, 'var(--car)'], ['Planifiés', m.planned, 'var(--info)'], ['Publiés', m.published, 'var(--ok)']].map(([l, n, c]) => (
                          <div key={l as string} className="mrow"><span>{l}</span><div className="pbar"><span style={{ width: `${Math.min(100, ((n as number) / m.retained) * 100)}%`, background: c as string }} /></div><span className="note">{n as number}/{m.retained}</span></div>
                        ))}
                      </>
                    ) : <span className="note">Aucun contenu retenu pour l’instant.</span>}
                  </div>
                ))}
              </div>
            </section>
            <section className="panel">
              <div className="ptitle"><h2>7 prochains jours</h2></div>
              {!upcoming.length ? <p className="pbody note">Rien de prévu cette semaine.</p> : (
                <ul className="uplist">{upcoming.map((i) => (
                  <li key={i.id}>
                    <span className="d">{fmtDate(i.date_iso)}<small>{i.time || '18:30'}</small></span>
                    <span className="h"><span className="tags"><NetTag n={i.network} /><TypeTag type={i.type} format={i.format} /></span><span className="hook"><Ital text={i.hook} /></span></span>
                    {i.buffer_status === 'planifie' || i.buffer_status === 'publie' ? <Status s={i.buffer_status === 'publie' ? 'termine' : 'en_cours'} label={i.buffer_status === 'publie' ? 'Publié' : 'Planifié'} />
                      : i.status === 'pret' ? (i.validated_at ? <Status s="valide" label="Validé, à planifier" /> : <Status s="a_valider" />) : <Status s={i.status} />}
                  </li>
                ))}</ul>
              )}
            </section>
          </div>
        </div>

        <aside className="panel todo" aria-label="À faire">
          <div className="ptitle"><h2>À faire</h2>{todos.length > 0 && <span className="chip">{todos.length}</span>}</div>
          {!todos.length ? <p className="pbody note">Rien ne t’attend pour le moment : tout est à jour.</p> : (
            <ul>{todos.map((t) => (
              <li key={t.id} className={t.level}>
                <span className="dot" aria-hidden="true" />
                <span className="tx"><span>{t.label}</span>{t.detail && <small>{t.detail}</small>}</span>
                <Link className="btn sm" href={t.href}>{t.cta}</Link>
              </li>
            ))}</ul>
          )}
        </aside>
      </main>
    </>
  );
}
