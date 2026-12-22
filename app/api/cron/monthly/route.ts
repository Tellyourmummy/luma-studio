import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { fireRoutine, routineText } from '@/lib/routine';
import { MOIS } from '@/lib/constants';
import { bufferConfigured } from '@/lib/server/buffer';
import { syncBuffer } from '@/lib/server/buffer-sync';
import { syncNotion } from '@/lib/server/notion-sync';
import { launchLab } from '@/lib/server/labo';
import { syncEvolutions } from '@/lib/server/evolutions';

// Appelée chaque matin par Vercel Cron (heure de Madrid) :
//  • le jour du labo (5 par défaut), lance un run du labo s'il n'y en a pas déjà eu un ce mois-ci ;
//  • le jour de la stratégie (15 par défaut), lance la stratégie du mois suivant si elle n'est pas déjà faite ou en cours.
export const maxDuration = 120;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'interdit' }, { status: 401 });
  }
  const db = supabaseAdmin();

  // Chaque matin : statistiques et état des posts Buffer (une erreur ici ne bloque pas la suite).
  let buffer: unknown = 'non_configure';
  if (bufferConfigured()) {
    try { buffer = await syncBuffer(db, { force: true }); } catch (e) { buffer = { error: e instanceof Error ? e.message : String(e) }; }
  }

  // Notion : après Buffer, pour envoyer les états « programmé » et « publié » à jour (30 s au plus, la suite dépend du même délai).
  await syncNotion(db, { auto: true, budget: 30_000 }).catch(() => null);

  // Recommandations : versions de test et mises en ligne d'après GitHub.
  await syncEvolutions(db).catch(() => null);
  const { data: settings } = await db.from('settings').select('*').eq('id', 1).single();
  const parts = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Madrid', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const day = get('day'), month = get('month') - 1, year = get('year');
  const params = new URL(request.url).searchParams;
  const force = params.get('force') === '1';

  // Labo : un run automatique par mois, le jour choisi.
  let labo: unknown = 'non';
  if (settings?.lab_auto && (day === (settings.lab_day ?? 5) || params.get('labo') === '1')) {
    const since = new Date(Date.UTC(year, month, 1)).toISOString();
    const { data: done } = await db.from('lab_runs').select('id').eq('source', 'cron').gte('created_at', since).limit(1);
    if (done?.length && params.get('labo') !== '1') labo = `déjà fait (${done[0].id})`;
    else {
      const r = await launchLab(db, { source: 'cron', count: settings.lab_count ?? 6, notes: 'Run automatique du mois : s’appuyer sur le rapport créatif (modèles les plus vus, les plus performants, retours de l’équipe).' });
      labo = r.ok ? { id: r.id, fired: true } : { id: r.id ?? null, fired: false, error: r.error };
    }
  }

  if (!settings?.auto_strategy) return NextResponse.json({ buffer, labo, skipped: 'désactivé' });
  if (day !== settings.auto_strategy_day && !force) return NextResponse.json({ buffer, labo, skipped: `jour ${day}` });

  const next = new Date(year, month + 1, 1);
  const id = `p${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}`;
  if (settings.start_month && id < settings.start_month) return NextResponse.json({ buffer, labo, skipped: `${id} avant le début du calendrier (${settings.start_month})` });
  const { data: plan } = await db.from('plans').select('id,status').eq('id', id).maybeSingle();
  if (plan && !['brouillon', 'erreur'].includes(plan.status)) return NextResponse.json({ buffer, labo, skipped: `${id} déjà ${plan.status}` });

  const now = new Date().toISOString();
  if (!plan) {
    await db.from('plans').insert({
      id, year: next.getFullYear(), month_index: next.getMonth(), month: `${MOIS[next.getMonth()]} ${next.getFullYear()}`,
      name: `Stratégie ${MOIS[next.getMonth()]} ${next.getFullYear()}`, status: 'en_preparation', requested_at: now,
      brief: { topics: [], recos: '', avoid: '', rhythm: settings.default_rhythm, networks: settings.networks?.length ? settings.networks : ['instagram', 'tiktok', 'pinterest'] },
    });
  } else {
    await db.from('plans').update({ status: 'en_preparation', requested_at: now, error: null }).eq('id', id);
  }
  const text = routineText('strategie', 'preparer', [id]);
  const fire = await fireRoutine(text);
  await db.from('runs').insert({ kind: 'strategie', mode: 'preparer', targets: [id], source: 'cron', status: fire.ok ? 'envoye' : fire.reason === 'non_configure' ? 'non_configure' : 'erreur', session_url: fire.ok ? fire.sessionUrl : null, error: fire.ok ? null : fire.message });
  if (!fire.ok) await db.from('plans').update({ status: plan?.status ?? 'brouillon', error: `Lancement automatique du ${day} impossible : ${fire.message}` }).eq('id', id);
  return NextResponse.json({ buffer, labo, id, fired: fire.ok });
}
