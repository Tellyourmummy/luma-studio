'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ToastProvider } from './ui';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import type { Batch, Plan } from '@/lib/types';

const dotColor: Record<string, string> = {
  converti: 'var(--car)', en_preparation: 'var(--honey)', proposition: '#8fd19e', erreur: '#ff9d8a',
  termine: '#8fd19e', demande: 'var(--honey)', en_cours: 'var(--honey)', partiel: '#ff9d8a',
};

export default function Shell({ email, children }: { email: string; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { rows: plans } = useLive<Plan>('plans', { order: 'id' });
  const { rows: batches } = useLive<Batch>('batches', { order: 'created_at', ascending: false });
  const now = new Date();
  const cur = `p${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const upcoming = plans.filter((p) => p.id >= cur).slice(0, 6);
  const here = (href: string, exact = false) => (exact ? path === href : path === href || path.startsWith(href + '/'));

  async function logout() {
    await supabase().auth.signOut();
    router.replace('/login');
  }

  return (
    <ToastProvider>
      <div className="app">
        <nav className="nav" aria-label="Navigation">
          <div className="brand">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 1c0 6 4.5 10 11 11-6.5 1-11 5-11 11 0-6-4.5-10-11-11C7.5 11 12 7 12 1z" fill="#FBB355" /></svg>
            luma studio
          </div>
          <div className="sec">Planifier</div>
          <Link className="nl" href="/strategie" aria-current={here('/strategie', true) ? 'page' : undefined}>Stratégie<span className="ct">{plans.length || ''}</span></Link>
          <div className="subl">
            {upcoming.map((p) => (
              <Link key={p.id} className="nl" href={`/strategie/${p.id}`} aria-current={path === `/strategie/${p.id}` ? 'page' : undefined}>
                <span className="dot" style={{ background: dotColor[p.status] ?? '#fff7ec88' }} />{p.month}
              </Link>
            ))}
          </div>
          <div className="sec">Produire</div>
          <Link className="nl" href="/batchs" aria-current={here('/batchs', true) ? 'page' : undefined}>Batchs<span className="ct">{batches.length || ''}</span></Link>
          <div className="subl">
            {batches.slice(0, 6).map((b) => (
              <Link key={b.id} className="nl" href={`/batchs/${b.id}`} aria-current={path === `/batchs/${b.id}` ? 'page' : undefined}>
                <span className="dot" style={{ background: dotColor[b.status] ?? '#fff7ec88' }} />{b.name}
              </Link>
            ))}
          </div>
          <div className="sec">Diffuser</div>
          <Link className="nl" href="/publication" aria-current={here('/publication') ? 'page' : undefined}>Publication<span className="tag">étude</span></Link>
          <div className="sec">Studio</div>
          <Link className="nl" href="/reglages" aria-current={here('/reglages') ? 'page' : undefined}>Réglages</Link>
          <Link className="nl" href="/equipe" aria-current={here('/equipe') ? 'page' : undefined}>Équipe</Link>
          <Link className="nl" href="/compte" aria-current={here('/compte') ? 'page' : undefined}>Mon compte</Link>
          <div className="foot">
            <span style={{ opacity: 0.7, overflowWrap: 'anywhere' }}>{email}</span>
            <button type="button" className="sm" onClick={logout}>Se déconnecter</button>
          </div>
        </nav>
        <div className="main">{children}</div>
      </div>
    </ToastProvider>
  );
}
