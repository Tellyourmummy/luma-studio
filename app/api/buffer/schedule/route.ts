import { NextResponse } from 'next/server';
import { scheduleItem } from '@/lib/server/publish';
import { fail, session, unauthorized } from '../_auth';

export const maxDuration = 300;

// Planifie un contenu sur Buffer. Corps : { item_id, paths: ["buffer/<item>/1.jpg", …] } (images composées par le navigateur).
export async function POST(request: Request) {
  const s = await session();
  if (!s) return unauthorized();
  const body = await request.json().catch(() => null);
  const id = String(body?.item_id ?? '');
  if (!/^[a-z0-9-]{3,60}$/i.test(id)) return NextResponse.json({ error: 'Contenu invalide.' }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, ...(await scheduleItem(s.db, id, Array.isArray(body?.paths) ? body.paths.map(String).slice(0, 12) : [])) });
  } catch (e) { return fail(e); }
}
