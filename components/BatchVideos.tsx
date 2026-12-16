'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard } from 'lucide-react';
import { Dialog, Ital, NetTag, TypeTag, useToast } from './ui';
import { isAnimated, loadLayers } from './media';
import { canEncode, defaultDuration, encodeMp4, saveVideo, type PresetId } from '@/lib/video';
import type { Item } from '@/lib/types';

type Url = (p?: string | null) => string | null;
type Row = { id: string; state: 'attente' | 'encours' | 'ok' | 'erreur' | 'annule'; pct: number; msg?: string };

/** Contenus animés prêts, avec leurs calques ; `all` = y compris ceux qui ont déjà une vidéo. */
export const videoTargets = (items: Item[], all = false) =>
  items.filter((i) => i.status === 'pret' && i.slides.length > 0 && isAnimated(i) && (all || !(i.videos ?? []).length));

/**
 * Génère d'un coup les vidéos des contenus animés du batch, dans le navigateur, sans rien télécharger :
 * chaque MP4 est rangé dans le studio, prêt pour la planification Buffer.
 */
export function BatchVideosButton({ items, url }: { items: Item[]; url: Url }) {
  const [open, setOpen] = useState(false);
  const missing = videoTargets(items).length;
  const any = videoTargets(items, true).length;
  if (!any) return null;
  return (
    <>
      <button type="button" className={missing ? 'pri' : ''} onClick={() => setOpen(true)} title={missing ? `${missing} vidéo(s) à générer` : 'Toutes les vidéos sont générées'}>
        <Clapperboard size={15} />{missing ? `Générer les vidéos (${missing})` : 'Vidéos'}
      </button>
      {open && <BatchVideos items={items} url={url} onClose={() => setOpen(false)} />}
    </>
  );
}

function BatchVideos({ items, url, onClose }: { items: Item[]; url: Url; onClose: () => void }) {
  const toast = useToast();
  const [redo, setRedo] = useState(false);
  const [style, setStyle] = useState<'item' | PresetId>('item');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [supported, setSupported] = useState<boolean | null>(null);
  const stop = useRef(false);
  const running = !!rows && rows.some((r) => r.state === 'attente' || r.state === 'encours');
  // Liste figée au lancement : les mises à jour en temps réel ne la font pas bouger pendant le travail.
  const targets = useMemo(() => videoTargets(items, redo), [items, redo]);
  const list = rows ? rows.map((r) => items.find((i) => i.id === r.id)).filter(Boolean) as Item[] : targets;

  useEffect(() => { canEncode(1080, 1920).then(setSupported).catch(() => setSupported(false)); }, []);
  useEffect(() => () => { stop.current = true; }, []);
  // Prévenir avant de fermer l'onglet pendant la génération.
  useEffect(() => {
    if (!running) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [running]);

  const set = (id: string, patch: Partial<Row>) => setRows((r) => r && r.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  async function run() {
    if (!targets.length) return;
    stop.current = false;
    const queue = targets.map((i) => i.id);
    setRows(queue.map((id) => ({ id, state: 'attente', pct: 0 })));
    let ok = 0, ko = 0;
    for (const id of queue) {
      const i = items.find((x) => x.id === id);
      if (!i) continue;
      if (stop.current) { set(id, { state: 'annule', msg: 'Arrêté' }); continue; }
      set(id, { state: 'encours', pct: 0, msg: 'Chargement des calques…' });
      try {
        const layers = await loadLayers(i.slides, url);
        const W = i.slides[0]?.w || 1080, H = i.slides[0]?.h || 1920;
        const preset: PresetId = style === 'item' ? ((i.preset as PresetId) || 'doux') : style;
        const D = defaultDuration(i);
        set(id, { msg: 'Encodage…' });
        const blob = await encodeMp4({ layers, W, H, preset, D, onProgress: (pct) => set(id, { pct }), stopped: () => stop.current });
        set(id, { msg: 'Envoi…', pct: 100 });
        await saveVideo(i, blob, preset, D);
        set(id, { state: 'ok', msg: `${(blob.size / 1048576).toFixed(1)} Mo · ${preset === 'dyn' ? 'Dynamique' : 'Doux'}` });
        ok++;
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        if (stop.current) set(id, { state: 'annule', msg: 'Arrêté' });
        else { set(id, { state: 'erreur', msg: /image/.test(m) ? 'Calques introuvables : regénère ce contenu.' : m }); ko++; }
      }
    }
    toast(stop.current ? `Arrêté : ${ok} vidéo(s) générée(s).` : `${ok} vidéo(s) prête(s) pour la publication${ko ? `, ${ko} en erreur` : ''}.`, 7000);
  }

  const done = rows?.filter((r) => r.state === 'ok').length ?? 0;
  return (
    <Dialog title="Générer les vidéos du batch" onClose={() => { if (running && !window.confirm('Arrêter la génération en cours ?')) return; stop.current = true; onClose(); }}>
      {!rows && <>
        <p style={{ margin: 0 }}>
          Les vidéos se fabriquent ici, dans ton navigateur, l’une après l’autre, puis sont rangées dans le studio : <b>rien n’est téléchargé sur ton ordinateur</b>.
          Elles servent ensuite directement à la planification Buffer.
        </p>
        {supported === false && <div className="errbox">Ce navigateur ne sait pas encoder le MP4 (H.264). Utilise Chrome, Edge ou un Safari récent.</div>}
        <div className="form">
          <label>Style d’animation
            <select value={style} onChange={(e) => setStyle(e.target.value as typeof style)}>
              <option value="item">Celui de chaque contenu (Doux par défaut)</option>
              <option value="doux">Doux pour tous : fondus lents, zoom léger</option>
              <option value="dyn">Dynamique pour tous : glissés, entrées rapides</option>
            </select>
          </label>
          <label className="row" style={{ gap: 8, alignSelf: 'end' }}><input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} />Refaire aussi celles déjà générées</label>
        </div>
        <p className="note" style={{ margin: 0 }}>Durée par écran : 3,5 s pour les reels et TikTok, 4 s pour les stories (réglable ensuite contenu par contenu dans le studio vidéo). Compte quelques secondes à une minute par vidéo ; <b>garde cet onglet ouvert et visible</b> pendant la génération.</p>
      </>}

      {list.length === 0 ? <p className="note" style={{ margin: 0 }}>Toutes les vidéos de ce batch sont déjà générées. Coche « Refaire aussi celles déjà générées » pour les refaire.</p> : (
        <ol className="vlist">
          {list.map((i) => {
            const r = rows?.find((x) => x.id === i.id);
            return (
              <li key={i.id} className={r?.state ?? ''}>
                <span className="vtags"><NetTag n={i.network} /><TypeTag type={i.type} format={i.format} /></span>
                <span className="vhook"><span className="note">n°{i.idx} · {i.slides.length} écran{i.slides.length > 1 ? 's' : ''}</span> <Ital text={i.hook || ''} /></span>
                <span className="vstate">
                  {!r ? (i.videos?.length ? <span className="note">déjà une vidéo</span> : null)
                    : r.state === 'encours' ? <><span className="vbar"><i style={{ width: `${r.pct}%` }} /></span><span className="note">{r.msg}</span></>
                    : r.state === 'ok' ? <span className="ok">✓ {r.msg}</span>
                    : r.state === 'erreur' ? <span className="errtxt">{r.msg}</span>
                    : r.state === 'annule' ? <span className="note">Arrêté</span>
                    : <span className="note">En attente</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="acts">
        {!rows && <button type="button" className="pri" disabled={!targets.length || supported === false} onClick={run}>Générer {targets.length} vidéo{targets.length > 1 ? 's' : ''}</button>}
        {running && <><span className="note" role="status">{done} / {rows!.length} prête{done > 1 ? 's' : ''}</span><button type="button" onClick={() => { stop.current = true; }}>Arrêter après la vidéo en cours</button></>}
        {rows && !running && <>
          <span className="note" role="status">{done} / {rows.length} prête{done > 1 ? 's' : ''}</span>
          {rows.some((r) => r.state === 'erreur' || r.state === 'annule') && <button type="button" onClick={() => setRows(null)}>Relancer les restantes</button>}
          <button type="button" className="pri" onClick={onClose}>Fermer</button>
        </>}
      </div>
    </Dialog>
  );
}
