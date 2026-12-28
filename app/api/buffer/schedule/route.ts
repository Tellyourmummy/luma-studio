import { NextResponse } from 'next/server';
import { scheduleItem } from '@/lib/server/publish';
import { fail, session, unauthorized } from '../_auth';

export const maxDuration = 300;

// Planifie un contenu sur Buffer. Corps : { item_id, paths: ["buffer/<item>/1.jpg", …] } (images composées par le navigateur)
// et, pour changer la date en même temps, { date: "2027-01-06", time: "12:00" } (heure de Madrid).
export async function POST(request: Request) {
  const s = await session();
  if (!s) return unauthorized();
  const body = await request.json().catch(() => null);
  const id = String(body?.item_id ?? '');
  if (!/^[a-z0-9-]{3,60}$/i.test(id)) return NextResponse.json({ error: 'Contenu invalide.' }, { status: 400 });
  let when: { date: string; time: string } | undefined;
  if (body?.date !== undefined || body?.time !== undefined) {
    const date = String(body.date ?? ''), time = String(body.time ?? '');
    const d = new Date(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(+d) || d.toISOString().slice(0, 10) !== date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NextResponse.json({ error: 'Date ou heure invalide.' }, { status: 400 });
    when = { date, time };
  }
  try {
    return NextResponse.json({ ok: true, ...(await scheduleItem(s.db, id, Array.isArray(body?.paths) ? body.paths.map(String).slice(0, 12) : [], when)) });
  } catch (e) { return fail(e); }
}
