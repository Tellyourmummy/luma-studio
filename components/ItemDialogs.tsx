'use client';
import { useEffect, useRef, useState } from 'react';
import { Dialog, Ital, NetTag, Status, TypeTag, useToast } from './ui';
import { Layers, download, isAnimated, itemFolder, itemImages, loadLayers, slidePng } from './media';
import { PRESETS, animFrame, animTotal, type Layer } from '@/lib/anim';
import { encodeMp4, saveVideo, defaultDuration } from '@/lib/video';
import { fmtDate, isHttps, isVertical, plain } from '@/lib/constants';
import { supabase } from '@/lib/supabase/client';
import { reviewError, reviewState, unvalidateItem, validateItem } from '@/lib/review';
import type { Item, Missing } from '@/lib/types';
import { useLaunch } from './Launch';
import { CaptionEditor } from './CaptionEditor';
import { ScheduleButton, SchedulePanel, useSchedule } from './Schedule';

type Url = (p?: string | null) => string | null;

export function ItemDetail({ item: i, url, onClose, onStudio }: { item: Item; url: Url; onClose: () => void; onStudio: () => void }) {
  const toast = useToast();
  const [rev, setRev] = useState(i.revision ?? '');
  const v = isVertical(i.type);
  const { launch, dialog } = useLaunch();
  const sched = useSchedule(i, url, onStudio);
  const [sending, setSending] = useState(false);
  async function setAnimated(on: boolean) {
    const { error } = await supabase().from('items').update({ animated: on }).eq('id', i.id);
    toast(error ? 'Enregistrement impossible : ' + error.message : on ? 'Marqué comme animé.' : 'Marqué comme image fixe.');
  }
  const review = reviewState(i);
  async function setValidated(on: boolean) {
    setSending(true);
    try {
      const done = on ? await validateItem(i.id, i.updated_at) : await unvalidateItem(i.id);
      toast(!done ? 'Ce contenu vient de changer : regarde-le à nouveau.' : on ? 'Contenu validé.' : 'Validation retirée : le contenu est de nouveau à valider.');
    } catch (e) { toast('Enregistrement impossible : ' + reviewError((e as Error).message)); }
    setSending(false);
  }
  /** La fiche reste ouverte : le statut s'y met à jour, et le post peut être programmé dès que le nouveau visuel est prêt. */
  async function sendRevision(andLaunch: boolean) {
    if (!rev.trim()) return toast('Écris d’abord la modification à faire.');
    setSending(true);
    const { error } = await supabase().from('items').update({ revision: rev.trim(), status: 'a_reprendre' }).eq('id', i.id);
    if (error) toast('Enregistrement impossible : ' + error.message);
    else if (andLaunch) await launch({ kind: 'batch', mode: 'batch', targets: [i.batch_id] });
    else toast('Modification enregistrée. Lance la génération pour l’appliquer.');
    setSending(false);
  }
  return (<>
    <Dialog title={<>{i.hook ? <Ital text={i.hook} /> : plain(i.caption).slice(0, 60)} <span className="note" style={{ fontWeight: 400 }}>n°{i.idx}</span></>} onClose={sched.open ? () => {} : onClose} extra={<>{sched.badge ?? <Status s={i.status} />}<ScheduleButton s={sched} /></>}>
      {sched.alert}
      <div className="acts">
        <NetTag n={i.network} /><TypeTag type={i.type} format={i.format} />
        {(i.date_iso || i.time) && <span className="chip">{fmtDate(i.date_iso)}{i.time ? ` · ${i.time}` : ''}</span>}
        {i.rubrique && <span className="chip">{i.rubrique}</span>}
        {v && <label className="row" style={{ marginLeft: 'auto' }}><input type="checkbox" defaultChecked={isAnimated(i)} onChange={(e) => setAnimated(e.target.checked)} />Contenu animé (vidéo)</label>}
      </div>
      {i.slides.length > 0 && (
        <div className="slides">
          {i.slides.map((s, k) => (
            <figure key={k}>
              <div className={`thumb ${v ? 'v' : ''} ${i.type === 'pin' ? 'pin' : ''}`} style={i.type === 'pin' ? { aspectRatio: '2/3' } : v ? { aspectRatio: '9/16' } : undefined}><Layers s={s} url={url} /></div>
              <button type="button" className="sm" onClick={async () => download(`${itemFolder(i)}-slide-${k + 1}.png`, await slidePng(s))}>Slide {k + 1} · PNG</button>
            </figure>
          ))}
        </div>
      )}
      <div className="acts">
        {review === 'a_valider' && <button type="button" className="pri" disabled={sending} onClick={() => setValidated(true)}>Valider</button>}
        {review === 'valide' && <button type="button" disabled={sending} onClick={() => setValidated(false)}>Retirer la validation</button>}
        {isHttps(i.figma_url) && <a className="btn" href={i.figma_url} target="_blank" rel="noopener noreferrer">Ouvrir dans Figma ↗</a>}
        {i.status === 'pret' && <button type="button" onClick={() => itemImages(i)}>Images (PNG/ZIP)</button>}
        {i.status === 'pret' && v && <button className="pri" type="button" onClick={onStudio}>Studio vidéo</button>}
        {i.videos.map((x, k) => url(x.path) && (
          <button key={x.path} type="button" onClick={async () => download(`${itemFolder(i)}-${k + 1}.mp4`, await (await fetch(url(x.path)!)).blob())}>Vidéo {k + 1} ({x.preset}) · MP4</button>
        ))}
      </div>
      {(i.rubrique || i.decisions.length > 0) && <div><h3 style={{ fontSize: 18, marginBottom: 8 }}>Choix de Claude</h3><div className="pre">{[i.rubrique ? `Rubrique : ${i.rubrique}` : '', ...i.decisions].filter(Boolean).join('\n')}</div></div>}
      {(i.missing ?? []).some((m) => !m.integrated_at) && <MissingPanel item={i} url={url} onDone={onClose} />}
      {i.error && <div className="errbox">{i.error}</div>}
      <CaptionEditor network={i.network} type={i.type} hook={i.hook} caption={i.caption} pinTitle={i.pin_title} itemId={i.id} proposalId={i.proposal_id} bufferStatus={i.buffer_status} onDraft={sched.setDraft} onSaved={sched.captionSaved} />
      <SchedulePanel s={sched} />
      {i.notes && <p className="note" style={{ margin: 0 }}>Consignes : {i.notes}</p>}
      <form onSubmit={(e) => { e.preventDefault(); sendRevision(true); }} style={{ display: 'grid', gap: 10 }}>
        <label>Demander une modification à Claude<textarea value={rev} onChange={(e) => setRev(e.target.value)} placeholder="Ex. : couverture plus sombre, remplacer la photo de la slide 3, titre plus court…" /></label>
        <div className="acts"><button className="dark" type="submit" disabled={sending}>Renvoyer et lancer la génération</button><button type="button" disabled={sending} onClick={() => sendRevision(false)}>Renvoyer sans lancer</button></div>
      </form>
      {dialog}
    </Dialog>
    {sched.dialog}
  </>
  );
}

export function VideoStudio({ item: i, url, onClose }: { item: Item; url: Url; onClose: () => void }) {
  const toast = useToast();
  const cv = useRef<HTMLCanvasElement>(null);
  const [L, setL] = useState<Layer[] | null>(null);
  const [preset, setPreset] = useState<'doux' | 'dyn'>((i.preset as 'doux' | 'dyn') || 'doux');
  const [D, setD] = useState(defaultDuration(i));
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [msg, setMsg] = useState('Chargement des calques…');
  const [pct, setPct] = useState<number | null>(null);
  const W = i.slides[0]?.w || 1080, H = i.slides[0]?.h || 1920;
  const st = useRef({ playing: false, t0: 0, t: 0, stop: false, exporting: false });

  useEffect(() => {
    loadLayers(i.slides, url).then((l) => { setL(l); setMsg(`${i.slides.length} écran(s). L’export se fait dans ton navigateur, en ${W}×${H}.`); }).catch(() => setMsg('Calques introuvables : relance la génération de cet item.'));
    return () => { st.current.stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!L || !cv.current) return;
    const ctx = cv.current.getContext('2d')!;
    let raf = 0;
    const tick = (now: number) => {
      if (st.current.stop) return;
      const total = animTotal(L.length, D);
      if (st.current.playing) { st.current.t = ((now - st.current.t0) / 1000) % total; setT(st.current.t); }
      if (!st.current.exporting) animFrame(ctx, L, W, H, st.current.t, PRESETS[preset], D);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [L, preset, D, W, H]);

  const total = L ? animTotal(L.length, D) : 1;
  function toggle() { st.current.playing = !st.current.playing; st.current.t0 = performance.now() - st.current.t * 1000; setPlaying(st.current.playing); }

  async function exportMp4() {
    if (!L || !cv.current) return;
    st.current.playing = false; setPlaying(false); st.current.exporting = true;
    try {
      const out = await encodeMp4({ layers: L, W, H, preset, D, canvas: cv.current, onProgress: setPct, stopped: () => st.current.stop });
      setMsg(`Vidéo prête (${(out.size / 1048576).toFixed(1)} Mo).`);
      download(`${itemFolder(i)}-${preset}.mp4`, out);
      try {
        await saveVideo(i, out, preset, D);
        setMsg((m) => m + ' Copie gardée dans l’item : elle sert d’aperçu dans la grille et pour la publication.');
      } catch { /* le téléchargement a quand même eu lieu */ }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
      toast('Export interrompu.');
    }
    st.current.exporting = false;
  }

  return (
    <Dialog title={<>Studio vidéo <span className="note" style={{ fontWeight: 400 }}>n°{i.idx}</span></>} onClose={onClose}>
      <div className="studio">
        <div className="stage"><canvas ref={cv} width={W} height={H} /></div>
        <div style={{ display: 'grid', gap: 14 }}>
          <label>Style d’animation<select value={preset} onChange={(e) => setPreset(e.target.value as 'doux' | 'dyn')}><option value="doux">Doux : fondus lents, zoom léger</option><option value="dyn">Dynamique : glissés, entrées rapides</option></select></label>
          <label>Durée par écran : <b>{D} s</b><input type="range" min={2} max={8} step={0.5} value={D} onChange={(e) => setD(+e.target.value)} /></label>
          <label>Lecture<input type="range" min={0} max={1000} value={Math.round((t / total) * 1000)} onChange={(e) => { st.current.t = (+e.target.value / 1000) * total; st.current.t0 = performance.now() - st.current.t * 1000; setT(st.current.t); }} /></label>
          <div className="acts"><button type="button" onClick={toggle} disabled={!L}>{playing ? 'Pause' : 'Lecture'}</button><button type="button" className="pri" onClick={exportMp4} disabled={!L || pct !== null && pct < 100}>Exporter en MP4</button></div>
          {pct !== null && <div className="vbar"><i style={{ width: `${pct}%` }} /></div>}
          <p className="note">{msg}</p>
        </div>
      </div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ visuels à fournir
const KIND: Record<Missing['kind'], string> = { livre: 'Livre', produit: 'Produit', logo: 'Logo', capture: 'Capture', photo: 'Photo', autre: 'Visuel' };
const INFO_LABEL: Record<string, string> = { titre: 'Titre', auteur: 'Auteur·rice', editeur: 'Éditeur', annee: 'Année', isbn: 'ISBN', marque: 'Marque', lien: 'Lien' };
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];
const MAX = 15 * 1024 * 1024;

/** Ce que Claude attend de l'équipe pour finir la créa, avec dépôt du fichier et renvoi en génération. */
export function MissingPanel({ item: i, url, onDone }: { item: Item; url: Url; onDone: () => void }) {
  const toast = useToast();
  const { launch, dialog } = useLaunch();
  const [list, setList] = useState<Missing[]>(i.missing ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  useEffect(() => setList(i.missing ?? []), [i.missing]);
  const todo = list.filter((m) => !m.integrated_at);
  const allThere = todo.length > 0 && todo.every((m) => m.file);

  async function save(next: Missing[]) {
    const { error } = await supabase().from('items').update({ missing: next }).eq('id', i.id);
    if (error) throw new Error(error.message);
    setList(next);
  }
  async function upload(m: Missing, f: File | undefined) {
    if (!f) return;
    if (!ACCEPT.includes(f.type)) return toast('Format accepté : JPEG, PNG ou WebP.');
    if (f.size > MAX) return toast('Fichier trop lourd (15 Mo maximum).');
    setBusy(m.id);
    try {
      const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `missing/${i.id}/${m.id}-${Date.now()}.${ext}`;
      const { error } = await supabase().storage.from('media').upload(path, f, { upsert: true, contentType: f.type });
      if (error) throw new Error(error.message);
      const { data: auth } = await supabase().auth.getUser();
      await save(list.map((x) => (x.id === m.id ? { ...x, file: path, uploaded_at: new Date().toISOString(), uploaded_by: auth.user?.id ?? null } : x)));
      setLocal((o) => ({ ...o, [m.id]: URL.createObjectURL(f) }));
      toast('Visuel déposé.');
    } catch (e) { toast('Dépôt impossible : ' + (e as Error).message); }
    setBusy(null);
  }
  async function send(andLaunch: boolean) {
    setBusy('send');
    const revision = `Intégrer ${todo.length > 1 ? 'les visuels fournis' : 'le visuel fourni'} par l’équipe : ${todo.map((m) => `${m.label}${m.slide ? ` (slide ${m.slide})` : ''}`).join(' ; ')}.`;
    const { error } = await supabase().from('items').update({ status: 'a_reprendre', revision, error: null }).eq('id', i.id);
    setBusy(null);
    if (error) return toast('Enregistrement impossible : ' + error.message);
    if (andLaunch) await launch({ kind: 'batch', mode: 'batch', targets: [i.batch_id] });
    else toast('Envoyé à Claude : lance la génération du batch pour l’intégrer.');
    onDone();
  }

  return (
    <section className="missing" aria-label="Visuels à fournir">
      <h3>Visuel{todo.length > 1 ? 's' : ''} à fournir</h3>
      <p className="note" style={{ margin: 0 }}>Claude ne peut pas inventer ce visuel : dépose le fichier, il l’intégrera à la place de l’emplacement réservé.</p>
      {todo.map((m) => {
        const src = local[m.id] ?? (m.file ? url(m.file) : null);
        const infos = Object.entries(m.infos ?? {}).filter(([, v]) => v);
        return (
          <div key={m.id} className="misscard">
            <div className="missinfo">
              <div className="acts" style={{ gap: 6 }}><span className="chip">{KIND[m.kind] ?? 'Visuel'}</span><b>{m.label}</b>{m.slide ? <span className="note">slide {m.slide}</span> : null}</div>
              {infos.length > 0 && <dl>{infos.map(([k, v]) => <div key={k}><dt>{INFO_LABEL[k] ?? k}</dt><dd>{v}</dd></div>)}</dl>}
              {m.consignes && <p className="note" style={{ margin: 0 }}>{m.consignes}</p>}
            </div>
            <label className={`missdrop${src ? ' has' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); upload(m, e.dataTransfer.files?.[0]); }}>
              {src ? <img src={src} alt={`Visuel déposé : ${m.label}`} /> : <span>{busy === m.id ? 'Envoi…' : <>Glisse le fichier ici<br /><u>ou choisis-le</u></>}</span>}
              <input type="file" accept={ACCEPT.join(',')} className="vh" onChange={(e) => upload(m, e.target.files?.[0])} disabled={busy === m.id} />
              {src && <em>Remplacer</em>}
            </label>
          </div>
        );
      })}
      <div className="acts">
        <button type="button" className="pri" disabled={!allThere || !!busy} onClick={() => send(true)}>Envoyer à Claude et lancer la génération</button>
        <button type="button" disabled={!allThere || !!busy} onClick={() => send(false)}>Envoyer sans lancer</button>
        {!allThere && <span className="note">Dépose {todo.length > 1 ? 'tous les visuels' : 'le visuel'} pour continuer.</span>}
      </div>
      {dialog}
    </section>
  );
}
