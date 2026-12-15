import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fireRoutine, routineText } from '@/lib/routine';

export type LabLaunch =
  | { ok: true; id: string; sessionUrl: string | null }
  | { ok: false; status: number; error: string; id?: string; reason?: string; text?: string };

/** Prochain identifiant de run : run-001, run-002… */
async function nextRunId(db: SupabaseClient) {
  const { data } = await db.from('lab_runs').select('id').order('id', { ascending: false }).limit(1);
  const n = Number(String(data?.[0]?.id ?? 'run-000').slice(4)) || 0;
  return `run-${String(n + 1).padStart(3, '0')}`;
}

/**
 * Crée un run du labo et lance la routine « Production » en mode labo.
 * Un seul run à la fois : si un run est déjà demandé ou en cours, on refuse.
 */
export async function launchLab(db: SupabaseClient, opts: { userId?: string | null; notes?: string; count?: number; source?: 'app' | 'cron' }): Promise<LabLaunch> {
  const { data: busy } = await db.from('lab_runs').select('id,status').in('status', ['demande', 'en_cours']).limit(1);
  if (busy?.length) return { ok: false, status: 409, error: `Le ${busy[0].id} est déjà ${busy[0].status === 'demande' ? 'demandé' : 'en cours'}.` };
  const count = Math.min(12, Math.max(1, Math.round(Number(opts.count) || 6)));
  const notes = (opts.notes ?? '').toString().trim().slice(0, 2000) || null;
  const id = await nextRunId(db);
  const now = new Date().toISOString();
  const { error } = await db.from('lab_runs').insert({
    id, title: `Run ${Number(id.slice(4))}`, status: 'demande', notes, count, source: opts.source ?? 'app',
    requested_by: opts.userId ?? null, requested_at: now,
  });
  if (error) return { ok: false, status: 500, error: error.message };

  const text = routineText('labo', 'labo', [id]);
  const fire = await fireRoutine(text);
  await db.from('runs').insert({
    kind: 'labo', mode: 'labo', targets: [id], requested_by: opts.userId ?? null, source: opts.source ?? 'app',
    status: fire.ok ? 'envoye' : fire.reason === 'non_configure' ? 'non_configure' : 'erreur',
    session_url: fire.ok ? fire.sessionUrl : null, error: fire.ok ? null : fire.message,
  });
  if (fire.ok) return { ok: true, id, sessionUrl: fire.sessionUrl };
  // Le run reste « demandé » (la demande peut être collée à la main dans la routine) ; la cause est notée.
  await db.from('lab_runs').update({ error: `Lancement impossible : ${fire.message}` }).eq('id', id);
  return { ok: false, status: 200, id, error: fire.message, reason: fire.reason, text };
}
