import { NextResponse } from 'next/server';
import { fileAt, githubOn } from '@/lib/server/github';
import { who } from '../../_shared';

// Contenu du fichier SQL d'une évolution (lu sur sa branche), pour le copier dans Supabase avant de tester.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await who();
  if (!me) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const { id } = await params;
  const { data: e } = await me.supabase.from('evolutions').select('migration,branch').eq('id', id).maybeSingle();
  if (!e?.migration) return NextResponse.json({ error: 'Pas de migration pour cette demande.' }, { status: 404 });
  if (!/^supabase\/migrations\/[\w.-]+\.sql$/.test(e.migration)) return NextResponse.json({ error: 'Chemin de migration inattendu.' }, { status: 400 });
  if (!githubOn() || !e.branch) return NextResponse.json({ path: e.migration, sql: null });
  try { return NextResponse.json({ path: e.migration, sql: await fileAt(e.migration, e.branch) }); }
  catch (err) { return NextResponse.json({ error: (err as Error).message }, { status: 502 }); }
}
