'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';

export default function Login() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState(false);
  useEffect(() => setErr(new URLSearchParams(window.location.search).has('erreur')), []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/confirm` },
    });
    if (error) {
      setState('error');
      setMsg(/signups not allowed|not found/i.test(error.message) ? 'Cette adresse n’a pas été invitée. Demande une invitation à un membre de l’équipe.' : error.message);
    } else setState('sent');
  }

  return (
    <main className="login">
      <div className="box">
        <h1 style={{ fontSize: 30 }}>luma <em className="s">studio</em></h1>
        {state === 'sent' ? (
          <p>Un lien de connexion vient d’être envoyé à <b>{email}</b>. Ouvre-le sur cet appareil.</p>
        ) : (
          <form onSubmit={send} style={{ display: 'grid', gap: 12 }}>
            <label>Adresse e-mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <button className="pri" type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Envoi…' : 'Recevoir un lien de connexion'}</button>
            {state === 'error' && <p className="note" style={{ color: 'var(--err)' }}>{msg}</p>}
            {err && state === 'idle' && <p className="note" style={{ color: 'var(--err)' }}>Le lien a expiré ou a déjà servi. Demande-en un nouveau.</p>}
            <p className="note">Accès sur invitation uniquement.</p>
          </form>
        )}
      </div>
    </main>
  );
}
