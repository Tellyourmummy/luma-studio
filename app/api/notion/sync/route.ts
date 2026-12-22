import { NextResponse } from 'next/server';
import { syncNotion } from '@/lib/server/notion-sync';
import { NotionError } from '@/lib/server/notion';
import { fail, session, unauthorized } from '../_auth';

export const maxDuration = 120;

// Synchronise les contenus avec Notion. { dry: true } = aperçu sans rien écrire ; { auto: true } = lancement
// automatique pendant que le studio est ouvert (interrupteur dans Réglages, au plus toutes les 10 minutes).
export async function POST(request: Request) {
  const s = await session();
  if (!s) return unauthorized();
  const body = await request.json().catch(() => ({})) as { dry?: boolean; auto?: boolean };
  try {
    return NextResponse.json(await syncNotion(s.db, { dry: body.dry === true, auto: body.auto === true }));
  } catch (e) {
    if (body.auto && e instanceof NotionError && e.code === 'migration') return NextResponse.json({ skipped: 'migration' });
    return fail(e);
  }
}
