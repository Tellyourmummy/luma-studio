import { NextResponse } from 'next/server';
import { bufferConfigured, channels, organizations } from '@/lib/server/buffer';
import { readCfg } from '@/lib/server/publish';
import { fail, session, unauthorized } from '../_auth';

// Réglages → Buffer : état de la clé, organisations et comptes sociaux disponibles (2 requêtes Buffer).
export async function GET(request: Request) {
  const s = await session();
  if (!s) return unauthorized();
  if (!bufferConfigured()) return NextResponse.json({ configured: false });
  try {
    const cfg = await readCfg(s.db);
    const account = await organizations();
    const wanted = new URL(request.url).searchParams.get('org');
    const org = account.organizations.find((o) => o.id === wanted) ?? account.organizations.find((o) => o.id === cfg.organization_id) ?? (account.organizations.length === 1 ? account.organizations[0] : null);
    const list = org ? await channels(org.id) : [];
    return NextResponse.json({ configured: true, email: account.email, organizations: account.organizations, organization_id: org?.id ?? null, channels: list });
  } catch (e) { return fail(e); }
}
