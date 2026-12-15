'use client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, Kpi, Status } from '@/components/ui';
import { DeleteBatchDialog } from '@/components/DeleteBatch';
import { useLive } from '@/lib/hooks';
import type { Batch, Settings } from '@/lib/types';
import { inCalendar, monthFromId, startOf } from '@/lib/constants';

export default function Batches() {
  const router = useRouter();
  const { rows: all } = useLive<Batch>('batches', { order: 'created_at', ascending: false });
  const { rows: settingsRows } = useLive<Settings>('settings');
  const [del, setDel] = useState<Batch | null>(null);
  const [archives, setArchives] = useState(false);
  // Les batchs des mois antérieurs au début du calendrier sont rangés dans « Archives ».
  const old = all.filter((b) => !inCalendar(b.plan_id || b.month, settingsRows[0]));
  const batches = archives ? old : all.filter((b) => !old.includes(b));
  return (
    <>
      <Bar crumb="Produire" title="Batchs">
        <Link className="btn pri" href="/strategie">Partir d’une stratégie</Link>
      </Bar>
      <main className="content">
        <div className="kpis">
          <Kpi n={batches.length} label="batchs" />
          <Kpi n={batches.reduce((a, b) => a + (b.item_count || 0), 0)} label="contenus" />
          <Kpi n={batches.filter((b) => b.status === 'demande' || b.status === 'en_cours').length} label="en génération" />
        </div>
        {old.length > 0 && (
          <p className="note" style={{ margin: 0 }}>
            {archives
              ? <>Archives : batchs d’avant {monthFromId(startOf(settingsRows[0]))?.month.toLowerCase()}. <button type="button" className="linkbtn" onClick={() => setArchives(false)}>Revenir aux batchs en cours</button></>
              : <><button type="button" className="linkbtn" onClick={() => setArchives(true)}>Voir les archives ({old.length})</button> · batchs d’avant {monthFromId(startOf(settingsRows[0]))?.month.toLowerCase()}, masqués partout ailleurs.</>}
          </p>
        )}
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
        {batches.length === 0 && !archives && (
          <div className="drop">
            <b>Aucun batch pour l’instant</b>
            <span className="note">Les batchs naissent d’une stratégie : retiens des propositions dans un mois, puis « Lancer la production ».</span>
            <Link className="btn pri" href="/strategie">Ouvrir la stratégie</Link>
          </div>
        )}
      </main>
      {del && <DeleteBatchDialog batch={del} onClose={() => setDel(null)} />}
    </>
  );
}
