'use client';
import { useState } from 'react';
import { Bar, useToast } from '@/components/ui';
import { useLive } from '@/lib/hooks';

type Profile = { id: string; email: string | null; full_name: string | null; created_at: string };

export default function Equipe() {
  const { rows } = useLive<Profile>('profiles', { order: 'created_at' });
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch('/api/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) { toast(`Invitation envoyée à ${email}.`); setEmail(''); } else toast(body.error || 'Invitation impossible.');
  }
  return (
    <>
      <Bar crumb="Studio" title="Équipe" />
      <main className="content">
        <section className="panel">
          <div className="ptitle"><h2>Inviter quelqu’un</h2><span className="note">Tous les membres ont les mêmes droits.</span></div>
          <form className="pbody acts" onSubmit={invite}>
            <input type="email" required placeholder="prenom@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: '1 1 260px' }} aria-label="Adresse e-mail" />
            <button className="pri" type="submit" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer l’invitation'}</button>
          </form>
        </section>
        <section className="panel">
          <div className="ptitle"><h2>Membres</h2><span className="note">{rows.length}</span></div>
          <div className="scroll"><table><thead><tr><th>Nom</th><th>E-mail</th><th>Depuis</th></tr></thead><tbody>
            {rows.map((p) => <tr key={p.id}><td style={{ fontWeight: 500 }}>{p.full_name}</td><td>{p.email}</td><td className="note">{new Date(p.created_at).toLocaleDateString('fr-FR')}</td></tr>)}
          </tbody></table></div>
        </section>
      </main>
    </>
  );
}
