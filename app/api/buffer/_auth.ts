import 'server-only';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { BufferError } from '@/lib/server/buffer';

export async function session() {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  return data.user ? { db, user: data.user } : null;
}
export function fail(e: unknown) {
  if (e instanceof BufferError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status >= 400 && e.status < 600 ? e.status : 500 });
  return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
}
export const unauthorized = () => NextResponse.json({ error: 'non_connecte' }, { status: 401 });
