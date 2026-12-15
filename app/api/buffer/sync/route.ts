import { NextResponse } from 'next/server';
import { bufferConfigured } from '@/lib/server/buffer';
import { syncBuffer } from '@/lib/server/buffer-sync';
import { fail, session, unauthorized } from '../_auth';

export const maxDuration = 120;

// Actualise les statistiques et l'état des posts (au plus toutes les 10 minutes).
export async function POST() {
  const s = await session();
  if (!s) return unauthorized();
  if (!bufferConfigured()) return NextResponse.json({ skipped: 'cle' });
  try { return NextResponse.json(await syncBuffer(s.db)); } catch (e) { return fail(e); }
}
