import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_NETWORKS, NET, NET_KINDS, fromKind, kindOf, monthFromId, norm, plain, startOf, type Kind, type Network } from '@/lib/constants';
import type { Item, NotionConfig, NotionReport, Plan, Proposal, Settings } from '@/lib/types';
import { NotionError, canWrite, cleanText, createPage, notionConfigured, readPages, readSchema, stateKey, stateLabel, updatePage, type Page, type State, type Values } from './notion';

// Synchronisation studio ↔ Notion, champ par champ. `base` garde les dernières valeurs communes :
// le côté qui s'en écarte est celui qui a changé, et c'est lui qui est recopié. Si les deux ont changé,
// ou si le contenu ne peut plus changer (déjà planifié…), rien n'est écrasé : la ligne est signalée.

type Shared = 'title' | 'date' | 'network' | 'kind' | 'caption';
const SHARED: Shared[] = ['title', 'date', 'network', 'kind', 'caption'];
const LABEL: Record<Shared, string> = { title: 'titre', date: 'date', network: 'réseau', kind: 'format', caption: 'légende' };
type Base = Partial<Record<Shared, string>> & { state?: State };
type Link = { id: string; database_id: string; proposal_id: string | null; base: Base; notion_state: string | null; page_url: string | null };
type ItemRow = Pick<Item, 'id' | 'batch_id' | 'status' | 'caption' | 'date_iso' | 'time' | 'buffer_status'>;

const MIGRATION = 'Lance d’abord la migration 0012_notion.sql dans Supabase.';
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function readNotionConfig(db: SupabaseClient): Promise<NotionConfig> {
  const { data, error } = await db.from('notion_config').select('*').eq('id', 1).maybeSingle<NotionConfig>();
  if (error || !data) throw new NotionError(!error || /notion_config/.test(error.message) ? MIGRATION : error.message, 409, 'migration');
  return data;
}

/** Lit toute une table (Supabase renvoie 1 000 lignes au plus par demande). */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let k = 0; ; k += 1000) {
    const rows = (must(await page(k, k + 999)) ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/** Format possible pour ce réseau (une « vidéo » Instagram est un reel, tout contenu Pinterest est une épingle). */
function kindFor(network: Network, kind: Kind | ''): Kind {
  if (kind && NET_KINDS[network].includes(kind)) return kind;
  return kind === 'video' && NET_KINDS[network].includes('reel') ? 'reel' : NET_KINDS[network][0];
}
const planOf = (date: string) => `p${date.slice(0, 4)}${date.slice(5, 7)}`;
const locked = (i?: ItemRow) => i?.buffer_status === 'planifie' || i?.buffer_status === 'publie' || i?.buffer_status === 'en_cours';

function studioValues(p: Proposal, i?: ItemRow): Record<Shared, string> {
  const caption = cleanText(i ? i.caption : p.caption);
  const date = (i ? i.date_iso : p.date) ?? '';
  const t = /^(\d{1,2}):(\d{2})/.exec((i ? i.time : p.time) ?? '');
  return {
    title: cleanText(plain(p.hook)) || caption.split('\n')[0].slice(0, 80).trim() || `Contenu ${NET[p.network].label}`,
    date: date && t ? `${date}T${t[1].padStart(2, '0')}:${t[2]}` : date,
    network: p.network, kind: kindOf(p.type, p.format), caption,
  };
}
/** État du studio, dans les mots de la base Notion. « Validé par Myriam » n'est jamais posé par le studio. */
function studioState(p: Proposal, i?: ItemRow): State | null {
  if (i?.buffer_status === 'publie') return 'publie';
  if (i?.buffer_status === 'planifie' || i?.buffer_status === 'en_cours') return 'programme';
  if (i?.status === 'a_reprendre') return 'a_modifier';
  return i || p.status === 'retenue' ? 'en_cours' : null;
}
function studioLink(p: Proposal, i?: ItemRow) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '');
  return /^https:\/\//.test(site) ? site + (i ? `/batchs/${i.batch_id}` : `/strategie/${p.plan_id}`) : '';
}

export type SyncResult = { skipped: string } | { ok: true; dry: boolean; report: NotionReport; last_sync: string | null };

/**
 * dry : calcule ce qui changerait, sans rien écrire. auto : lancement automatique (respecte l'interrupteur
 * et n'agit qu'une fois toutes les 10 minutes). budget : temps maximum, le reste est fait à la synchronisation suivante.
 */
export async function syncNotion(db: SupabaseClient, opts: { dry?: boolean; auto?: boolean; budget?: number } = {}): Promise<SyncResult> {
  if (!notionConfigured()) return { skipped: 'cle' };
  const cfg = await readNotionConfig(db);
  if (opts.auto && !cfg.auto) return { skipped: 'desactive' };
  if (opts.auto && cfg.last_sync && Date.now() - +new Date(cfg.last_sync) < 10 * 60_000) return { skipped: 'recent' };
  if (opts.dry) return { ok: true, dry: true, report: await run(db, cfg, true, Infinity), last_sync: cfg.last_sync };

  // Verrou : deux synchronisations en même temps créeraient des lignes en double.
  const now = new Date();
  const got = must(await db.from('notion_config').update({ busy_until: new Date(+now + 3 * 60_000).toISOString() }).eq('id', 1).or(`busy_until.is.null,busy_until.lt.${now.toISOString()}`).select('id'));
  if (!got?.length) return { skipped: 'en_cours' };
  try {
    const report = await run(db, cfg, false, Date.now() + (opts.budget ?? 80_000));
    const last_sync = new Date().toISOString();
    must(await db.from('notion_config').update({ busy_until: null, last_sync, last_error: null, report }).eq('id', 1));
    return { ok: true, dry: false, report, last_sync };
  } catch (e) {
    // last_sync avance aussi en cas d'échec, pour ne pas réessayer à chaque page ouverte.
    await db.from('notion_config').update({ busy_until: null, last_sync: new Date().toISOString(), last_error: e instanceof Error ? e.message : String(e) }).eq('id', 1);
    throw e;
  }
}

async function run(db: SupabaseClient, cfg: NotionConfig, dry: boolean, deadline: number): Promise<NotionReport> {
  const schema = await readSchema(cfg.database_url);
  const settings = must(await db.from('settings').select('*').eq('id', 1).single<Settings>())!;
  const start = startOf(settings);
  const [pages, proposals, items, links] = await Promise.all([
    readPages(schema),
    all<Proposal>((a, b) => db.from('proposals').select('*').gte('plan_id', start).order('id').range(a, b)),
    all<ItemRow>((a, b) => db.from('items').select('id,batch_id,status,caption,date_iso,time,buffer_status').order('id').range(a, b)),
    all<Link>((a, b) => db.from('notion_links').select('*').eq('database_id', schema.databaseId).order('id').range(a, b)),
  ]);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const itemOf = (p: Proposal) => (p.item_id ? itemById.get(p.item_id) : undefined);
  const pageById = new Map(pages.map((p) => [p.id, p]));
  const linkedPages = new Set(links.map((l) => l.id));
  const linkedProps = new Set(links.map((l) => l.proposal_id));
  const propById = new Map(proposals.map((p) => [p.id, p]));

  const report: NotionReport = { created: 0, imported: 0, linked: 0, to_notion: 0, to_studio: 0, remaining: 0, issues: [] };
  const issue = (title: string, text: string, url: string | null) => { if (report.issues.length < 60) report.issues.push({ title: title || 'Sans titre', text, url }); };
  /** Une ligne refusée n'arrête pas les autres ; un problème d'accès ou de limite arrête tout. */
  const guard = async (title: string, url: string | null, fn: () => Promise<void>) => {
    if (Date.now() > deadline) { report.remaining++; return; }
    try { await fn(); } catch (e) {
      if (e instanceof NotionError && ['cle', 'droits', 'limite'].includes(e.code)) throw e;
      issue(title, e instanceof Error ? e.message : String(e), url);
    }
  };
  const saveLink = async (l: Link) => { if (!dry) must(await db.from('notion_links').upsert(l)); };

  /** Compare un contenu et sa ligne Notion, puis recopie chaque changement de l'autre côté. */
  async function reconcile(p: Proposal, page: Page, link: Link, isNew: boolean) {
    const i = itemOf(p);
    const S = studioValues(p, i);
    const base: Base = { ...link.base };
    const toNotion: Values = {};
    const toStudio: Partial<Record<Shared, string>> = {};
    const blocked: string[] = [], both: string[] = [];

    for (const f of SHARED) {
      let n = page[f];
      if (n === null || !schema.cols[f]) continue;
      const s = S[f];
      if (f === 'date' && n.length === 10 && s.length > 10) n += s.slice(10); // date sans heure dans Notion : l'heure du studio reste
      if (f === 'kind' && n) n = kindFor((page.network || p.network) as Network, n as Kind);
      if (n === s) { base[f] = s; continue; }
      const push = () => { if (canWrite(schema, f, s)) toNotion[f] = s; };
      if (!n) { push(); continue; }                                    // vide dans Notion : rempli par le studio
      if (isNew && f === 'title') { push(); continue; }                // ligne reconnue par son titre : seule la casse diffère
      if (s && base[f] === undefined) { both.push(LABEL[f]); continue; }
      if (base[f] === n) { push(); continue; }                         // le studio a changé
      if (s && base[f] !== s) { both.push(LABEL[f]); continue; }       // les deux ont changé
      const crossMonth = f === 'date' && planOf(n) !== p.plan_id;
      if (locked(i) || crossMonth || (p.item_id && f !== 'caption' && f !== 'date')) blocked.push(LABEL[f] + (crossMonth ? ' (autre mois)' : ''));
      else toStudio[f] = n;
    }
    if (both.length) issue(page.title, `Valeur différente dans le studio et dans Notion (${both.join(', ')}) : mets la même des deux côtés.`, page.url);
    if (blocked.length) issue(page.title, `Changement Notion non repris (${blocked.join(', ')}) : ${locked(i) ? 'le contenu est déjà planifié ou publié' : p.item_id ? 'le contenu est déjà en production' : 'crée plutôt le contenu dans le nouveau mois'}.`, page.url);

    // État : le studio n'écrit que quand SON état change, et « en cours » ne remplace jamais un état posé par l'équipe.
    const want = studioState(p, i);
    const cur = stateKey(page.state ?? '');
    let label = page.state;
    if (page.state !== null && want && want !== base.state) {
      if (want === cur || (want === 'en_cours' && cur && cur !== base.state)) base.state = want;
      else if (canWrite(schema, 'state', want)) { toNotion.state = want; label = stateLabel(schema, want); }
    }
    const url = studioLink(p, i);
    if (page.link !== null && url && page.link !== url) toNotion.link = url;

    // Notion → studio
    const patch: Record<string, unknown> = {};
    if (toStudio.title) patch.hook = toStudio.title;
    if (toStudio.caption) patch.caption = toStudio.caption;
    if (toStudio.date) { patch.date = toStudio.date.slice(0, 10); if (toStudio.date.length > 10) patch.time = toStudio.date.slice(11); }
    if (toStudio.network || toStudio.kind) {
      const network = (toStudio.network ?? p.network) as Network;
      const kind = kindFor(network, (toStudio.kind ?? S.kind) as Kind);
      Object.assign(patch, { type: fromKind(kind).type, format: fromKind(kind).format, network });
      toStudio.network = network; toStudio.kind = kind;
      if (page.kind !== null && page.kind !== kind && canWrite(schema, 'kind', kind)) toNotion.kind = kind;
    }
    // Validé dans Notion : la proposition est retenue (une seule fois, l'équipe peut revenir dessus dans le studio).
    if (cur === 'valide' && p.status === 'proposee' && stateKey(link.notion_state ?? '') !== 'valide') patch.status = 'retenue';

    if (Object.keys(patch).length) {
      if (!dry) {
        must(await db.from('proposals').update(patch).eq('id', p.id));
        if (i) {
          const ip = { ...('caption' in patch ? { caption: patch.caption } : {}), ...('date' in patch ? { date_iso: patch.date } : {}), ...('time' in patch ? { time: patch.time } : {}) };
          if (Object.keys(ip).length) must(await db.from('items').update(ip).eq('id', i.id));
        }
      }
      report.to_studio++;
      Object.assign(base, toStudio);
    }
    // Studio → Notion
    if (Object.keys(toNotion).length) {
      if (!dry) await updatePage(schema, page.id, toNotion);
      report.to_notion++;
      for (const f of SHARED) if (toNotion[f] !== undefined) base[f] = toNotion[f];
      if (toNotion.state) base.state = toNotion.state as State;
    }
    const next: Link = { ...link, base, notion_state: label || null, page_url: page.url };
    if (isNew || JSON.stringify(sorted(base)) !== JSON.stringify(sorted(link.base)) || next.notion_state !== link.notion_state || next.page_url !== link.page_url) await saveLink(next);
  }

  // 1. Contenus déjà reliés.
  for (const l of links) {
    const p = l.proposal_id ? propById.get(l.proposal_id) : undefined;
    const page = pageById.get(l.id);
    if (!p || !page || p.status === 'ecartee') continue; // supprimé d'un côté ou écarté : on laisse l'autre tel quel
    await guard(page.title, page.url, () => reconcile(p, page, l, false));
  }

  // 2. Lignes Notion pas encore reliées : même contenu dans le studio, sinon nouvelle proposition.
  const free = proposals.filter((p) => !linkedProps.has(p.id));
  const byTitle = new Map<string, Proposal[]>();
  for (const p of free) { const k = norm(studioValues(p, itemOf(p)).title); byTitle.set(k, [...(byTitle.get(k) ?? []), p]); }
  let plans: Set<string> | null = null;
  let undated = 0;
  for (const page of pages) {
    if (linkedPages.has(page.id) || !page.title) continue;
    const day = (page.date ?? '').slice(0, 10);
    const twin = (byTitle.get(norm(page.title)) ?? []).find((p) => {
      if (linkedProps.has(p.id)) return false;
      const s = studioValues(p, itemOf(p));
      return (!day || !s.date || day === s.date.slice(0, 10)) && (!page.network || page.network === s.network);
    });
    if (twin) {
      linkedProps.add(twin.id);
      await guard(page.title, page.url, async () => {
        const link: Link = { id: page.id, database_id: schema.databaseId, proposal_id: twin.id, base: {}, notion_state: null, page_url: page.url };
        if (twin.status === 'ecartee') await saveLink({ ...link, notion_state: page.state || null });
        else await reconcile(twin, page, link, true);
        report.linked++;
      });
      continue;
    }
    const st = stateKey(page.state ?? '');
    if (st === 'programme' || st === 'publie') continue; // déjà traité hors du studio
    if (!day) { undated++; if (undated <= 20) issue(page.title, 'Pas encore dans le studio : ajoute une date dans Notion.', page.url); continue; }
    const planId = planOf(day);
    const m = monthFromId(planId);
    if (!m || planId < start) continue;
    await guard(page.title, page.url, async () => {
      const network = (page.network || (page.kind ? fromKind(page.kind as Kind).network : 'instagram')) as Network;
      const kind = kindFor(network, (page.kind ?? '') as Kind | '');
      const { type, format } = fromKind(kind);
      const row = {
        id: `${planId}-n${page.id.replace(/-/g, '')}`, plan_id: planId, network, type, format, hook: page.title, caption: page.caption || null,
        date: day, time: page.date!.length > 10 ? page.date!.slice(11) : null, notes: null, origin: 'manuel' as const, status: st === 'valide' ? 'retenue' as const : 'proposee' as const,
      };
      if (!dry) {
        plans ??= new Set((must(await db.from('plans').select('id')) ?? []).map((x: Pick<Plan, 'id'>) => x.id));
        if (!plans.has(planId)) {
          must(await db.from('plans').upsert({
            id: planId, year: m.year, month_index: m.monthIndex, month: m.month, name: `Stratégie ${m.month}`, status: 'brouillon',
            brief: { topics: [], recos: '', avoid: '', rhythm: settings.default_rhythm, networks: settings.networks?.length ? settings.networks : DEFAULT_NETWORKS },
          }, { onConflict: 'id', ignoreDuplicates: true }));
          plans.add(planId);
        }
        must(await db.from('proposals').upsert(row, { onConflict: 'id', ignoreDuplicates: true }));
      }
      report.imported++;
      const p = { idx: null, pillar: null, trend: null, objective: null, topic_id: null, item_id: null, batch_id: null, ...row } as Proposal;
      const s = studioValues(p);
      const base: Base = {};
      for (const f of SHARED) if (page[f]) base[f] = s[f];
      await saveLink({ id: page.id, database_id: schema.databaseId, proposal_id: p.id, base, notion_state: page.state || null, page_url: page.url });
    });
  }
  if (undated > 20) issue('Autres lignes', `${undated - 20} autres lignes Notion n’ont pas de date.`, null);

  // 3. Contenus retenus sans ligne Notion : une ligne est créée.
  for (const p of free) {
    if (linkedProps.has(p.id) || p.status !== 'retenue') continue;
    const i = itemOf(p);
    const s = studioValues(p, i);
    await guard(s.title, null, async () => {
      const state = studioState(p, i);
      const values: Values = { ...s, ...(state ? { state } : {}), ...(studioLink(p, i) ? { link: studioLink(p, i) } : {}) };
      if (!dry) {
        const page = await createPage(schema, values);
        const base: Base = {};
        for (const f of SHARED) if (canWrite(schema, f, s[f])) base[f] = s[f];
        const wrote = state && canWrite(schema, 'state', state);
        if (wrote) base.state = state;
        await saveLink({ id: page.id, database_id: schema.databaseId, proposal_id: p.id, base, notion_state: wrote ? stateLabel(schema, state) : null, page_url: page.url });
      }
      report.created++;
    });
  }
  return report;
}

const sorted = (o: object) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
