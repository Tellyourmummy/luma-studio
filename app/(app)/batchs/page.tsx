'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bar, Kpi, Status } from '@/components/ui';
import { downloadTemplate, useImport } from '@/components/ImportBatch';
import { DeleteBatchDialog } from '@/components/DeleteBatch';
import { useLive } from '@/lib/hooks';
import type { Batch } from '@/lib/types';

export default function Batches() {
  const router = useRouter();
  const { rows: batches } = useLive<Batch>('batches', { order: 'created_at', ascending: false });
  const { pick, read, dialog } = useImport();
  const [over, setOver] = useState(false);
  const [del, setDel] = useState<Batch | null>(null);
  return (
    <>
      <Bar crumb="Produire" title="Batchs">
        <button type="button" onClick={downloadTemplate}>Modèle Excel</button>
        <button type="button" className="pri" onClick={pick}>Importer un batch</button>
      </Bar>
      <main className="content">
        <div className="kpis">
          <Kpi n={batches.length} label="batchs" />
          <Kpi n={batches.reduce((a, b) => a + (b.item_count || 0), 0)} label="contenus" />
          <Kpi n={batches.filter((b) => b.status === 'demande' || b.status === 'en_cours').length} label="en génération" />
        </div>
        {batches.length > 0 && (
          <section className="panel"><div className="scroll"><table>
            <thead><tr><th>Batch</th><th>Mois</th><th>Source</th><th>Contenus</th><th>Créé le</th><th>Statut</th><th style={{ width: 60 }}><span className="hide">Actions</span></th></tr></thead>
            <tbody>{batches.map((b) => (
              <tr key={b.id} className="click" onClick={() => router.push(`/batchs/${b.id}`)}>
                <td style={{ fontWeight: 500 }}>{b.name}</td><td>{b.month}</td><td className="note">{b.source}</td><td>{b.item_count}</td>
                <td className="note">{new Date(b.created_at).toLocaleDateString('fr-FR')}</td><td><Status s={b.status} /></td>
                <td onClick={(e) => e.stopPropagation()}><button type="button" className="sm ghost danger" aria-label={`Supprimer le batch ${b.name}`} title="Supprimer le batch" onClick={() => setDel(b)}>Supprimer</button></td>
              </tr>
            ))}</tbody>
          </table></div></section>
        )}
        <div className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) read(f); }}>
          <b>Glisse un fichier Excel ou CSV ici</b><span className="note">ou</span>
          <button className="pri" type="button" onClick={pick}>Choisir un fichier</button>
          <span className="note">Colonnes : Réseau · Type · Format · Légende · Mois · Date · Heure · Consignes. Tu peux aussi partir d’une stratégie.</span>
        </div>
      </main>
      {dialog}
      {del && <DeleteBatchDialog batch={del} onClose={() => setDel(null)} />}
    </>
  );
}
