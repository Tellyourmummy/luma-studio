import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fireRoutine } from '@/lib/routine';
import { getPr, githubOn, previewUrl, versions } from './github';

export type EvolMode = 'coder' | 'reprendre' | 'retour';
export const evolText = (mode: EvolMode, id: string) =>
  mode === 'retour' ? `Retour à une version : ${id}` : mode === 'reprendre' ? `Évolution à reprendre : ${id}` : `Évolution à coder : ${id}`;

/** Lance la routine « Évolutions » pour une demande ; si elle n'est pas branchée, renvoie le texte à coller. */
export async function launchEvolution(db: SupabaseClient, userId: string | null, id: string, mode: EvolMode) {
  const text = evolText(mode, id);
  const fire = await fireRoutine(text, 'evol');
  await db.from('runs').insert({
    kind: 'evolution', mode, targets: [id], requested_by: userId,
    status: fire.ok ? 'envoye' : fire.reason === 'non_configure' ? 'non_configure' : 'erreur',
    session_url: fire.ok ? fire.sessionUrl : null, error: fire.ok ? null : fire.message,
  });
  return fire.ok ? { ok: true as const, sessionUrl: fire.sessionUrl } : { ok: false as const, error: fire.message, reason: fire.reason, text };
}

/** Un membre peut-il mettre en ligne ? (liste vide dans les réglages = tout le monde) */
export async function canApprove(db: SupabaseClient, userId: string) {
  const { data } = await db.from('settings').select('evol_approvers').eq('id', 1).maybeSingle();
  const list = (data?.evol_approvers ?? []) as string[];
  return !list.length || list.includes(userId);
}

/**
 * Met à jour les demandes « à valider » d'après GitHub : version de test Vercel, pull request fusionnée
 * (→ en ligne, avec son numéro de version) ou fermée sans fusion (→ refusée).
 */
export async function syncEvolutions(db: SupabaseClient) {
  if (!githubOn()) return { github: false as const };
  const { data } = await db.from('evolutions').select('id,status,pr_number,head_sha,preview_url').eq('status', 'a_valider').not('pr_number', 'is', null);
  let vs: Awaited<ReturnType<typeof versions>> | null = null;
  const changed: string[] = [];
  for (const e of data ?? []) {
    try {
      const pr = await getPr(e.pr_number!);
      if (pr.merged_at) {
        vs ??= await versions();
        const v = vs.find((x) => x.pr === pr.number);
        await db.from('evolutions').update({ status: 'en_ligne', merged_at: pr.merged_at, version: v?.n ?? null }).eq('id', e.id);
        changed.push(e.id);
      } else if (pr.state === 'closed') {
        await db.from('evolutions').update({ status: 'refusee', error: 'Pull request fermée sur GitHub sans mise en ligne.' }).eq('id', e.id);
        changed.push(e.id);
      } else if (pr.head.sha !== e.head_sha || !e.preview_url) {
        const url = await previewUrl(pr.head.sha).catch(() => null);
        await db.from('evolutions').update({ head_sha: pr.head.sha, preview_url: url ?? (pr.head.sha === e.head_sha ? e.preview_url : null) }).eq('id', e.id);
        if (url !== e.preview_url) changed.push(e.id);
      }
    } catch { /* une demande illisible ne bloque pas les autres */ }
  }
  return { github: true as const, changed };
}
