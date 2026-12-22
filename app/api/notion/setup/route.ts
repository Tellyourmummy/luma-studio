import { NextResponse } from 'next/server';
import { notionConfigured, readSchema } from '@/lib/server/notion';
import { readNotionConfig } from '@/lib/server/notion-sync';
import { fail, session, unauthorized } from '../_auth';

// Réglages → Notion : état de la clé, colonnes reconnues dans la base de l'équipe.
export async function GET() {
  const s = await session();
  if (!s) return unauthorized();
  try {
    const cfg = await readNotionConfig(s.db);
    if (!notionConfigured()) return NextResponse.json({ configured: false });
    const { name, cols, missingOptions, severalSources } = await readSchema(cfg.database_url);
    return NextResponse.json({ configured: true, name, columns: Object.fromEntries(Object.entries(cols).map(([k, c]) => [k, c?.name])), missingOptions, severalSources });
  } catch (e) { return fail(e); }
}
