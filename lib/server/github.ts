import 'server-only';

// Accès GitHub du studio (lecture des pull requests et des versions, mise en ligne).
// GITHUB_TOKEN = jeton « fine-grained » limité au dépôt du studio : Contents (lecture/écriture),
// Pull requests (lecture/écriture), Deployments (lecture), Metadata (lecture).

export const REPO = process.env.GITHUB_REPO || 'Tellyourmummy/luma-studio';
export const githubOn = () => !!process.env.GITHUB_TOKEN;

export class GithubError extends Error { constructor(message: string, public status: number) { super(message); } }

async function gh<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new GithubError('GitHub n’est pas branché (variable GITHUB_TOKEN).', 503);
  const res = await fetch(`${process.env.GITHUB_API_URL || 'https://api.github.com'}/repos/${REPO}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body as { message?: string })?.message || `HTTP ${res.status}`;
    const hint = res.status === 401 ? 'Jeton GitHub invalide ou expiré.'
      : res.status === 403 || res.status === 404 ? `Accès GitHub refusé (${msg}) : vérifie les droits du jeton sur ${REPO}.`
      : res.status === 405 || res.status === 409 ? `GitHub refuse la fusion : ${msg}`
      : msg;
    throw new GithubError(hint, res.status);
  }
  return body as T;
}

export type Pr = { number: number; state: 'open' | 'closed'; merged_at: string | null; merged: boolean; mergeable: boolean | null; mergeable_state?: string; html_url: string; title: string; head: { ref: string; sha: string }; merge_commit_sha: string | null; user?: { login: string } };

export const getPr = (n: number) => gh<Pr>(`/pulls/${n}`);

/** Adresse de la version de test Vercel d'un commit (déploiement « Preview » réussi), si elle existe. */
export async function previewUrl(sha: string): Promise<string | null> {
  const deps = await gh<{ id: number; environment: string }[]>(`/deployments?sha=${sha}&per_page=10`);
  for (const d of deps) {
    if (/production/i.test(d.environment)) continue;
    const st = await gh<{ state: string; environment_url?: string; target_url?: string }[]>(`/deployments/${d.id}/statuses?per_page=5`);
    const ok = st.find((s) => s.state === 'success');
    if (ok?.environment_url) return ok.environment_url;
  }
  return null;
}

export async function mergePr(n: number, title: string) {
  return gh<{ merged: boolean; sha: string; message: string }>(`/pulls/${n}/merge`, { method: 'PUT', body: JSON.stringify({ merge_method: 'merge', commit_title: title }) });
}
export async function closePr(n: number, comment?: string) {
  if (comment) await gh(`/issues/${n}/comments`, { method: 'POST', body: JSON.stringify({ body: comment }) });
  return gh(`/pulls/${n}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
}

/** Contenu d'un fichier du dépôt sur une branche (texte). */
export async function fileAt(path: string, ref: string) {
  const f = await gh<{ content?: string; encoding?: string; size: number }>(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`);
  if (!f.content) return '';
  return Buffer.from(f.content, (f.encoding as BufferEncoding) || 'base64').toString('utf8');
}

export type Version = { n: number; pr: number; title: string; merged_at: string; sha: string | null; branch: string; author: string | null; url: string };

/** Versions = pull requests fusionnées dans main, numérotées dans l'ordre de mise en ligne (v1 = la première). */
export async function versions(): Promise<Version[]> {
  const all: Pr[] = [];
  for (let page = 1; page <= 5; page++) {
    const list = await gh<Pr[]>(`/pulls?state=closed&base=main&per_page=100&sort=created&direction=asc&page=${page}`);
    all.push(...list);
    if (list.length < 100) break;
  }
  return all.filter((p) => p.merged_at)
    .sort((a, b) => a.merged_at!.localeCompare(b.merged_at!))
    .map((p, i) => ({ n: i + 1, pr: p.number, title: p.title, merged_at: p.merged_at!, sha: p.merge_commit_sha, branch: p.head.ref, author: p.user?.login ?? null, url: p.html_url }));
}
