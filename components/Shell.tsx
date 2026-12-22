'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, FlaskConical, GitPullRequest, History, Layers, LayoutDashboard, LogOut, Send, Settings, UserRound, Users } from 'lucide-react';
import { ToastProvider } from './ui';
import { AssistantProvider } from './Assistant';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import type { Batch, Evolution, Layout, Plan, Settings as StudioSettings } from '@/lib/types';
import { firstMonthId, inCalendar } from '@/lib/constants';

const dotColor: Record<string, string> = {
  converti: 'var(--car)', en_preparation: 'var(--info)', proposition: 'var(--ok)', erreur: 'var(--err)', brouillon: 'var(--warn)',
  termine: 'var(--ok)', demande: 'var(--info)', en_cours: 'var(--info)', partiel: 'var(--err)',
};

export default function Shell({ email, children }: { email: string; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { rows: settingsRows } = useLive<StudioSettings>('settings');
  const settings = settingsRows[0];
  const { rows: allPlans } = useLive<Plan>('plans', { order: 'id' });
  const { rows: allBatches } = useLive<Batch>('batches', { order: 'created_at', ascending: false });
  const { rows: layouts } = useLive<Layout>('layouts');
  const toValidate = layouts.filter((l) => l.status === 'proposee').length;
  const { rows: evols } = useLive<Evolution>('evolutions');
  const evolTodo = evols.filter((e) => e.status === 'a_valider' || e.status === 'a_preciser').length;
  const plans = allPlans.filter((p) => inCalendar(p.id, settings));
  const batches = allBatches.filter((b) => inCalendar(b.plan_id || b.month, settings));
  const now = new Date();
  const cur = firstMonthId(settings, now);
  const upcoming = plans.filter((p) => p.id >= cur).slice(0, 5);
  const here = (href: string, exact = false) => (exact ? path === href : path === href || path.startsWith(href + '/'));
  const initials = (email.split('@')[0] || '?').split(/[._-]/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();

  // Notion : synchronisation en arrière-plan (le serveur ignore l'appel si elle est désactivée ou récente).
  useEffect(() => {
    const sync = () => { if (document.visibilityState === 'visible') fetch('/api/notion/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"auto":true}' }).catch(() => {}); };
    sync();
    const t = setInterval(sync, 10 * 60_000 + 5_000);
    return () => clearInterval(t);
  }, []);

  async function logout() {
    await supabase().auth.signOut();
    router.replace('/login');
  }

  return (
    <ToastProvider>
      <AssistantProvider email={email}>
        <nav className="nav" aria-label="Navigation">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="15" height="15"><path d="M12 1c0 6 4.5 10 11 11-6.5 1-11 5-11 11 0-6-4.5-10-11-11C7.5 11 12 7 12 1z" fill="#FBB355" /></svg>
            </span>
            <span>Luma Studio<small>Réseaux sociaux</small></span>
          </div>

          <Link className="nl" href="/tableau-de-bord" aria-current={here('/tableau-de-bord') ? 'page' : undefined} style={{ marginBottom: 6 }}><LayoutDashboard />Tableau de bord</Link>

          <div className="sec">Planifier</div>
          <Link className="nl" href="/strategie" aria-current={here('/strategie', true) ? 'page' : undefined}><CalendarDays />Stratégie<span className="ct">{plans.length || ''}</span></Link>
          {upcoming.length > 0 && (
            <div className="subl">
              {upcoming.map((p) => (
                <Link key={p.id} className="nl" href={`/strategie/${p.id}`} aria-current={path === `/strategie/${p.id}` ? 'page' : undefined}>
                  <span className="dot" style={{ background: dotColor[p.status] }} />{p.month}
                </Link>
              ))}
            </div>
          )}

          <div className="sec">Produire</div>
          <Link className="nl" href="/batchs" aria-current={here('/batchs', true) ? 'page' : undefined}><Layers />Batchs<span className="ct">{batches.length || ''}</span></Link>
          {batches.length > 0 && (
            <div className="subl">
              {batches.slice(0, 5).map((b) => (
                <Link key={b.id} className="nl" href={`/batchs/${b.id}`} aria-current={path === `/batchs/${b.id}` ? 'page' : undefined}>
                  <span className="dot" style={{ background: dotColor[b.status] }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</span>
                </Link>
              ))}
            </div>
          )}

          <Link className="nl" href="/labo" aria-current={here('/labo') ? 'page' : undefined}><FlaskConical />Labo{toValidate > 0 && <span className="ct" title={`${toValidate} modèle(s) à valider`} style={{ background: 'var(--warnbg)', color: 'var(--warn)' }}>{toValidate}</span>}</Link>

          <div className="sec">Diffuser</div>
          <Link className="nl" href="/publication" aria-current={here('/publication') ? 'page' : undefined}><Send />Publication</Link>

          <div className="sec">Studio</div>
          <Link className="nl" href="/recommandations" aria-current={here('/recommandations') ? 'page' : undefined}><GitPullRequest />Recommandations{evolTodo > 0 && <span className="ct" title={`${evolTodo} demande(s) qui t’attendent`} style={{ background: 'var(--warnbg)', color: 'var(--warn)' }}>{evolTodo}</span>}</Link>
          <Link className="nl" href="/versions" aria-current={here('/versions') ? 'page' : undefined}><History />Versions</Link>
          <Link className="nl" href="/reglages" aria-current={here('/reglages') ? 'page' : undefined}><Settings />Réglages</Link>
          <Link className="nl" href="/equipe" aria-current={here('/equipe') ? 'page' : undefined}><Users />Équipe</Link>

          <div className="foot">
            <span className="avatar" aria-hidden="true">{initials}</span>
            <span className="who" title={email}>{email}</span>
            <Link className="btn sm ghost" href="/compte" aria-label="Mon compte" title="Mon compte" style={{ boxShadow: 'none', border: 0, background: 'transparent' }}><UserRound size={16} /></Link>
            <button type="button" className="ghost sm" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} /></button>
          </div>
        </nav>
        <div className="main">{children}</div>
      </AssistantProvider>
    </ToastProvider>
  );
}
