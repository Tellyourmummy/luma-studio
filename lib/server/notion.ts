import 'server-only';
import { norm, type Kind, type Network } from '@/lib/constants';

// Client Notion (API 2025-09-03 : une base contient une ou plusieurs « sources de données »).
// Clé : NOTION_TOKEN, uniquement côté serveur. Le studio ne supprime rien et ne change jamais les colonnes.

const API = 'https://api.notion.com/v1';
const VERSION = '2025-09-03';

export class NotionError extends Error {
  constructor(message: string, public status = 500, public code = '') { super(message); }
}
export const notionConfigured = () => !!process.env.NOTION_TOKEN;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': VERSION, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return res.json() as Promise<T>;
    // Trop de demandes : la requête n'a pas été traitée, on peut la renvoyer sans risque de doublon.
    if (res.status === 429 && attempt < 3) { await sleep(Math.min(Number(res.headers.get('retry-after')) || 1, 10) * 1000); continue; }
    const err = await res.json().catch(() => ({})) as { message?: string; code?: string };
    if (res.status === 401) throw new NotionError('Notion refuse la clé : vérifie NOTION_TOKEN dans Vercel.', 409, 'cle');
    if (res.status === 403) throw new NotionError('L’intégration Notion n’a pas les droits nécessaires : autorise la lecture, la modification et l’ajout de contenu.', 409, 'droits');
    if (res.status === 404) throw new NotionError('Base Notion introuvable : vérifie le lien, et que la base est partagée avec l’intégration (••• → Connexions).', 409, 'acces');
    if (res.status === 429) throw new NotionError('Notion reçoit trop de demandes : réessaie dans quelques minutes.', 503, 'limite');
    throw new NotionError(`Notion : ${err.message || `erreur ${res.status}`}`, res.status >= 500 ? 502 : 400, err.code || 'notion');
  }
}

/** Identifiant de la base à partir de son lien (le « v=… » est l'identifiant de la vue, pas de la base). */
export function databaseId(url?: string | null) {
  const path = String(url ?? '').trim().split(/[?#]/)[0].replace(/-/g, '');
  return /([0-9a-f]{32})\/?$/i.exec(path)?.[1].toLowerCase() ?? null;
}

/* ------------------------------------------------------------ colonnes */
type Prop = { id: string; name: string; type: string } & Record<string, { options?: { name: string }[] } | string>;
export type Column = { name: string; type: string; options: string[] };
export type Field = 'title' | 'state' | 'date' | 'network' | 'kind' | 'caption' | 'link';
export type Schema = { databaseId: string; sourceId: string; name: string; cols: Partial<Record<Field, Column>>; missingOptions: { column: string; options: string[] }[]; severalSources: boolean };

/** Colonnes reconnues, par leur nom (sans tenir compte des accents ni des majuscules) et leur type Notion. */
const COLUMNS: { field: Field; names: string[]; types: string[] }[] = [
  { field: 'state', names: ['etat', 'statut', 'status'], types: ['status', 'select'] },
  { field: 'date', names: ['date', 'date de publication', 'date de post', 'date de parution', 'publication'], types: ['date'] },
  { field: 'network', names: ['reseau', 'reseaux', 'reseau social', 'reseaux sociaux', 'plateforme', 'plateformes', 'canal'], types: ['select', 'multi_select', 'status'] },
  { field: 'kind', names: ['format', 'formats', 'type', 'type de contenu', 'type de post'], types: ['select', 'multi_select', 'status'] },
  { field: 'caption', names: ['legende', 'texte', 'texte de publication', 'description', 'caption'], types: ['rich_text'] },
  { field: 'link', names: ['lien studio', 'lien vers le studio', 'lien luma studio', 'studio', 'luma studio'], types: ['url'] },
];

export type State = 'valide' | 'en_cours' | 'a_modifier' | 'programme' | 'publie';
export function stateKey(label: string): State | 'autre' | '' {
  const n = norm(label);
  if (!n) return '';
  if (n === 'valide' || n === 'validee' || n.startsWith('valide par')) return 'valide';
  if (n === 'en cours') return 'en_cours';
  if (n === 'a modifier') return 'a_modifier';
  if (n === 'programme' || n === 'programmee') return 'programme';
  if (n === 'publie' || n === 'publiee') return 'publie';
  return 'autre';
}
export function networkKey(label: string): Network | '' {
  const n = norm(label);
  return n === 'insta' || n === 'ig' ? 'instagram' : n === 'fb' ? 'facebook' : n === 'tik tok' ? 'tiktok' : (['instagram', 'facebook', 'tiktok', 'pinterest'] as const).find((x) => x === n) ?? '';
}
export function kindKey(label: string): Kind | '' {
  const n = norm(label).replace(/s$/, '');
  const map: Record<string, Kind> = { post: 'post', 'post simple': 'post', 'post seul': 'post', carrousel: 'carrousel', carousel: 'carrousel', story: 'story', storie: 'story', reel: 'reel', video: 'video', 'video tiktok': 'video', epingle: 'pin', pin: 'pin' };
  return map[n] ?? '';
}
const KEY = { state: stateKey, network: networkKey, kind: kindKey } as const;
const WANTED: { field: keyof typeof KEY; options: [string, string][] }[] = [
  { field: 'state', options: [['en_cours', 'en cours'], ['a_modifier', 'à modifier'], ['programme', 'programmé'], ['publie', 'publié'], ['valide', 'validé par Myriam']] },
  { field: 'network', options: [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['pinterest', 'Pinterest']] },
  { field: 'kind', options: [['post', 'Post'], ['carrousel', 'Carrousel'], ['story', 'Story'], ['reel', 'Reel'], ['video', 'Vidéo'], ['pin', 'Épingle']] },
];

export async function readSchema(url?: string | null): Promise<Schema> {
  const id = databaseId(url);
  if (!id) throw new NotionError('Lien de la base Notion invalide : ouvre la base en pleine page dans Notion et copie son lien.', 400, 'lien');
  const db = await call<{ title?: { plain_text: string }[]; data_sources?: { id: string }[] }>('GET', `/databases/${id}`);
  const sourceId = db.data_sources?.[0]?.id;
  if (!sourceId) throw new NotionError('Cette base Notion ne contient aucune donnée accessible : partage la base d’origine (pas une vue liée) avec l’intégration.', 409, 'acces');
  const src = await call<{ properties: Record<string, Prop> }>('GET', `/data_sources/${sourceId}`);
  const props = Object.entries(src.properties).map(([name, p]) => ({ name, type: p.type, options: ((p[p.type] as { options?: { name: string }[] } | undefined)?.options ?? []).map((o) => o.name) }));
  const cols: Schema['cols'] = { title: props.find((p) => p.type === 'title') };
  for (const c of COLUMNS) {
    for (const n of c.names) { const p = props.find((x) => norm(x.name) === n && c.types.includes(x.type)); if (p) { cols[c.field] = p; break; } }
  }
  // Une seule colonne de type date : c'est elle, quel que soit son nom.
  const dates = props.filter((p) => p.type === 'date');
  if (!cols.date && dates.length === 1) cols.date = dates[0];
  const missingOptions = WANTED.flatMap(({ field, options }) => {
    const col = cols[field];
    const miss = col ? options.filter(([k]) => !col.options.some((o) => KEY[field](o) === k)).map(([, l]) => l) : [];
    return miss.length ? [{ column: col!.name, options: miss }] : [];
  });
  return { databaseId: id, sourceId, name: (db.title ?? []).map((t) => t.plain_text).join('') || 'Base Notion', cols, missingOptions, severalSources: db.data_sources!.length > 1 };
}

/* ------------------------------------------------------------ lignes */
type RawProp = { type: string; title?: { plain_text: string }[]; rich_text?: { plain_text: string }[]; select?: { name: string } | null; status?: { name: string } | null; multi_select?: { name: string }[]; date?: { start: string } | null; url?: string | null };
type RawPage = { id: string; url: string; archived?: boolean; in_trash?: boolean; properties: Record<string, RawProp> };
/** Valeurs lues : '' = vide ; null = colonne absente ou valeur que le studio ne sait pas lire (à laisser telle quelle). */
export type Page = { id: string; url: string; title: string; state: string | null; date: string | null; network: string | null; kind: string | null; caption: string | null; link: string | null };

/** « 2027-01-05 » ou « 2027-01-05T18:30 » (heure de Madrid, comme dans le studio). */
function madrid(start: string) {
  if (!/T.*(Z|[+-]\d{2}:?\d{2})$/.test(start)) return start.slice(0, 16);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(start)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export const cleanText = (s?: string | null) => String(s ?? '').replace(/\r\n?/g, '\n').trim();

function readPage(raw: RawPage, cols: Schema['cols']): Page {
  const prop = (f: Field) => (cols[f] ? raw.properties[cols[f]!.name] : undefined);
  const labels = (f: Field) => {
    const p = prop(f);
    if (!p) return null;
    return p.type === 'multi_select' ? (p.multi_select ?? []).map((o) => o.name) : [p.select?.name ?? p.status?.name ?? ''].filter(Boolean);
  };
  const choice = (f: 'network' | 'kind') => {
    const l = labels(f);
    if (!l) return null;
    if (!l.length) return '';
    return (l.length === 1 && KEY[f](l[0])) || null; // plusieurs choix, ou choix inconnu : on n'y touche pas
  };
  // Au-delà de 25 fragments, Notion peut renvoyer un texte incomplet : on ne s'en sert pas.
  const cap = prop('caption')?.rich_text;
  return {
    id: raw.id, url: raw.url,
    title: cleanText((prop('title')?.title ?? []).map((t) => t.plain_text).join('')),
    state: labels('state')?.[0] ?? (cols.state ? '' : null),
    date: cols.date ? (prop('date')?.date?.start ? madrid(prop('date')!.date!.start) : '') : null,
    network: choice('network'), kind: choice('kind'),
    caption: cap && cap.length < 25 ? cleanText(cap.map((t) => t.plain_text).join('')) : null,
    link: cols.link ? prop('link')?.url ?? '' : null,
  };
}

export async function readPages(schema: Schema): Promise<Page[]> {
  const out: Page[] = [];
  let cursor: string | undefined;
  do {
    const r = await call<{ results: RawPage[]; has_more: boolean; next_cursor: string | null; request_status?: { type: string } }>('POST', `/data_sources/${schema.sourceId}/query`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    // Liste incomplète = risque de créer des doublons : on préfère s'arrêter.
    if (r.request_status?.type === 'incomplete') throw new NotionError('La base Notion est trop grande pour être lue en entier (10 000 lignes maximum).', 409, 'taille');
    for (const p of r.results) if (p.properties && !p.archived && !p.in_trash) out.push(readPage(p, schema.cols));
    cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
  } while (cursor);
  return out;
}

/** Texte découpé en morceaux de 2 000 caractères (limite Notion), sans couper un emoji. */
function chunks(s: string) {
  const out: { type: 'text'; text: { content: string } }[] = [];
  for (let i = 0; i < s.length;) {
    let end = Math.min(i + 2000, s.length);
    if (end < s.length && /[\uD800-\uDBFF]/.test(s[end - 1])) end--;
    out.push({ type: 'text', text: { content: s.slice(i, end) } });
    i = end;
  }
  return out;
}
export type Values = Partial<Record<Field, string>>;

/** Vrai si la valeur peut être écrite : colonne présente et, pour une liste, choix déjà créé par l'équipe. */
export function canWrite(schema: Schema, f: Field, value: string) {
  const col = schema.cols[f];
  if (!col) return false;
  return !(f === 'state' || f === 'network' || f === 'kind') || !value || col.options.some((o) => KEY[f](o) === value);
}
function toProps(schema: Schema, values: Values) {
  const out: Record<string, unknown> = {};
  for (const [f, v] of Object.entries(values) as [Field, string][]) {
    if (!canWrite(schema, f, v)) continue;
    const col = schema.cols[f]!;
    if (f === 'title') out[col.name] = { title: chunks(v) };
    else if (f === 'caption') out[col.name] = { rich_text: chunks(v) };
    else if (f === 'link') out[col.name] = { url: v || null };
    else if (f === 'date') out[col.name] = { date: v ? (v.includes('T') ? { start: `${v}:00`, time_zone: 'Europe/Madrid' } : { start: v }) : null };
    else {
      const name = col.options.find((o) => v && KEY[f](o) === v);
      out[col.name] = col.type === 'multi_select' ? { multi_select: name ? [{ name }] : [] } : { [col.type]: name ? { name } : null };
    }
  }
  return out;
}
export const createPage = (schema: Schema, values: Values) =>
  call<{ id: string; url: string }>('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: schema.sourceId }, properties: toProps(schema, values) });
export const updatePage = (schema: Schema, id: string, values: Values) =>
  call<{ id: string }>('PATCH', `/pages/${id}`, { properties: toProps(schema, values) });
/** Libellé exact du choix « État » dans la base de l'équipe. */
export const stateLabel = (schema: Schema, s: State) => schema.cols.state?.options.find((o) => stateKey(o) === s) ?? null;
