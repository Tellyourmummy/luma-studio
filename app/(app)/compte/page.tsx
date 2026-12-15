'use client';
import { useState } from 'react';
import { Bar, useToast } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';

export default function Compte() {
  const toast = useToast();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (p1.length < 10) return toast('Au moins 10 caractères.');
    if (p1 !== p2) return toast('Les deux mots de passe ne sont pas identiques.');
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) toast('Changement impossible : ' + error.message);
    else { setP1(''); setP2(''); toast('Mot de passe changé.'); }
  }
  return (
    <>
      <Bar crumb="Studio" title="Mon compte" />
      <main className="content">
        <section className="panel" style={{ maxWidth: 560 }}>
          <div className="ptitle"><h2>Changer mon mot de passe</h2></div>
          <form className="pbody" style={{ display: 'grid', gap: 12 }} onSubmit={submit}>
            <label>Nouveau mot de passe (10 caractères minimum)<input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></label>
            <label>Confirmer<input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
            <div className="acts"><button className="pri" type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
          </form>
        </section>
      </main>
    </>
  );
}
