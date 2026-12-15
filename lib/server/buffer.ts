import 'server-only';

// Client minimal de l'API Buffer (GraphQL https://api.buffer.com, clé personnelle dans BUFFER_API_KEY).
// Médias : envoyés par URL (uploads.buffer.com/uploads/url), puis attachés au post par leur id.

const API = process.env.BUFFER_API_URL || 'https://api.buffer.com';
const UPLOAD_URL = process.env.BUFFER_UPLOAD_URL || 'https://uploads.buffer.com/uploads/url';

export class BufferError extends Error {
  constructor(message: string, public status = 500, public code?: string) { super(message); }
}
export const bufferConfigured = () => !!process.env.BUFFER_API_KEY;
const key = () => {
  const k = process.env.BUFFER_API_KEY;
  if (!k) throw new BufferError('La clé Buffer n’est pas configurée (variable BUFFER_API_KEY dans Vercel).', 503, 'non_configure');
  return k;
};

function rateMessage(res: Response, body: unknown) {
  const ext = (body as { errors?: { extensions?: { window?: string } }[] })?.errors?.[0]?.extensions;
  const wait = Number(res.headers.get('retry-after')) || 0;
  return `Limite de l’API Buffer atteinte${ext?.window ? ` (fenêtre ${ext.window})` : ''}.${wait ? ` Réessaie dans ${Math.ceil(wait / 60)} min.` : ''}`;
}

export async function gql<T = Record<string, unknown>>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const body = await res.json().catch(() => null) as { data?: T; errors?: { message: string; extensions?: { code?: string } }[] } | null;
  if (res.status === 429) throw new BufferError(rateMessage(res, body), 429, 'rate_limit');
  if (res.status === 401 || res.status === 403) throw new BufferError('Clé Buffer refusée : vérifie BUFFER_API_KEY et ses permissions (publication, médias, statistiques).', 401, 'auth');
  if (body?.errors?.length) {
    const m = body.errors.map((e) => e.message).join(' · ');
    throw new BufferError(`Buffer : ${m}`, res.ok ? 400 : res.status, body.errors[0].extensions?.code);
  }
  if (!res.ok || !body?.data) throw new BufferError(`Buffer a répondu ${res.status}.`, res.status);
  return body.data;
}

// ------------------------------------------------------------------ compte et comptes sociaux
export type BufferChannel = { id: string; name: string; service: string; displayName: string | null; avatar: string; isQueuePaused: boolean; boards?: { serviceId: string; name: string }[] };

export async function organizations() {
  const d = await gql<{ account: { email: string; organizations: { id: string; name: string }[] } }>(`query { account { email organizations { id name } } }`);
  return d.account;
}

export async function channels(organizationId: string): Promise<BufferChannel[]> {
  const d = await gql<{ channels: (Omit<BufferChannel, 'boards'> & { metadata?: { boards?: { serviceId: string; name: string }[] } | null })[] }>(
    `query Ch($input: ChannelsInput!) { channels(input: $input) { id name service displayName avatar isQueuePaused metadata { ... on PinterestMetadata { boards { serviceId name } } } } }`,
    { input: { organizationId } },
  ).catch(async (e) => {
    // Si le fragment Pinterest n'est pas accepté, on retente sans les tableaux.
    if (e instanceof BufferError && e.status === 400) {
      return gql<{ channels: Omit<BufferChannel, 'boards'>[] }>(`query Ch($input: ChannelsInput!) { channels(input: $input) { id name service displayName avatar isQueuePaused } }`, { input: { organizationId } });
    }
    throw e;
  });
  return d.channels.map((c) => {
    const { metadata, ...rest } = c as typeof c & { metadata?: { boards?: { serviceId: string; name: string }[] } | null };
    return { ...rest, boards: metadata?.boards ?? undefined };
  });
}

// ------------------------------------------------------------------ médias
/** Envoie un fichier à Buffer depuis une URL publique (URL signée Supabase) et attend qu'il soit prêt. */
export async function uploadFromUrl(url: string, name: string, organizationId: string): Promise<{ id: string; type: 'image' | 'video' }> {
  const res = await fetch(UPLOAD_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json', Prefer: 'wait=55' },
    body: JSON.stringify({ url, metadata: { name, organizationId } }),
    cache: 'no-store',
  });
  const body = await res.json().catch(() => null) as { id?: string; status?: string; type?: string; message?: string; error?: string } | null;
  if (res.status === 429) throw new BufferError(`Trop d’envois de médias vers Buffer (30 par minute, 300 par heure).${res.headers.get('retry-after') ? ` Réessaie dans ${res.headers.get('retry-after')} s.` : ''}`, 429, 'rate_limit');
  if (res.status === 422) throw new BufferError(`Buffer n’a pas pu traiter le fichier ${name}.`, 422);
  if (!res.ok || !body?.id) throw new BufferError(`Envoi du fichier ${name} vers Buffer impossible (${res.status}${body?.message ? ` : ${body.message}` : ''}).`, res.status);
  const type: 'image' | 'video' = /\.(mp4|mov|m4v|webm)$/i.test(name) ? 'video' : 'image';
  if (body.status === 'ready' || res.status === 200) return { id: body.id, type };
  if (body.status === 'failed') throw new BufferError(`Buffer a refusé le fichier ${name}.`, 422);

  // 202 : encore en traitement → on interroge l'état (5 s, puis double, 60 s max entre deux).
  let wait = 5000;
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    const d = await gql<{ assets: { edges: { node: { id: string; status: string } }[] } }>(
      `query A($input: AssetsInput!) { assets(input: $input) { edges { node { id status } } } }`,
      { input: { organizationId, ids: [body.id] } },
    );
    const st = d.assets.edges[0]?.node.status;
    if (st === 'ready') return { id: body.id, type };
    if (st === 'failed') throw new BufferError(`Buffer n’a pas pu traiter le fichier ${name}.`, 422);
    wait = Math.min(wait * 2, 60_000);
  }
  throw new BufferError(`Le fichier ${name} est toujours en traitement chez Buffer : réessaie dans quelques minutes.`, 504);
}

// ------------------------------------------------------------------ posts
export type CreatePost = {
  channelId: string; text: string; dueAt: string;
  assets: ({ image: { id: string } } | { video: { id: string } })[];
  metadata?: Record<string, unknown>;
};
export async function createPost(p: CreatePost): Promise<string> {
  const d = await gql<{ createPost: { post?: { id: string }; message?: string } }>(
    `mutation C($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }`,
    { input: { channelId: p.channelId, text: p.text, dueAt: p.dueAt, mode: 'customScheduled', schedulingType: 'automatic', needsApproval: false, assets: p.assets, source: 'luma-studio', ...(p.metadata ? { metadata: p.metadata } : {}) } },
  );
  if (!d.createPost.post?.id) throw new BufferError(`Buffer a refusé le post : ${d.createPost.message ?? 'raison inconnue'}`, 400);
  return d.createPost.post.id;
}
export async function deletePost(id: string) {
  const d = await gql<{ deletePost: { id?: string; message?: string } }>(
    `mutation D($input: DeletePostInput!) { deletePost(input: $input) { ... on DeletePostSuccess { id } ... on MutationError { message } } }`,
    { input: { id } },
  );
  if (!d.deletePost.id && d.deletePost.message && !/not.?found|introuvable/i.test(d.deletePost.message)) throw new BufferError(`Suppression impossible : ${d.deletePost.message}`, 400);
}

export type BufferPost = {
  id: string; status: string; dueAt: string | null; sentAt: string | null; channelId: string; channelService: string;
  text: string | null; externalLink: string | null; metrics: { type: string; value: number; unit: string }[] | null; metricsUpdatedAt: string | null;
};
/** Posts des comptes suivis entre deux dates (pagination par 50, 6 pages maximum). */
export async function posts(organizationId: string, channelIds: string[], start: Date, end: Date): Promise<BufferPost[]> {
  const out: BufferPost[] = [];
  let after: string | null = null;
  for (let page = 0; page < 6; page++) {
    const d: { posts: { edges: { node: BufferPost }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await gql(
      `query P($input: PostsInput!, $after: String) { posts(first: 50, after: $after, input: $input) {
        edges { node { id status dueAt sentAt channelId channelService text externalLink metrics { type value unit } metricsUpdatedAt } }
        pageInfo { hasNextPage endCursor } } }`,
      { after, input: { organizationId, filter: { channelIds, dueAt: { start: start.toISOString(), end: end.toISOString() } }, sort: [{ field: 'dueAt', direction: 'desc' }] } },
    );
    out.push(...d.posts.edges.map((e) => e.node));
    if (!d.posts.pageInfo.hasNextPage || !d.posts.pageInfo.endCursor) break;
    after = d.posts.pageInfo.endCursor;
  }
  return out;
}

/** Statistiques agrégées : une requête GraphQL avec un alias par (réseau, période). */
export async function aggregates(organizationId: string, wanted: { alias: string; channelId: string; start: Date; end: Date }[]) {
  if (!wanted.length) return {} as Record<string, { metrics: { type: string; value: number; unit: string }[] | null; metricsUpdatedAt: string | null }>;
  const vars: Record<string, unknown> = {};
  const defs: string[] = [];
  const fields = wanted.map((w, k) => {
    vars[`i${k}`] = { organizationId, startDateTime: w.start.toISOString(), endDateTime: w.end.toISOString(), channelIds: [w.channelId] };
    defs.push(`$i${k}: AggregatedPostMetricsInput!`);
    return `${w.alias}: aggregatedPostMetrics(input: $i${k}) { metrics { type value unit } metricsUpdatedAt }`;
  });
  return gql<Record<string, { metrics: { type: string; value: number; unit: string }[] | null; metricsUpdatedAt: string | null }>>(`query G(${defs.join(', ')}) { ${fields.join('\n')} }`, vars);
}

// ------------------------------------------------------------------ dates
/** « 2027-02-14 » + « 18:30 » à l'heure de Madrid → instant UTC (ISO). */
export function madridToUtc(date: string, time?: string | null) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (/^\d{1,2}:\d{2}/.test(time ?? '') ? time! : '18:30').split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = (at: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t).toISOString();
}
