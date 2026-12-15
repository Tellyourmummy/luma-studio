import { NextResponse } from 'next/server';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';

// Invite une personne par e-mail (seul un membre connecté peut inviter).
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'Adresse invalide.' }, { status: 400 });
  const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  const { error } = await supabaseAdmin().auth.admin.inviteUserByEmail(email, { redirectTo: `${site}/auth/confirm` });
  if (error) return NextResponse.json({ error: /already/i.test(error.message) ? 'Cette personne a déjà un compte.' : error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
