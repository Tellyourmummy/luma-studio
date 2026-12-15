import { NextResponse } from 'next/server';
import { unscheduleItem } from '@/lib/server/publish';
import { fail, session, unauthorized } from '../_auth';

// Retire un contenu de Buffer (supprime ses posts programmés).
export async function POST(request: Request) {
  const s = await session();
  if (!s) return unauthorized();
  const body = await request.json().catch(() => null);
  const { data: item } = await s.db.from('items').select('id,buffer_post_ids').eq('id', String(body?.item_id ?? '')).maybeSingle();
  if (!item) return NextResponse.json({ error: 'Contenu introuvable.' }, { status: 404 });
  try {
    await unscheduleItem(s.db, item);
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
