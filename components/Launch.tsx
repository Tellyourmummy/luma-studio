'use client';
import { useState } from 'react';
import { Dialog, useToast } from './ui';

type Req = { kind: 'strategie' | 'batch'; mode: 'preparer' | 'mettre_a_jour' | 'refaire' | 'batch'; targets: string[] };

/** Lance la routine Claude via l'API de l'app ; si elle n'est pas branchée, affiche la demande à copier. */
export function useLaunch() {
  const toast = useToast();
  const [manual, setManual] = useState<{ text: string; message: string } | null>(null);

  async function launch(req: Req): Promise<boolean> {
    const res = await fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      toast(req.kind === 'batch' ? 'Génération lancée. Les cartes se mettent à jour toutes seules.' : 'Claude prépare la stratégie. La page se met à jour toute seule.');
      return true;
    }
    if (body.text) setManual({ text: body.text, message: body.message || 'Lancement automatique impossible.' });
    else toast(body.error || 'Lancement impossible.');
    return false;
  }

  const dialog = manual && (
    <Dialog title={<>Lancement <em className="s">manuel</em></>} narrow onClose={() => setManual(null)}>
      <p style={{ margin: 0 }}>{manual.message} Tu peux coller cette demande dans la routine « Production » de Claude Code (bouton « Run now ») ou dans une conversation Claude qui a la skill :</p>
      <div className="genbox"><code>{manual.text}</code></div>
      <div className="acts">
        <button className="pri" type="button" onClick={() => navigator.clipboard.writeText(manual.text).then(() => toast('Copié'))}>Copier</button>
        <button type="button" onClick={() => setManual(null)}>Fermer</button>
      </div>
    </Dialog>
  );
  return { launch, dialog };
}
