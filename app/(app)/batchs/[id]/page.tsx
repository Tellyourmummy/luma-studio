'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { Bar, ConfirmButton, Kpi, NetTag, Seg, Status, TypeTag, useToast } from '@/components/ui';
import { useLaunch } from '@/components/Launch';
import { DeleteBatchDialog } from '@/components/DeleteBatch';
import { resetBatch } from '@/lib/batches';
import { ItemDetail, VideoStudio } from '@/components/ItemDialogs';
import { scheduleBadge } from '@/components/Schedule';
import { BatchVideosButton } from '@/components/BatchVideos';
import { Layers, Preview, batchZip, isAnimated, itemImages, itemPaths } from '@/components/media';
import { useLive, useSignedUrls } from '@/lib/hooks';
import { NETWORKS, ST, fmtDate, isHttps, isVertical, norm, plain, type Network } from '@/lib/constants';
import { supabase } from '@/lib/supabase/client';
import { batchState, reviewCounts, reviewState } from '@/lib/review';
import type { Batch, Item } from '@/lib/types';

const STC: Record<string, string> = { programme: 'var(--info)', valide: 'var(--ok)', a_valider: 'var(--orange)', en_cours: 'var(--honey)', en_attente: 'var(--line)', a_reprendre: 'var(--car)', visuel_manquant: 'var(--warn)', erreur: 'var(--err)' };
type Filter = 'tous' | 'anim' | 'a_valider' | 'valide' | 'programme' | 'fournir' | 'attente';

export default function BatchPage() {
  const { id } = useParams<{ id: string }>();
  const { rows: batches } = useLive<Batch>('batches', { eq: ['id', id] });
  const { rows: raw } = useLive<Item>('items', { eq: ['batch_id', id] });
  const b = batches[0];
  const items = useMemo(() => raw.slice().sort((a, c) => a.idx - c.idx), [raw]);
  const url = useSignedUrls(items.flatMap(itemPaths));
  const toast = useToast();
  const { launch, dialog } = useLaunch();
  const [net, setNet] = useState<'tous' | Network>('tous');
  const [filter, setFilter] = useState<Filter>('tous');
  const [mode, setMode] = useState<'grille' | 'liste'>('grille');
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<string | null>(null);
  const [studio, setStudio] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const router = useRouter();

  if (!b) return <main className="content"><p className="empty">Chargement du batch…</p></main>;
  const c: Record<string, number> = {};
  items.forEach((i) => (c[i.status] = (c[i.status] ?? 0) + 1));
  const rev = reviewCounts(items);
  const segs: Record<string, number> = { ...c, ...rev };
  const stepOf = (i: Item) => { const s = reviewState(i); return s === 'publie' ? 'programme' : s; };
  const n = items.length || 1;
  const pending = items.some((i) => i.status === 'en_attente' || i.status === 'a_reprendre');
  const running = items.some((i) => i.status === 'en_cours') || b.status === 'demande';
  const figmaPage = items.find((i) => isHttps(i.figma_page_url))?.figma_page_url;
  const list = items.filter((i) =>
    (net === 'tous' || i.network === net) &&
    (filter === 'tous' || (filter === 'anim' && isAnimated(i)) || filter === stepOf(i) || (filter === 'fournir' && i.status === 'visuel_manquant') || (filter === 'attente' && i.status !== 'pret')) &&
    (!q || norm([i.caption, i.hook, i.rubrique, i.notes].join(' ')).includes(norm(q))));
  const title = (i: Item) => (i.hook ? plain(i.hook) : i.rubrique || String(i.caption ?? '').split(/[.!?\n]/)[0]);
  const open = items.find((i) => i.id === detail);
  const openStudio = items.find((i) => i.id === studio);

  async function generate() {
    setBusy(true);
    await launch({ kind: 'batch', mode: 'batch', targets: [b.id] });
    setBusy(false);
  }
  async function toggleAnim(i: Item, on: boolean) {
    const { error } = await supabase().from('items').update({ animated: on }).eq('id', i.id);
    if (error) toast('Enregistrement impossible : ' + error.message);
  }
  const actions = (i: Item) => (
    <>
      {i.status === 'visuel_manquant' ? <button type="button" className="sm pri" onClick={() => setDetail(i.id)}>Déposer le visuel</button> : <button type="button" className="sm" onClick={() => setDetail(i.id)}>Détails</button>}
      {isHttps(i.figma_url) && <a className="btn sm" href={i.figma_url} target="_blank" rel="noopener noreferrer">Figma ↗</a>}
      {i.status === 'pret' && <button type="button" className="sm" onClick={() => itemImages(i)}>PNG</button>}
      {i.status === 'pret' && isVertical(i.type) && <button type="button" className="sm pri" onClick={() => setStudio(i.id)}>Vidéo</button>}
    </>
  );

  return (
    <>
      <Bar crumb={<><Link href="/batchs">Batchs</Link>{b.plan_id && <> · <Link href={`/strategie/${b.plan_id}`}>depuis la stratégie</Link></>}</>} title={<>{b.name} <Status s={batchState(b, items)} /></>}>
        {rev.a_valider > 0 && <Link className="btn pri" href={`/validation?batch=${b.id}`}><CircleCheck size={15} />Mode validation ({rev.a_valider})</Link>}
        {figmaPage && <a className="btn" href={figmaPage} target="_blank" rel="noopener noreferrer">Figma ↗</a>}
        {b.plan_id && <Link className="btn" href={`/publication?mois=${b.plan_id}`}>Publication</Link>}
        <BatchVideosButton items={items} url={url} />
        <button type="button" disabled={!items.some((i) => i.status === 'pret')} onClick={() => batchZip(b.name, items, (m) => toast(m, 60000)).then(() => toast('ZIP prêt.'))}>ZIP des images</button>
        <ConfirmButton className="" label="Tout regénérer ?" onConfirm={() => resetBatch(b.id).then(() => toast('Tous les contenus sont à regénérer. Lance la génération.'), (e) => toast('Impossible : ' + e.message))}>Tout regénérer</ConfirmButton>
        <button type="button" className="danger" onClick={() => setDel(true)}>Supprimer</button>
        <button type="button" className="pri" disabled={!pending || busy} onClick={generate}>{running && !pending ? 'Génération en cours…' : 'Lancer la génération'}</button>
      </Bar>
      <main className="content">
        <div className="kpis">
          <Kpi n={items.length} label={`${b.month ?? ''} · contenus`} />
          {NETWORKS.map((x) => <Kpi key={x.id} n={items.filter((i) => i.network === x.id).length} label={x.label} />)}
          <Kpi n={rev.a_valider} label="à valider" color={rev.a_valider ? 'var(--warn)' : undefined} />
          <Kpi n={rev.valide} label="validés" color={rev.valide ? 'var(--ok)' : undefined} />
          <Kpi n={rev.programme} label="programmés" color={rev.programme ? 'var(--info)' : undefined} />
          <Kpi n={(c.en_attente ?? 0) + (c.a_reprendre ?? 0)} label="à générer" />
          <Kpi n={items.filter(isAnimated).length} label="animés (vidéo)" />
          {c.visuel_manquant ? <Kpi n={c.visuel_manquant} label="visuels à fournir" color="var(--warn)" /> : null}
          {c.erreur ? <Kpi n={c.erreur} label="en erreur" color="var(--err)" /> : null}
        </div>
        <div className="prog">{['programme', 'valide', 'a_valider', 'en_cours', 'a_reprendre', 'visuel_manquant', 'en_attente', 'erreur'].map((k) => segs[k] ? <i key={k} title={`${ST[k]} : ${segs[k]}`} style={{ width: `${(segs[k] / n) * 100}%`, background: STC[k] }} /> : null)}</div>
        <div className="tools">
          <Seg label="Réseau" value={net} onChange={setNet} options={[['tous', 'Tous'], ...NETWORKS.map((x) => [x.id, x.label] as [Network, string])]} />
          <Seg label="Filtre" value={filter} onChange={setFilter} options={[['tous', 'Tout'], ['anim', 'Animés'], ['a_valider', `À valider (${rev.a_valider})`], ['valide', `Validés (${rev.valide})`], ['programme', `Programmés (${rev.programme})`], ...(c.visuel_manquant ? [['fournir', `À fournir (${c.visuel_manquant})`] as [Filter, string]] : []), ['attente', 'En production']]} />
          <input className="search" type="search" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher dans le batch" />
          <span className="sp" />
          <Seg label="Affichage" value={mode} onChange={setMode} options={[['grille', 'Grille'], ['liste', 'Liste']]} />
        </div>
        {!list.length ? <p className="empty">Aucun contenu pour ce filtre.</p> : mode === 'grille' ? (
          <div className="grid">
            {list.map((i, k) => {
              const an = isAnimated(i) && i.slides.length > 0;
              return (
                <article key={i.id} className="card">
                  <div className={`thumb ${isVertical(i.type) ? 'v' : ''} ${i.type === 'pin' ? 'pin' : ''}`}>
                    <Preview item={i} url={url} offset={k * 1.3} />
                    {i.slides.length > 0 && <span className={`badge l ${an ? 'anim' : 'stat'}`}>{an ? 'Animé' : 'Image'}</span>}
                    {i.slides.length > 1 && <span className="badge r n">{i.slides.length}</span>}
                    {i.status === 'visuel_manquant' && <button type="button" className="badge miss" style={{ left: 8, top: 'auto', bottom: 8, border: 0, minHeight: 0, boxShadow: 'none', cursor: 'pointer' }} onClick={() => setDetail(i.id)}>Visuel à fournir</button>}
                  </div>
                  <div className="cbody">
                    <div className="crow"><span className="chip">{String(i.idx).padStart(2, '0')}</span><NetTag n={i.network} /><TypeTag type={i.type} format={i.format} />{scheduleBadge(i) ?? <Status s={i.status} />}</div>
                    <div className="ctitle">{title(i)}</div>
                    {(i.date_iso || i.time) && <div className="cmeta">{fmtDate(i.date_iso)}{i.time ? ` · ${i.time}` : ''}</div>}
                    <div className="cacts">{actions(i)}</div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <section className="panel"><div className="scroll"><table>
            <thead><tr><th /><th>#</th><th>Réseau · type</th><th>Contenu</th><th>Publication</th><th>Rendu</th><th>Statut</th><th /></tr></thead>
            <tbody>{list.map((i) => (
              <tr key={i.id}>
                <td><div className="mini">{i.slides[0] && <Layers s={i.slides[0]} url={url} />}</div></td>
                <td>{String(i.idx).padStart(2, '0')}</td>
                <td><div style={{ display: 'grid', gap: 4 }}><NetTag n={i.network} /><TypeTag type={i.type} format={i.format} /></div></td>
                <td style={{ maxWidth: 420 }}><div style={{ fontWeight: 500 }}>{title(i)}</div><div className="note" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.caption}</div></td>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.date_iso)}<div className="note">{i.time}</div></td>
                <td>{isVertical(i.type) ? <label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={isAnimated(i)} onChange={(e) => toggleAnim(i, e.target.checked)} />Animé</label> : <span className="note">Image</span>}</td>
                <td>{scheduleBadge(i) ?? <Status s={i.status} />}</td>
                <td><div className="acts" style={{ flexWrap: 'nowrap' }}>{actions(i)}</div></td>
              </tr>
            ))}</tbody>
          </table></div></section>
        )}
      </main>
      {open && <ItemDetail item={open} url={url} onClose={() => setDetail(null)} onStudio={() => { setDetail(null); setStudio(open.id); }} />}
      {openStudio && <VideoStudio item={openStudio} url={url} onClose={() => setStudio(null)} />}
      {dialog}
      {del && <DeleteBatchDialog batch={b} noSummary onClose={() => setDel(false)} onDone={() => router.push(b.plan_id ? `/strategie/${b.plan_id}` : '/batchs')} />}
    </>
  );
}
