import { NextResponse } from 'next/server';
import { launchEvolution, syncEvolutions } from '@/lib/server/evolutions';
import { githubOn, versions } from '@/lib/server/github';
import { msg, who } from '../evolutions/_shared';

// Versions du studio (pull requests fusionnées) + mise à jour des recommandations d'après GitHub.
export async function GET() {
  const me = await who();
  if (!me) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  if (!githubOn()) return NextResponse.json({ github: false, versions: [] });
  const sync = await syncEvolutions(me.supabase);
  try {
    const list = await versions();
    return NextResponse.json({ github: true, versions: list.reverse(), changed: 'changed' in sync ? sync.changed : [] });
  } catch (err) {
    return NextResponse.json({ github: true, versions: [], error: (err as Error).message });
  }
}

// Revenir à une version : Claude prépare une pull request qui annule les versions suivantes, à valider comme une évolution.
export async function POST(request: Request) {
  const me = await who();
  if (!me) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const n = Math.round(Number(body?.version));
  if (!githubOn()) return NextResponse.json({ error: 'GitHub n’est pas branché : utilise le retour en urgence de Vercel (voir la page).' }, { status: 503 });
  const list = await versions().catch(() => []);
  const target = list.find((v) => v.n === n);
  const last = list[list.length - 1];
  if (!target || !last || target.n >= last.n) return NextResponse.json({ error: 'Version invalide.' }, { status: 400 });
  const undone = list.filter((v) => v.n > n);
  const reason = String(body?.reason ?? '').trim();
  const request_ = `Revenir à la version v${n} (« ${target.title} », mise en ligne le ${new Date(target.merged_at).toLocaleDateString('fr-FR')}) : annuler ${undone.length > 1 ? 'les versions' : 'la version'} ${undone.map((v) => `v${v.n} (PR #${v.pr}, « ${v.title} »)`).join(', ')}.${reason ? `\nRaison : ${reason}` : ''}`;
  const { data, error } = await me.supabase.from('evolutions')
    .insert({ kind: 'retour', title: `Retour à la version v${n}`, request: request_, target_version: n, requested_by: me.user.id, messages: [msg('equipe', me.name, request_)] })
    .select('id').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const r = await launchEvolution(me.supabase, me.user.id, data.id, 'retour');
  if (!r.ok) await me.supabase.from('evolutions').update({ error: `Lancement impossible : ${r.error}` }).eq('id', data.id);
  return NextResponse.json({ id: data.id, ...r });
}
