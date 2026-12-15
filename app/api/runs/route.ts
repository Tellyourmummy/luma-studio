import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { launchRoutine, MODES } from '@/lib/server/launch';

// Lance la routine « Production » pour des mois (stratégie) ou un batch (créations).
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const kind = body?.kind === 'batch' ? 'batch' : body?.kind === 'strategie' ? 'strategie' : null;
  if (!kind) return NextResponse.json({ error: 'Demande invalide.' }, { status: 400 });
  const mode = MODES.includes(body?.mode) ? body.mode : kind === 'batch' ? 'batch' : 'preparer';
  const r = await launchRoutine(supabase, auth.user.id, kind, mode, Array.isArray(body?.targets) ? body.targets : []);
  if (r.ok) return NextResponse.json({ ok: true, sessionUrl: r.sessionUrl });
  if (r.text) return NextResponse.json({ ok: false, reason: r.reason, message: r.message, text: r.text }, { status: 200 });
  return NextResponse.json({ error: r.error }, { status: r.status });
}
