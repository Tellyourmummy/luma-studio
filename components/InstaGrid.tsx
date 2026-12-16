'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { Clapperboard, Copy, Layers } from 'lucide-react';
import { Ital } from '@/components/ui';
import { fmtDate } from '@/lib/constants';
import type { Fingerprint, Item, Proposal } from '@/lib/types';

/**
 * Aperçu du fil Instagram (posts, carrousels et reels du mois), le plus récent en haut à gauche,
 * comme sur le profil. Signale les couvertures qui reprennent la structure du post précédent.
 */
type Cell = { key: string; date: string | null; time: string | null; type: string; format: string; hook: string | null; item?: Item; planned: boolean };

const sameShape = (a?: Fingerprint, b?: Fingerprint) =>
  !!a && !!b && ((!!a.modele && a.modele === b.modele) || (!!a.fond && a.fond === b.fond && !!a.titre && a.titre === b.titre && a.alignement === b.alignement));

export function InstaGrid({ items, proposals, url }: { items: Item[]; proposals: Proposal[]; url: (p?: string | null) => string | null }) {
  const cells = useMemo(() => {
    const feed = (t: string) => t === 'post' || t === 'reel';
    const out: Cell[] = items.filter((i) => i.network === 'instagram' && feed(i.type))
      .map((i) => ({ key: i.id, date: i.date_iso, time: i.time, type: i.type, format: i.format, hook: i.hook, item: i, planned: i.buffer_status === 'planifie' || i.buffer_status === 'publie' }));
    const produced = new Set(items.map((i) => i.proposal_id).filter(Boolean));
    for (const p of proposals) if (p.network === 'instagram' && feed(p.type) && p.status === 'retenue' && !p.item_id && !produced.has(p.id))
      out.push({ key: p.id, date: p.date, time: p.time, type: p.type, format: p.format, hook: p.hook, planned: false });
    // Ordre chronologique pour comparer chaque couverture à la précédente, puis inversé (profil : récent en premier).
    out.sort((a, b) => `${a.date ?? '9'}${a.time ?? ''}`.localeCompare(`${b.date ?? '9'}${b.time ?? ''}`));
    const repeats = new Set<string>();
    for (let k = 1; k < out.length; k++) if (sameShape(out[k].item?.fingerprint?.[0], out[k - 1].item?.fingerprint?.[0])) repeats.add(out[k].key);
    return { list: out.reverse(), repeats };
  }, [items, proposals]);

  if (!cells.list.length) return <p className="pbody note">Aucun post ni reel Instagram retenu ce mois-ci.</p>;
  return (
    <div className="pbody igwrap">
      <div className="iggrid" role="list" aria-label="Aperçu du fil Instagram, du plus récent au plus ancien">
        {cells.list.map((c) => {
          const s = c.item?.slides?.[0];
          const bg = s ? url(s.bg) : null, fg = s?.fg ? url(s.fg) : null;
          const rep = cells.repeats.has(c.key);
          return (
            <div key={c.key} role="listitem" className={`igcell${c.item ? '' : ' todo'}${rep ? ' rep' : ''}`} title={`${fmtDate(c.date)} · ${String(c.hook ?? '').replace(/\*/g, '')}`}>
              {bg ? <>
                <img src={bg} alt="" />
                {fg && <img src={fg} alt="" />}
              </> : <span className="ighook">{c.hook ? <Ital text={c.hook} /> : 'Sans accroche'}<em>{c.item ? 'Visuel en cours' : 'Pas encore produit'}</em></span>}
              <span className="igicons">
                {c.type === 'reel' && <Clapperboard size={16} aria-label="Reel" />}
                {c.format === 'carrousel' && <Layers size={16} aria-label="Carrousel" />}
              </span>
              <span className="igdate">{fmtDate(c.date)}{c.planned ? ' · planifié' : ''}</span>
              {rep && <span className="igrep"><Copy size={12} />Même structure que le post d’avant</span>}
              {c.item && <Link className="igopen" href={`/batchs/${c.item.batch_id}`} aria-label={`Ouvrir dans le batch : ${String(c.hook ?? '').replace(/\*/g, '')}`} />}
            </div>
          );
        })}
      </div>
      <aside className="note igside">
        <p style={{ marginTop: 0 }}>Le fil tel qu’il apparaîtra sur le profil : le plus récent en haut à gauche. Repère les répétitions de couleurs et de mises en page sur une même ligne ou d’un post à l’autre.</p>
        <p>{cells.repeats.size === 0 ? 'Aucune couverture ne reprend la structure du post précédent.' : <><b>{cells.repeats.size}</b> couverture{cells.repeats.size > 1 ? 's reprennent' : ' reprend'} la structure du post précédent (encadré orange) : demande une modification dans le batch si ça se voit trop.</>}</p>
        <p style={{ marginBottom: 0 }}>Les cases claires sont retenues mais pas encore produites.</p>
      </aside>
    </div>
  );
}
