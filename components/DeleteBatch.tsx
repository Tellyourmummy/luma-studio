'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Dialog, useToast } from './ui';
import { deleteBatch } from '@/lib/batches';
import type { Batch } from '@/lib/types';

/** Fenêtre de confirmation de suppression d'un batch, avec ses conséquences expliquées. */
export function DeleteBatchDialog({ batch, onClose, onDone, noSummary }: { batch: Batch; onClose: () => void; onDone?: () => void; noSummary?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const running = batch.status === 'demande' || batch.status === 'en_cours';
  const [done, setDone] = useState<{ freed: number } | null>(null);

  async function run() {
    setBusy(true);
    try {
      const r = await deleteBatch(batch);
      toast(`Batch supprimé (${r.items} contenu(s), ${r.files} fichier(s)).${batch.plan_id && r.freed ? ' Les contenus retenus peuvent repartir en production depuis la stratégie.' : ''}`, 6000);
      if (batch.plan_id && r.freed && !noSummary) setDone({ freed: r.freed });
      else { onClose(); onDone?.(); }
    } catch (e) {
      toast('Suppression impossible : ' + (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '')));
    }
    setBusy(false);
  }

  if (done) {
    return (
      <Dialog title={<>Batch <em className="s">supprimé</em></>} narrow onClose={() => { onClose(); onDone?.(); }}>
        <p style={{ margin: 0 }}>{done.freed} contenu(s) retenu(s) de la stratégie sont de nouveau disponibles. Tu peux relancer un batch de production depuis la page du mois.</p>
        <div className="acts">
          <Link className="btn dark" href={`/strategie/${batch.plan_id}`} onClick={onClose}>Ouvrir la stratégie du mois</Link>
          <button type="button" onClick={() => { onClose(); onDone?.(); }}>Fermer</button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={<>Supprimer <em className="s">{batch.name}</em> ?</>} narrow onClose={onClose}>
      <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
        <li>Les {batch.item_count} contenus du batch, leurs visuels exportés et leurs vidéos MP4 sont supprimés du studio.</li>
        <li>Les créas restent dans Figma : supprime-les là-bas si tu n’en veux plus.</li>
        {batch.plan_id
          ? <li>Les propositions retenues de la stratégie restent retenues et pourront repartir dans un <b>nouveau batch de production</b>.</li>
          : <li>Ce batch vient d’un import Excel : pour le relancer, réimporte le fichier.</li>}
      </ul>
      {running && <div className="errbox">Claude est en train de générer ce batch. Attends la fin du lancement avant de le supprimer, sinon il continuera d’écrire dans Figma.</div>}
      <label>Pour confirmer, tape <b>supprimer</b><input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
      <div className="acts">
        <button type="button" className="danger" disabled={busy || typed.trim().toLowerCase() !== 'supprimer'} onClick={run}>{busy ? 'Suppression…' : 'Supprimer le batch'}</button>
        <button type="button" onClick={onClose}>Annuler</button>
      </div>
    </Dialog>
  );
}
