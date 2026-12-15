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
    router.replace('/strategie');
    router.refresh();
  }

  return (
    <main className="login">
      <div className="box">
        <h1 style={{ fontSize: 30 }}>luma <em className="s">studio</em></h1>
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
