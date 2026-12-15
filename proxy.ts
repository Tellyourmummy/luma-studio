import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function setupPage(problem: string) {
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Luma Studio — configuration</title>
<body style="font:16px/1.5 system-ui;background:#FBF4EA;color:#301501;padding:40px;max-width:680px;margin:auto">
<h1 style="font-weight:400">Luma Studio n’est pas encore configuré</h1><p>${problem}</p>
<p>Dans Vercel : <b>Settings → Environment Variables</b>, vérifie <code>NEXT_PUBLIC_SUPABASE_URL</code> (de la forme <code>https://xxxx.supabase.co</code>) et <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, cochés pour <b>Production</b>. Puis <b>Deployments → ⋯ → Redeploy</b> : ces deux variables ne sont prises en compte qu’au moment du build.</p></body></html>`;
  return new NextResponse(html, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

// Rafraîchit la session Supabase et renvoie vers /login toute personne non connectée.
export async function proxy(request: NextRequest) {
  if (!URL_ || !KEY) return setupPage('Les variables Supabase sont absentes de ce déploiement.');
  if (!/^https:\/\/[^/]+$/.test(URL_.replace(/\/$/, ''))) return setupPage(`L’adresse Supabase n’a pas le bon format : « ${URL_.slice(0, 60).replace(/[<>&"]/g, '')} ».`);

  let response = NextResponse.next({ request });
  let user = null;
  try {
    const supabase = createServerClient(URL_, KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch (e) {
    console.error('[proxy] Supabase injoignable', e);
    return setupPage('Supabase ne répond pas avec ces paramètres (adresse ou clé incorrecte).');
  }

  const path = request.nextUrl.pathname;
  const open = path.startsWith('/login') || path.startsWith('/auth') || path.startsWith('/api/cron');
  if (!user && !open) {
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'non_connecte' }, { status: 401 });
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|webp)$).*)'],
};
