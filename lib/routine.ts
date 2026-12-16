import 'server-only';

/** Texte envoyé à la routine « Production » pour chaque type de demande. */
export function routineText(kind: 'strategie' | 'batch' | 'labo', mode: string, targets: string[]) {
  if (kind === 'labo') return `Labo à préparer : ${targets.join(', ')}`;
  if (kind === 'batch') return `Batch à traiter : ${targets.join(', ')}`;
  if (mode === 'mettre_a_jour') return `Stratégie à mettre à jour : ${targets.join(', ')}`;
  if (mode === 'refaire') return `Stratégie à refaire entièrement : ${targets.join(', ')}`;
  return `Stratégie à préparer : ${targets.join(', ')}`;
}

export type FireResult =
  | { ok: true; sessionUrl: string | null }
  | { ok: false; reason: 'non_configure' | 'erreur'; message: string };

/**
 * Déclenche une routine Claude Code : « Production » (créations, stratégie, labo) ou « Évolutions » (code du studio).
 * Pas de nouvel essai automatique : chaque appel réussi crée une nouvelle session (pas d'idempotence).
 */
export async function fireRoutine(text: string, which: 'prod' | 'evol' = 'prod'): Promise<FireResult> {
  const url = which === 'evol' ? process.env.ROUTINE_EVOL_URL : process.env.ROUTINE_PROD_URL;
  const token = which === 'evol' ? process.env.ROUTINE_EVOL_TOKEN : process.env.ROUTINE_PROD_TOKEN;
  if (!url || !token) return { ok: false, reason: 'non_configure', message: which === 'evol' ? 'La routine Évolutions n’est pas encore branchée.' : 'La routine Production n’est pas encore branchée.' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'anthropic-version': '2026-10-21',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
      cache: 'no-store',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.error?.message || `HTTP ${res.status}`;
      const hint =
        res.status === 401 ? 'Jeton de la routine invalide (il a peut-être été régénéré).'
        : res.status === 429 ? 'Trop de lancements cette heure-ci, réessaie plus tard.'
        : res.status === 400 && /paused/i.test(msg) ? 'La routine est en pause.'
        : msg;
      return { ok: false, reason: 'erreur', message: hint };
    }
    return { ok: true, sessionUrl: body?.claude_code_session_url ?? null };
  } catch (e) {
    return { ok: false, reason: 'erreur', message: e instanceof Error ? e.message : 'Appel impossible' };
  }
}
