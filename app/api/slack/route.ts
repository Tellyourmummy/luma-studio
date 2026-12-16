import { NextResponse } from 'next/server';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';

// Réglages des alertes Slack. L'adresse du webhook est un secret : elle reste côté serveur
// (table slack_config, illisible depuis le navigateur) et n'est jamais renvoyée en entier.

async function me() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return data.user;
}
const isHook = (u: unknown): u is string => typeof u === 'string' && /^https:\/\/hooks\.slack\.com\/[A-Za-z0-9/_-]+$/.test(u) && u.length < 300;

type Row = { webhook_url: string | null; app_url: string | null; on_strategy: boolean; on_design: boolean; on_publication?: boolean; on_evolution?: boolean };
function view(r: Row | null) {
  return {
    configured: !!r?.webhook_url,
    hint: r?.webhook_url ? `…${r.webhook_url.slice(-6)}` : null,
    app_url: r?.app_url ?? null,
    on_strategy: r?.on_strategy ?? true,
    on_design: r?.on_design ?? true,
    // présent seulement après la migration 0004
    ...(r && 'on_publication' in r ? { on_publication: r.on_publication } : {}),
    ...(r && 'on_evolution' in r ? { on_evolution: r.on_evolution } : {}),
  };
}
async function read() {
  const { data, error } = await supabaseAdmin().from('slack_config').select('*').eq('id', 1).maybeSingle();
  if (error) throw new Error(/slack_config/.test(error.message) ? 'migration' : error.message);
  return data as Row | null;
}
function fail(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (m === 'migration') return NextResponse.json({ error: 'migration', message: 'Lance d’abord la migration 0003_alertes_slack.sql dans Supabase.' }, { status: 409 });
  return NextResponse.json({ error: m }, { status: 500 });
}

export async function GET() {
  if (!(await me())) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  try { return NextResponse.json(view(await read())); } catch (e) { return fail(e); }
}

// { webhook_url?: string | null, on_strategy?, on_design?, app_url? } — webhook_url null = retirer.
export async function POST(request: Request) {
  if (!(await me())) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const patch: Record<string, unknown> = { id: 1, updated_at: new Date().toISOString() };
  if (body?.webhook_url === null) patch.webhook_url = null;
  else if (body?.webhook_url !== undefined) {
    const u = String(body.webhook_url).trim();
    if (!isHook(u)) return NextResponse.json({ error: 'L’adresse doit commencer par https://hooks.slack.com/' }, { status: 400 });
    patch.webhook_url = u;
  }
  if (typeof body?.on_strategy === 'boolean') patch.on_strategy = body.on_strategy;
  if (typeof body?.on_design === 'boolean') patch.on_design = body.on_design;
  if (typeof body?.on_publication === 'boolean') patch.on_publication = body.on_publication;
  if (typeof body?.on_evolution === 'boolean') patch.on_evolution = body.on_evolution;
  if (typeof body?.app_url === 'string' && /^https:\/\/[^/\s]+$/.test(body.app_url)) patch.app_url = body.app_url;
  try {
    await read();
    const { error } = await supabaseAdmin().from('slack_config').upsert(patch);
    if (error) throw new Error(error.message);
    return NextResponse.json(view(await read()));
  } catch (e) { return fail(e); }
}

// Envoie un message de test sur le channel configuré.
export async function PUT() {
  const user = await me();
  if (!user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
  try {
    const r = await read();
    if (!r?.webhook_url) return NextResponse.json({ error: 'Aucun webhook enregistré.' }, { status: 400 });
    const res = await fetch(r.webhook_url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `:wave: Test de Luma Studio (envoyé par ${user.email}). Les alertes arriveront ici.` }),
    });
    if (!res.ok) return NextResponse.json({ error: `Slack a refusé le message (${res.status} ${(await res.text()).slice(0, 80)}). Vérifie l’adresse du webhook.` }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
