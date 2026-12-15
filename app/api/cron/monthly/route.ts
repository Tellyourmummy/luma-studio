import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { fireRoutine, routineText } from '@/lib/routine';
import { MOIS } from '@/lib/constants';
import { bufferConfigured } from '@/lib/server/buffer';
import { syncBuffer } from '@/lib/server/buffer-sync';

// Appelée chaque matin par Vercel Cron. Le jour choisi (15 par défaut, heure de Madrid),
// lance la stratégie du mois suivant si elle n'est pas déjà faite ou en cours.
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

  const { data: settings } = await db.from('settings').select('*').eq('id', 1).single();
  if (!settings?.auto_strategy) return NextResponse.json({ buffer, skipped: 'désactivé' });

  const parts = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Madrid', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const day = get('day'), month = get('month') - 1, year = get('year');
  const force = new URL(request.url).searchParams.get('force') === '1';
  if (day !== settings.auto_strategy_day && !force) return NextResponse.json({ buffer, skipped: `jour ${day}` });

  const next = new Date(year, month + 1, 1);
  const id = `p${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}`;
  if (settings.start_month && id < settings.start_month) return NextResponse.json({ buffer, skipped: `${id} avant le début du calendrier (${settings.start_month})` });
  const { data: plan } = await db.from('plans').select('id,status').eq('id', id).maybeSingle();
  if (plan && !['brouillon', 'erreur'].includes(plan.status)) return NextResponse.json({ buffer, skipped: `${id} déjà ${plan.status}` });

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
  return NextResponse.json({ buffer, id, fired: fire.ok });
}
