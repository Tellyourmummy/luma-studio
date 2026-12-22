import 'server-only';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { NotionError } from '@/lib/server/notion';

export async function session() {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  return data.user ? { db, user: data.user } : null;
}
export function fail(e: unknown) {
  const status = e instanceof NotionError ? e.status : 500;
  return NextResponse.json({ error: e instanceof Error ? e.message : String(e), code: e instanceof NotionError ? e.code : undefined }, { status });
}
export const unauthorized = () => NextResponse.json({ error: 'non_connecte' }, { status: 401 });
