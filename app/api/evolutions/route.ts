import { NextResponse } from 'next/server';
import { launchEvolution } from '@/lib/server/evolutions';
import { msg, who } from './_shared';

const KINDS = ['fonctionnalite', 'skill', 'correction', 'autre'];

// Nouvelle recommandation : enregistrée puis confiée à la routine « Évolutions ».
export async function POST(request: Request) {
  const me = await who();
  if (!me) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const text = String(body?.request ?? '').trim();
  if (text.length < 15) return NextResponse.json({ error: 'Décris un peu plus ce dont tu as besoin (au moins une phrase).' }, { status: 400 });
  const kind = KINDS.includes(body?.kind) ? body.kind : 'fonctionnalite';
  const title = String(body?.title ?? '').trim().slice(0, 120) || null;
  const { data, error } = await me.supabase.from('evolutions')
    .insert({ request: text.slice(0, 8000), kind, title, requested_by: me.user.id, messages: [msg('equipe', me.name, text)] })
    .select('id').single();
  if (error) return NextResponse.json({ error: /relation .*evolutions/.test(error.message) ? 'Lance d’abord la migration 0009_evolutions.sql dans Supabase.' : error.message }, { status: 500 });
  const r = await launchEvolution(me.supabase, me.user.id, data.id, 'coder');
  if (!r.ok) await me.supabase.from('evolutions').update({ error: `Lancement impossible : ${r.error}` }).eq('id', data.id);
  return NextResponse.json({ id: data.id, ...r });
}
