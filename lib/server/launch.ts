import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fireRoutine, routineText } from '@/lib/routine';

export const MODES = ['preparer', 'mettre_a_jour', 'refaire', 'batch'] as const;
export type LaunchKind = 'strategie' | 'batch';
export type LaunchResult =
  | { ok: true; sessionUrl: string | null }
  | { ok: false; status: number; error: string; reason?: string; message?: string; text?: string };

/** Lance la routine « Production » pour des mois (stratégie) ou un batch (créations), au nom de l'utilisateur connecté. */
export async function launchRoutine(supabase: SupabaseClient, userId: string, kind: LaunchKind, mode: string, rawTargets: unknown[]): Promise<LaunchResult> {
  const targets = rawTargets.filter((t): t is string => typeof t === 'string' && /^[a-z0-9-]{3,40}$/i.test(t)).slice(0, 12);
  if (!targets.length || !(MODES as readonly string[]).includes(mode)) return { ok: false, status: 400, error: 'Demande invalide.' };

  // 1. Statuts « en cours » (on garde les anciens pour revenir en arrière si le lancement échoue).
  const table = kind === 'batch' ? 'batches' : 'plans';
  const { data: before, error: readErr } = await supabase.from(table).select('id,status').in('id', targets);
  if (readErr) return { ok: false, status: 500, error: readErr.message };
  if ((before ?? []).length !== targets.length) return { ok: false, status: 404, error: 'Élément introuvable.' };
  const now = new Date().toISOString();
  const { error: upErr } = await supabase.from(table)
    .update(kind === 'batch' ? { status: 'demande', requested_at: now } : { status: 'en_preparation', requested_at: now, error: null })
    .in('id', targets);
  if (upErr) return { ok: false, status: 500, error: upErr.message };

  // 2. Lancement.
  const text = routineText(kind, mode, targets);
  const fire = await fireRoutine(text);
  await supabase.from('runs').insert({
    kind, mode, targets, requested_by: userId,
    status: fire.ok ? 'envoye' : fire.reason === 'non_configure' ? 'non_configure' : 'erreur',
    session_url: fire.ok ? fire.sessionUrl : null, error: fire.ok ? null : fire.message,
  });
  if (fire.ok) return { ok: true, sessionUrl: fire.sessionUrl };

  // 3. Échec : on remet les statuts d'avant et on renvoie la demande à copier.
  for (const row of before ?? []) await supabase.from(table).update({ status: row.status }).eq('id', row.id);
  return { ok: false, status: 200, error: fire.message, reason: fire.reason, message: fire.message, text };
}
