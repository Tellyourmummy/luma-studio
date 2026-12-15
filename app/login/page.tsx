'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setBusy(false);
      setMsg(/invalid/i.test(error.message) ? 'E-mail ou mot de passe incorrect.' : error.message);
      return;
    }
    router.replace('/tableau-de-bord');
    router.refresh();
  }

  return (
    <main className="login">
      <div className="box">
        <h1><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 1c0 6 4.5 10 11 11-6.5 1-11 5-11 11 0-6-4.5-10-11-11C7.5 11 12 7 12 1z" fill="#FBB355" /></svg></span>Luma Studio</h1>
        <p className="note" style={{ margin: '-8px 0 0' }}>Stratégie et production des réseaux sociaux</p>
        <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
          <label>Adresse e-mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Mot de passe<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="pri" type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
          {msg && <p className="note" style={{ color: 'var(--err)', margin: 0 }} role="alert">{msg}</p>}
          <p className="note" style={{ margin: 0 }}>Mot de passe oublié ? Un membre de l’équipe peut t’en donner un nouveau depuis la page Équipe.</p>
        </form>
      </div>
    </main>
  );
}
