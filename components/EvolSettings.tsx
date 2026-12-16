'use client';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/ui';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import type { Settings } from '@/lib/types';

type Profile = { id: string; email: string | null; full_name: string | null };

/** Qui peut mettre en ligne une évolution (aucune case cochée = tout le monde). */
export default function EvolSettings({ settings }: { settings?: Settings }) {
  const toast = useToast();
  const { rows: people } = useLive<Profile>('profiles', { order: 'created_at' });
  const [sel, setSel] = useState<string[]>([]);
  const installed = !!settings && 'evol_approvers' in settings;
  useEffect(() => setSel(settings?.evol_approvers ?? []), [settings?.evol_approvers]);

  async function toggle(id: string, on: boolean) {
    const next = on ? [...new Set([...sel, id])] : sel.filter((x) => x !== id);
    setSel(next);
    const { error } = await supabase().from('settings').update({ evol_approvers: next }).eq('id', 1);
    toast(error ? 'Enregistrement impossible : ' + error.message : 'Enregistré.');
  }

  return (
    <section className="panel" id="evol">
      <div className="ptitle"><h2>Recommandations</h2><span className="note">Les demandes d’évolution sont codées par Claude puis testées sur une version de test. Choisis qui peut les mettre en ligne.</span></div>
      <div className="pbody" style={{ display: 'grid', gap: 12 }}>
        {!installed ? <div className="errbox">Lance d’abord la migration 0009_evolutions.sql dans Supabase.</div> : <>
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 8 }}>
            <legend style={{ fontWeight: 500, marginBottom: 6 }}>Peuvent mettre en ligne</legend>
            {people.map((p) => (
              <label key={p.id} className="row" style={{ gap: 8 }}>
                <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
                {p.full_name || p.email}{p.full_name && <span className="note">{p.email}</span>}
              </label>
            ))}
          </fieldset>
          <div className="genbox">{sel.length ? `${sel.length} personne${sel.length > 1 ? 's peuvent' : ' peut'} mettre en ligne. Tout le monde peut envoyer une demande, répondre à Claude et demander des retouches.` : 'Personne n’est coché : tous les membres peuvent mettre en ligne.'}</div>
        </>}
      </div>
    </section>
  );
}
