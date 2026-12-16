import { NextResponse } from 'next/server';
import { canApprove, launchEvolution } from '@/lib/server/evolutions';
import { closePr, githubOn, mergePr, versions } from '@/lib/server/github';
import { msg, who } from '../_shared';

type Body = { action?: string; text?: string };

// Actions sur une recommandation : répondre à Claude, demander des retouches, mettre en ligne, refuser, relancer.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await who();
  if (!me) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const { id } = await params;
  if (!/^e\d{3,6}$/.test(id)) return NextResponse.json({ error: 'Demande inconnue.' }, { status: 404 });
  const { data: e } = await me.supabase.from('evolutions').select('*').eq('id', id).maybeSingle();
  if (!e) return NextResponse.json({ error: 'Demande introuvable.' }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as Body;
  const text = String(body.text ?? '').trim();
  const db = me.supabase;
  const now = new Date().toISOString();

  switch (body.action) {
    case 'repondre':
    case 'retouches': {
      if (text.length < 3) return NextResponse.json({ error: 'Écris ta réponse.' }, { status: 400 });
      if (body.action === 'repondre' && e.status !== 'a_preciser') return NextResponse.json({ error: 'Claude n’attend pas de réponse.' }, { status: 409 });
      if (body.action === 'retouches' && !['a_valider', 'erreur'].includes(e.status)) return NextResponse.json({ error: 'Rien à retoucher pour l’instant.' }, { status: 409 });
      await db.from('evolutions').update({ status: 'nouvelle', error: null, messages: [...(e.messages ?? []), msg('equipe', me.name, text)] }).eq('id', id);
      const r = await launchEvolution(db, me.user.id, id, e.kind === 'retour' ? 'retour' : 'reprendre');
      if (!r.ok) await db.from('evolutions').update({ error: `Lancement impossible : ${r.error}` }).eq('id', id);
      return NextResponse.json(r);
    }
    case 'relancer': {
      if (!['nouvelle', 'erreur'].includes(e.status)) return NextResponse.json({ error: 'Cette demande est déjà en cours.' }, { status: 409 });
      await db.from('evolutions').update({ status: 'nouvelle', error: null }).eq('id', id);
      const r = await launchEvolution(db, me.user.id, id, e.kind === 'retour' ? 'retour' : e.branch ? 'reprendre' : 'coder');
      if (!r.ok) await db.from('evolutions').update({ error: `Lancement impossible : ${r.error}` }).eq('id', id);
      return NextResponse.json(r);
    }
    case 'refuser': {
      if (['en_ligne', 'refusee'].includes(e.status)) return NextResponse.json({ error: 'Déjà tranchée.' }, { status: 409 });
      if (githubOn() && e.pr_number) await closePr(e.pr_number, `Refusée dans Luma Studio par ${me.name}.${text ? `\n\n${text}` : ''}`).catch(() => null);
      await db.from('evolutions').update({ status: 'refusee', decided_by: me.user.id, messages: text ? [...(e.messages ?? []), msg('equipe', me.name, text)] : e.messages }).eq('id', id);
      return NextResponse.json({ ok: true });
    }
    case 'mettre_en_ligne': {
      if (e.status !== 'a_valider') return NextResponse.json({ error: 'Cette demande n’est pas prête à être mise en ligne.' }, { status: 409 });
      if (!(await canApprove(db, me.user.id))) return NextResponse.json({ error: 'Tu n’es pas dans la liste des personnes qui peuvent mettre en ligne (Réglages → Recommandations).' }, { status: 403 });
      if (!githubOn()) return NextResponse.json({ manual: true, pr_url: e.pr_url });
      if (!e.pr_number) return NextResponse.json({ error: 'Pas de pull request associée.' }, { status: 409 });
      try {
        await mergePr(e.pr_number, `${e.title ?? 'Évolution ' + id} (${id})`);
      } catch (err) {
        return NextResponse.json({ error: (err as Error).message }, { status: 409 });
      }
      const v = (await versions().catch(() => [])).find((x) => x.pr === e.pr_number);
      await db.from('evolutions').update({ status: 'en_ligne', merged_at: now, decided_by: me.user.id, version: v?.n ?? null }).eq('id', id);
      return NextResponse.json({ ok: true, version: v?.n ?? null });
    }
    case 'marquer_en_ligne': {
      // Sans accès GitHub : la pull request a été fusionnée à la main sur GitHub.
      if (e.status !== 'a_valider') return NextResponse.json({ error: 'Cette demande n’est pas à valider.' }, { status: 409 });
      if (!(await canApprove(db, me.user.id))) return NextResponse.json({ error: 'Tu n’es pas dans la liste des personnes qui peuvent mettre en ligne.' }, { status: 403 });
      await db.from('evolutions').update({ status: 'en_ligne', merged_at: now, decided_by: me.user.id }).eq('id', id);
      return NextResponse.json({ ok: true });
    }
  }
  return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
}
