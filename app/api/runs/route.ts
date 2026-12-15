import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { fireRoutine, routineText } from '@/lib/routine';

const MODES = ['preparer', 'mettre_a_jour', 'refaire', 'batch'] as const;

// Lance la routine « Production » pour des mois (stratégie) ou un batch (créations).
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const kind = body?.kind === 'batch' ? 'batch' : body?.kind === 'strategie' ? 'strategie' : null;
  const mode = MODES.includes(body?.mode) ? body.mode : kind === 'batch' ? 'batch' : 'preparer';
  const targets: string[] = Array.isArray(body?.targets) ? body.targets.filter((t: unknown) => typeof t === 'string' && /^[a-z0-9-]{3,40}$/i.test(t)).slice(0, 12) : [];
  if (!kind || !targets.length) return NextResponse.json({ error: 'Demande invalide.' }, { status: 400 });

  // 1. Statuts « en cours » (on garde les anciens pour revenir en arrière si le lancement échoue).
  const table = kind === 'batch' ? 'batches' : 'plans';
  const { data: before, error: readErr } = await supabase.from(table).select('id,status').in('id', targets);
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
  if ((before ?? []).length !== targets.length) return NextResponse.json({ error: 'Élément introuvable.' }, { status: 404 });
  const now = new Date().toISOString();
  const { error: upErr } = await supabase.from(table)
    .update(kind === 'batch' ? { status: 'demande', requested_at: now } : { status: 'en_preparation', requested_at: now, error: null })
    .in('id', targets);
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

  // 2. Lancement.
  const text = routineText(kind, mode, targets);
  const fire = await fireRoutine(text);
  await supabase.from('runs').insert({
    kind, mode, targets, requested_by: auth.user.id,
    status: fire.ok ? 'envoye' : fire.reason === 'non_configure' ? 'non_configure' : 'erreur',
    session_url: fire.ok ? fire.sessionUrl : null, error: fire.ok ? null : fire.message,
  });
  if (fire.ok) return NextResponse.json({ ok: true, sessionUrl: fire.sessionUrl });

  // 3. Échec : on remet les statuts d'avant et on renvoie la demande à copier.
  for (const row of before ?? []) await supabase.from(table).update({ status: row.status }).eq('id', row.id);
  return NextResponse.json({ ok: false, reason: fire.reason, message: fire.message, text }, { status: 200 });
}
