import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { launchLab } from '@/lib/server/labo';

// Lance un run du labo : la routine invente de nouveaux modèles à la charte, à valider dans la page Labo.
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const r = await launchLab(supabase, { userId: auth.user.id, notes: body?.notes, count: body?.count, source: 'app' });
  if (r.ok) return NextResponse.json(r);
  if (r.text) return NextResponse.json(r, { status: 200 });
  return NextResponse.json({ error: r.error }, { status: r.status });
}
