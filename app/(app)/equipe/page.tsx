'use client';
import { useEffect, useState } from 'react';
import { Bar, ConfirmButton, Dialog, useToast } from '@/components/ui';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';

type Profile = { id: string; email: string | null; full_name: string | null; created_at: string };

/** Mot de passe provisoire lisible : 3 groupes de 4 caractères sans caractères ambigus. */
function tempPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint32Array(12));
  const s = Array.from(r, (n) => a[n % a.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

export default function Equipe() {
  const { rows } = useLive<Profile>('profiles', { order: 'created_at' });
  const toast = useToast();
  const [meId, setMeId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [pwd, setPwd] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<{ who: string; email: string; password: string } | null>(null);
  useEffect(() => { setPwd(tempPassword()); supabase().auth.getUser().then(({ data }) => setMeId(data.user?.id ?? null)); }, []);

  async function call(method: 'POST' | 'PATCH' | 'DELETE', body?: object, query = '') {
    const res = await fetch('/api/members' + query, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Action impossible.');
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await call('POST', { email, name, password: pwd });
      setShown({ who: name || email, email: email.trim().toLowerCase(), password: pwd });
      setEmail(''); setName(''); setPwd(tempPassword());
    } catch (err) { toast((err as Error).message); }
    setBusy(false);
  }
  async function reset(p: Profile) {
    const password = tempPassword();
    try { await call('PATCH', { id: p.id, password }); setShown({ who: p.full_name || p.email || '', email: p.email ?? '', password }); }
    catch (err) { toast((err as Error).message); }
  }
  async function remove(p: Profile) {
    try { await call('DELETE', undefined, `?id=${p.id}`); toast('Accès retiré.'); }
    catch (err) { toast((err as Error).message); }
  }

  return (
    <>
      <Bar crumb="Studio" title="Équipe" />
      <main className="content">
        <section className="panel">
          <div className="ptitle"><h2>Créer un compte</h2><span className="note">Tous les membres ont les mêmes droits.</span></div>
          <form className="pbody form" onSubmit={create}>
            <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom@exemple.com" /></label>
            <label>Nom (option)<input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label>Mot de passe provisoire<input value={pwd} onChange={(e) => setPwd(e.target.value)} minLength={10} required /></label>
            <div className="acts" style={{ alignSelf: 'end' }}><button className="pri" type="submit" disabled={busy}>{busy ? 'Création…' : 'Créer le compte'}</button></div>
          </form>
        </section>
        <section className="panel">
          <div className="ptitle"><h2>Membres</h2><span className="note">{rows.length}</span></div>
          <div className="scroll"><table><thead><tr><th>Nom</th><th>E-mail</th><th>Depuis</th><th /></tr></thead><tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td style={{ fontWeight: 500 }}>{p.full_name}{p.id === meId && <span className="note"> (toi)</span>}</td>
                <td>{p.email}</td>
                <td className="note">{new Date(p.created_at).toLocaleDateString('fr-FR')}</td>
                <td><div className="acts" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                  {p.id !== meId && <ConfirmButton className="sm" label="Confirmer ?" onConfirm={() => reset(p)}>Nouveau mot de passe</ConfirmButton>}
                  {p.id !== meId && <ConfirmButton label="Retirer ?" onConfirm={() => remove(p)}>Retirer l’accès</ConfirmButton>}
                </div></td>
              </tr>
            ))}
          </tbody></table></div>
        </section>
      </main>
      {shown && (
        <Dialog title={<>Accès de <em className="s">{shown.who}</em></>} narrow onClose={() => setShown(null)}>
          <p style={{ margin: 0 }}>Transmets ces identifiants à la personne (de vive voix ou par message privé). Ce mot de passe ne sera plus affiché : elle pourra le changer dans « Mon compte ».</p>
          <div className="genbox"><code style={{ whiteSpace: 'pre-wrap' }}>{`E-mail : ${shown.email}\nMot de passe : ${shown.password}\nAdresse : ${typeof window !== 'undefined' ? window.location.origin : ''}`}</code></div>
          <div className="acts">
            <button className="pri" type="button" onClick={() => navigator.clipboard.writeText(`Luma Studio\n${window.location.origin}\nE-mail : ${shown.email}\nMot de passe : ${shown.password}`).then(() => toast('Copié'))}>Copier</button>
            <button type="button" onClick={() => setShown(null)}>Fermer</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
