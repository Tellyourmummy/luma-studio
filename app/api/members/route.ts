import { NextResponse } from 'next/server';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';

async function me() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return data.user;
}
const okPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 10 && p.length <= 72;

// Créer un compte (e-mail + mot de passe provisoire). Tous les membres peuvent le faire.
export async function POST(request: Request) {
  if (!(await me())) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const name = String(body?.name ?? '').trim().slice(0, 80);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'Adresse invalide.' }, { status: 400 });
  if (!okPassword(body?.password)) return NextResponse.json({ error: 'Le mot de passe doit faire au moins 10 caractères.' }, { status: 400 });
  const { error } = await supabaseAdmin().auth.admin.createUser({
    email, password: body.password, email_confirm: true, user_metadata: name ? { full_name: name } : undefined,
  });
  if (error) return NextResponse.json({ error: /already|exists|registered/i.test(error.message) ? 'Cette adresse a déjà un compte.' : error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

// Donner un nouveau mot de passe provisoire à un membre (mot de passe oublié).
export async function PATCH(request: Request) {
  if (!(await me())) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const id = String(body?.id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Membre inconnu.' }, { status: 400 });
  if (!okPassword(body?.password)) return NextResponse.json({ error: 'Le mot de passe doit faire au moins 10 caractères.' }, { status: 400 });
  const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: body.password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

// Retirer l'accès d'un membre (on ne peut pas se retirer soi-même).
export async function DELETE(request: Request) {
  const user = await me();
  if (!user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Membre inconnu.' }, { status: 400 });
  if (id === user.id) return NextResponse.json({ error: 'Tu ne peux pas retirer ton propre accès.' }, { status: 400 });
  const { error } = await supabaseAdmin().auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
