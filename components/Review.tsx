'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pause, Play, SkipForward, Undo2, X } from 'lucide-react';
import { Ital, NetTag, Seg, TypeTag, useToast } from './ui';
import { CaptionEditor, saveCaption, type CaptionDraft } from './CaptionEditor';
import { useLaunch } from './Launch';
import { isAnimated, loadLayers } from './media';
import { PRESETS, animFrame, animTotal, type Layer } from '@/lib/anim';
import { fmtDate, inCalendar, isVideoType, plain } from '@/lib/constants';
import { useLive, useSignedUrls } from '@/lib/hooks';
import { fetchItem, refuseItem, reviewState, undoRefuse, unvalidateItem, validateItem } from '@/lib/review';
import { lastVideo, visualsChangedAt } from '@/lib/schedule';
import { defaultDuration } from '@/lib/video';
import type { Batch, Item, Settings, Slide } from '@/lib/types';

type Url = (p?: string | null) => string | null;
type Decision = 'ok' | 'no';
type Entry = { item: Item; decision: Decision };

const REASONS = ['Photo à changer', 'Texte à raccourcir', 'Texte peu lisible', 'Couleurs à revoir', 'Légende à revoir'];
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const slidesOf = (i: Item) => (i.type === 'pin' ? i.slides.slice(0, 1) : i.slides);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Vidéo à montrer : le dernier MP4, sauf si les visuels ont changé depuis (l'animation est alors rejouée à partir des visuels actuels). */
function videoOf(i: Item, changedAt: number | null) {
  const v = lastVideo(i);
  return v && !(v.created_at && changedAt && changedAt > Date.parse(v.created_at)) ? v : undefined;
}

/* ------------------------------------------------------------ mode validation (plein écran) */
export function ReviewMode({ batchId, onExit }: { batchId: string | null; onExit: () => void }) {
  const toast = useToast();
  const { launch, dialog } = useLaunch();
  const { rows, loading, error, setRows } = useLive<Item>('items', batchId ? { eq: ['batch_id', batchId] } : {});
  const { rows: batches } = useLive<Batch>('batches');
  const { rows: settings, loading: settingsLoading } = useLive<Settings>('settings');
  const [cursor, setCursor] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const [history, setHistory] = useState<Entry[]>([]);
  const [launched, setLaunched] = useState<string[]>([]);
  const [ended, setEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(new Map<string, Promise<void>>());
  const lost = useRef(new Map<string, string>()); // commentaire d'un refus non enregistré, à remettre dans le champ

  const list = useMemo(() => rows
    .filter((i) => batchId || inCalendar(i.month, settings[0]))
    .sort((a, b) => `${a.date_iso ?? '9'} ${a.time ?? ''}`.localeCompare(`${b.date_iso ?? '9'} ${b.time ?? ''}`) || a.idx - b.idx), [rows, settings, batchId]);
  const open = (i: Item) => reviewState(i) === 'a_valider' && !decisions[i.id];
  const todo = (i: Item) => open(i) && !skipped.includes(i.id);

  // Contenu affiché : celui du curseur s'il attend toujours, sinon le suivant (puis on reprend au début).
  const at = list.findIndex((i) => i.id === cursor);
  const after = [...list.slice(Math.max(at, 0)), ...list.slice(0, Math.max(at, 0))].filter(todo);
  const current = ended ? null : after[0] ?? null;
  const currentId = current?.id ?? null;
  useEffect(() => { if (currentId) setCursor(currentId); }, [currentId]);

  // Contenu affiché + les deux suivants : liens, fraîcheur des visuels et préchargement, pour un passage instantané.
  const near = ended ? [] : after.slice(0, 3);
  const url = useSignedUrls(near.flatMap((i) => [...i.slides.flatMap((s) => [s.bg, s.fg]), lastVideo(i)?.path]));
  const [changed, setChanged] = useState<Record<string, number | null>>({});
  const nearKey = near.map((i) => `${i.id}@${i.updated_at ?? ''}`).join('|');
  const checked = useRef(new Set<string>());
  useEffect(() => {
    for (const i of near) {
      const k = `${i.id}@${i.updated_at ?? ''}`;
      if (checked.current.has(k)) continue;
      checked.current.add(k);
      visualsChangedAt(i).catch(() => null).then((t) => setChanged((c) => ({ ...c, [i.id]: t })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearKey]);

  const store = useCallback((i: Item | null) => { if (i) setRows((l) => l.map((x) => (x.id === i.id ? i : x))); }, [setRows]);
  const drop = (id: string) => {
    setDecisions((d) => { const n = { ...d }; delete n[id]; return n; });
    setHistory((h) => h.filter((x) => x.item.id !== id));
  };

  /** Passe tout de suite au suivant ; l'enregistrement se fait derrière, et le contenu revient dans la file s'il échoue. */
  function decide(item: Item, decision: Decision, comment: string, draft: CaptionDraft | null) {
    setDecisions((d) => ({ ...d, [item.id]: decision }));
    setHistory((h) => [...h, { item, decision }]);
    const run = async () => {
      try {
        let seen = item.updated_at;
        if (draft) {
          await saveCaption({ itemId: item.id, proposalId: item.proposal_id, ...draft });
          seen = (await fetchItem(item.id))?.updated_at;
        }
        const done = decision === 'ok' ? await validateItem(item.id, seen) : await refuseItem(item.id, comment, seen);
        if (!done) {
          store(await fetchItem(item.id));
          throw new Error('ce contenu a changé entre-temps, il repasse dans la file.');
        }
        lost.current.delete(item.id);
        store(done);
      } catch (e) {
        if (comment) lost.current.set(item.id, comment);
        drop(item.id);
        toast(`« ${plain(item.hook).slice(0, 40) || `n°${item.idx}`} » pas enregistré : ${errText(e)}`, 7000);
      }
    };
    saving.current.set(item.id, run());
  }
  async function undo() {
    const last = history.at(-1);
    if (!last || busy) return;
    setBusy(true);
    try {
      await saving.current.get(last.item.id);
      const back = last.decision === 'ok' ? await unvalidateItem(last.item.id) : await undoRefuse(last.item);
      if (!back) throw new Error('Claude a déjà commencé la correction, ou le contenu a changé.');
      store(last.item.review_note && !back.review_note ? { ...back, review_note: last.item.review_note } : back);
      drop(last.item.id);
      setCursor(last.item.id);
      setEnded(false);
      toast('Décision annulée.');
    } catch (e) { toast('Annulation impossible : ' + errText(e), 6000); }
    setBusy(false);
  }
  const refused = history.filter((h) => h.decision === 'no');
  const toLaunch = [...new Set(refused.filter((h) => !launched.includes(h.item.id)).map((h) => h.item.batch_id))];
  async function launchFixes() {
    setBusy(true);
    await Promise.all(saving.current.values());
    const ids = refused.map((h) => h.item.id);
    if (await launch({ kind: 'batch', mode: 'batch', targets: toLaunch })) setLaunched((l) => [...l, ...ids]);
    setBusy(false);
  }
  /** Sortie : s'il y a eu des décisions, on passe par le bilan (corrections à lancer). */
  const finish = () => (history.length && !ended ? setEnded(true) : onExit());

  const done = history.length;
  const left = list.filter(open).length;
  const title = batchId ? batches.find((b) => b.id === batchId)?.name ?? 'Batch' : 'Tous les batchs';
  const okCount = done - refused.length;

  return (
    <div className="rv" role="region" aria-label="Mode validation">
      <header className="rvtop">
        <button type="button" className="sm" onClick={finish}><X size={15} />{current ? 'Terminer' : 'Fermer'}</button>
        <div className="rvtitle"><h1>Mode validation</h1><span className="note">{title}</span></div>
        <div className="rvprog" role="img" aria-label={`${done} contenu(s) vu(s), ${left} à valider`}>
          <span className="note">{current ? `${done + 1} / ${done + left}` : `${done} vu${done > 1 ? 's' : ''}`}</span>
          <span className="pbar"><span style={{ width: `${done + left ? (done / (done + left)) * 100 : 100}%` }} /></span>
        </div>
        <button type="button" className="sm" onClick={undo} disabled={!history.length || busy} title="Annuler la dernière décision (Z)"><Undo2 size={15} />Annuler</button>
      </header>

      {current ? (
        <ReviewItem key={current.id} item={current} url={url} changedAt={changed[current.id]} batchName={batchId ? null : batches.find((b) => b.id === current.batch_id)?.name ?? null}
          initialComment={lost.current.get(current.id) ?? ''} onDecide={decide} onSkip={() => setSkipped((s) => [...s, current.id])} onUndo={undo} onExit={finish} onSaved={() => fetchItem(current.id).then(store, () => {})} />
      ) : loading || settingsLoading ? <p className="empty">Chargement des contenus…</p> : (
        <main className="rvend">
          <div className="rvendbox">
            {error && <div className="errbox" role="alert">Lecture des contenus impossible : {error}</div>}
            <h2>{left ? 'Pause dans la validation' : done ? 'Tout est vu' : 'Rien à valider'}</h2>
            <p>{done ? <><b>{okCount}</b> validé{okCount > 1 ? 's' : ''} · <b>{refused.length}</b> refusé{refused.length > 1 ? 's' : ''}{left ? <> · <b>{left}</b> encore à valider</> : null}</> : left ? <><b>{left}</b> encore à valider</> : 'Tous les contenus prêts sont déjà validés ou programmés.'}</p>
            {refused.length > 0 && (
              <ul>{refused.map((h) => <li key={h.item.id}><NetTag n={h.item.network} /> <Ital text={h.item.hook || `n°${h.item.idx}`} /></li>)}</ul>
            )}
            {toLaunch.length > 0 && <p className="note">Claude corrige les contenus refusés d’après tes commentaires. Les nouvelles versions reviendront « À valider ».</p>}
            <div className="acts">
              {toLaunch.length > 0 && <button type="button" className="pri" disabled={busy} onClick={launchFixes}>{busy ? 'Lancement…' : 'Lancer les corrections'}</button>}
              {left > 0 && <button type="button" className={toLaunch.length ? '' : 'pri'} onClick={() => { setSkipped([]); setEnded(false); }}>Reprendre ({left})</button>}
              <button type="button" onClick={onExit}>{batchId ? 'Retour au batch' : 'Retour aux batchs'}</button>
            </div>
          </div>
        </main>
      )}
      <div hidden aria-hidden="true">{near.slice(1).map((i) => <Preload key={i.id} item={i} url={url} changedAt={changed[i.id]} />)}</div>
      {dialog}
    </div>
  );
}

function Preload({ item: i, url, changedAt }: { item: Item; url: Url; changedAt?: number | null }) {
  const v = changedAt === undefined ? undefined : videoOf(i, changedAt);
  if (changedAt === undefined) return null;
  if (isAnimated(i) && v) return url(v.path) ? <video src={url(v.path)!} preload="auto" muted /> : null;
  return <>{slidesOf(i).flatMap((s) => [s.bg, s.fg]).map((p) => p && url(p) && <img key={p} src={url(p)!} alt="" />)}</>;
}

/* ------------------------------------------------------------ un contenu */
function ReviewItem({ item: i, url, changedAt, batchName, initialComment, onDecide, onSkip, onUndo, onExit, onSaved }: {
  item: Item; url: Url; changedAt?: number | null; batchName: string | null; initialComment: string;
  onDecide: (i: Item, d: Decision, comment: string, draft: CaptionDraft | null) => void; onSkip: () => void; onUndo: () => void; onExit: () => void; onSaved: () => void;
}) {
  const slides = slidesOf(i);
  const animated = isAnimated(i) && slides.length > 0;
  const video = changedAt === undefined ? undefined : videoOf(i, changedAt);
  const [view, setView] = useState<'anim' | 'ecrans'>(animated || (isVideoType(i.type) && !!i.videos.length) ? 'anim' : 'ecrans');
  const [k, setK] = useState(0);
  const [badVideo, setBadVideo] = useState(false);
  const [refusing, setRefusing] = useState(!!initialComment);
  const [comment, setComment] = useState(initialComment);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CaptionDraft | null>(null);
  const shownAt = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => { shownAt.current = performance.now(); }, []);
  useEffect(() => { if (refusing) field.current?.focus(); }, [refusing]);

  const playing = view === 'anim';
  // On ne décide pas sur un écran vide : les visuels actuels doivent être chargés.
  const ready = changedAt !== undefined && (playing && video && !badVideo ? !!url(video.path) : slides.length > 0 && slides.every((s) => url(s.bg) && (!s.fg || url(s.fg))));
  // Un double-clic (ou une touche répétée) ne doit pas valider le contenu suivant sans qu'il ait été vu.
  const tooSoon = () => performance.now() - shownAt.current < 400;
  const validate = () => { if (ready && !tooSoon()) onDecide(i, 'ok', '', draft); };
  const refuse = () => { if (comment.trim()) onDecide(i, 'no', comment.trim(), draft); else field.current?.focus(); };
  const skip = () => { if (!tooSoon()) onSkip(); };
  const go = (n: number) => setK(Math.min(Math.max(n, 0), slides.length - 1));
  const addReason = (r: string) => {
    const where = !playing && slides.length > 1 && !r.startsWith('Légende') ? `Slide ${k + 1} : ${r.toLowerCase()}` : r;
    setComment((c) => (c.trim() ? `${c.trimEnd()}\n${where}` : where));
    field.current?.focus();
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.ov')) return;
      const el = e.target as HTMLElement;
      const typing = !!el.closest?.('input,textarea,select,[contenteditable]');
      if (e.key === 'Escape') { if (refusing) setRefusing(false); else if (editing) { if (!draft) setEditing(false); } else if (!typing) onExit(); return; }
      if (typing) return;
      const key = e.key.toLowerCase();
      if (key === 'v') validate();
      else if (key === 'r') setRefusing(true);
      else if (key === 'p') skip();
      else if (key === 'z') onUndo();
      else if (key === 'arrowright' && !playing) go(k + 1);
      else if (key === 'arrowleft' && !playing) go(k - 1);
      else if (key === ' ' && playing && !el.closest?.('button,a,video')) stage.current?.querySelector<HTMLButtonElement>('.rvplay')?.click();
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);

  const pin = i.type === 'pin', story = i.type === 'story';
  return (<>
    <main className="rvmain">
      <section className="rvstage" ref={stage} aria-label="Visuel">
        {animated && <div className="rvview"><Seg label="Vue" value={view} onChange={setView} options={[['anim', 'Vidéo'], ['ecrans', slides.length > 1 ? `Écrans (${slides.length})` : 'Image fixe']]} /></div>}
        {changedAt === undefined ? <p className="empty">Chargement du visuel…</p>
          : playing ? (video && !badVideo ? (url(video.path) && <Mp4 src={url(video.path)!} onError={() => setBadVideo(true)} />)
            : <Anim item={i} slides={slides} url={url} />)
          : <Deck slides={slides} url={url} k={k} go={go} />}
        {playing && changedAt !== undefined && (!video || badVideo) && <span className="note rvhint">{isVideoType(i.type) ? 'Aperçu animé : la vidéo finale reste à générer dans le batch.' : 'Aperçu animé.'}</span>}
      </section>

      <aside className="rvside" aria-label="Publication">
        <div className="acts" style={{ gap: 6 }}>
          <NetTag n={i.network} /><TypeTag type={i.type} format={i.format} />
          {(i.date_iso || i.time) && <span className="chip">{fmtDate(i.date_iso)}{i.time ? ` · ${i.time}` : ''}</span>}
          {batchName && <span className="chip">{batchName} · n°{i.idx}</span>}
        </div>
        {i.review_note && <div className="genbox"><b>Nouvelle version.</b> Demande précédente : <span style={{ whiteSpace: 'pre-wrap' }}>{i.review_note}</span></div>}
        {editing ? (
          <CaptionEditor network={i.network} type={i.type} hook={i.hook} caption={i.caption} pinTitle={i.pin_title} itemId={i.id} proposalId={i.proposal_id} bufferStatus={i.buffer_status} onDraft={setDraft} onSaved={onSaved} />
        ) : (<>
          {pin && <div><h2>Titre de l’épingle</h2><p className="rvcap"><b>{i.pin_title || plain(i.hook) || 'Sans titre'}</b></p></div>}
          <div>
            <h2>{pin ? 'Description' : story ? 'Brief de la story (non publié)' : 'Légende'}</h2>
            <p className="rvcap">{i.caption?.trim() || <span className="note">Sans légende</span>}</p>
          </div>
          <button type="button" className="sm rvedit" onClick={() => setEditing(true)}>{pin ? 'Corriger le texte' : story ? 'Corriger le brief' : 'Corriger la légende'}</button>
        </>)}
        {i.notes && <details className="help"><summary>Consignes données à Claude</summary><p style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{i.notes}</p></details>}
      </aside>
    </main>

    <footer className="rvbar">
      {refusing ? (
        <form className="rvrefuse" onSubmit={(e) => { e.preventDefault(); refuse(); }}>
          <div className="acts" aria-label="Raisons fréquentes" role="group">{REASONS.map((r) => <button key={r} type="button" className="sm" onClick={() => addReason(r)}>{r}</button>)}</div>
          <label><span className="vh">Ce qu’il faut changer</span>
            <textarea ref={field} value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder="Qu’est-ce qu’il faut changer ? (Entrée pour envoyer, Maj + Entrée pour aller à la ligne)"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!e.repeat) refuse(); } }} /></label>
          <div className="acts">
            <button type="submit" className="rvno" disabled={!comment.trim()}>Refuser et passer au suivant</button>
            <button type="button" onClick={() => setRefusing(false)}>Retour</button>
          </div>
        </form>
      ) : (
        <div className="rvacts">
          <button type="button" onClick={skip} title="Passer sans décider (P)"><SkipForward size={16} />Passer<kbd>P</kbd></button>
          <button type="button" className="rvno" onClick={() => setRefusing(true)}><X size={18} />Refuser<kbd>R</kbd></button>
          <button type="button" className="rvok" disabled={!ready} onClick={validate}><Check size={18} />{draft ? 'Enregistrer et valider' : 'Valider'}<kbd>V</kbd></button>
        </div>
      )}
    </footer>
  </>);
}

/* ------------------------------------------------------------ visuels */
/** Écrans côte à côte : on glisse au doigt, avec les flèches ou les vignettes. */
function Deck({ slides, url, k, go }: { slides: Slide[]; url: Url; k: number; go: (n: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const target = useRef<number | null>(null);
  useEffect(() => {
    const t = track.current;
    if (!t || Math.round(t.scrollLeft / t.clientWidth) === k) return;
    target.current = k;
    t.scrollTo({ left: k * t.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [k]);
  function onScroll() {
    const t = track.current!;
    const n = Math.round(t.scrollLeft / t.clientWidth);
    // Pendant un défilement lancé par les flèches, les écrans traversés ne comptent pas.
    if (target.current !== null) { if (Math.abs(t.scrollLeft - target.current * t.clientWidth) < 2) target.current = null; return; }
    if (n !== k) go(n);
  }
  if (!slides.length) return <p className="empty">Aucun visuel pour ce contenu.</p>;
  const many = slides.length > 1;
  return (
    <div className="rvdeck">
      <div className="rvtrack" ref={track} onScroll={onScroll} onPointerDown={() => { target.current = null; }} onWheel={() => { target.current = null; }}>
        {slides.map((s, n) => (
          <div key={n} className="rvpage" aria-hidden={n !== k}><div className="rvframe" role="img" aria-label={many ? `Slide ${n + 1} sur ${slides.length}` : 'Visuel'} style={{ aspectRatio: `${s.w || 1080}/${s.h || 1350}` }}><Pic s={s} url={url} /></div></div>
        ))}
      </div>
      {many && <>
        <button type="button" className="rvarrow l" aria-label="Slide précédente" disabled={k === 0} onClick={() => go(k - 1)}><ChevronLeft size={20} /></button>
        <button type="button" className="rvarrow r" aria-label="Slide suivante" disabled={k === slides.length - 1} onClick={() => go(k + 1)}><ChevronRight size={20} /></button>
        <div className="rvthumbs">{slides.map((s, n) => <button key={n} type="button" aria-label={`Slide ${n + 1}`} aria-current={n === k} onClick={() => go(n)} style={{ aspectRatio: `${s.w || 1080}/${s.h || 1350}` }}><Pic s={s} url={url} /></button>)}</div>
      </>}
    </div>
  );
}
function Pic({ s, url }: { s: Slide; url: Url }) {
  const bg = url(s.bg), fg = url(s.fg);
  return <>{bg && <img alt="" src={bg} />}{fg && <img alt="" src={fg} />}</>;
}

/** MP4 du studio vidéo (sans son) : lecture automatique en boucle. */
function Mp4({ src, onError }: { src: string; onError: () => void }) {
  const [still] = useState(reducedMotion);
  return <video className="rvvideo" src={src} autoPlay={!still} muted loop playsInline controls onError={onError} aria-label="Vidéo du contenu" />;
}

/** Animation rejouée depuis les calques quand le MP4 n'existe pas encore : même rendu que le studio vidéo. */
function Anim({ item: i, slides, url }: { item: Item; slides: Slide[]; url: Url }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [L, setL] = useState<Layer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [on, setOn] = useState(() => !reducedMotion());
  const t = useRef(0);
  const sig = slides.flatMap((s) => [url(s.bg), s.fg ? url(s.fg) : '-']);
  const loaded = sig.length > 0 && sig.every(Boolean);
  const W = slides[0]?.w || 1080, H = slides[0]?.h || 1920, D = defaultDuration(i);
  const P = PRESETS[(i.preset as 'doux' | 'dyn') || 'doux'] ?? PRESETS.doux;
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    loadLayers(slides, url).then((l) => { if (alive) { setL(l); setFailed(false); } }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig.join('|')]);
  useEffect(() => {
    const ctx = cv.current?.getContext('2d');
    if (!L || !ctx) return;
    const total = animTotal(L.length, D);
    const draw = () => {
      animFrame(ctx, L, W, H, t.current, P, D);
      if (bar.current) bar.current.style.width = `${(t.current / total) * 100}%`;
    };
    if (!on) { if (!t.current) t.current = D * 0.9; draw(); return; }
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      t.current = (t.current + Math.max(now - last, 0) / 1000) % total;
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [L, on, W, H, D, P]);
  if (failed || !slides.length) return <p className="empty">Visuel introuvable : refuse ce contenu ou regénère-le depuis le batch.</p>;
  return (
    <div className="rvanim">
      <canvas ref={cv} width={W} height={H} role="img" aria-label="Aperçu animé du contenu" />
      <button type="button" className="rvplay" aria-label={on ? 'Pause' : 'Lecture'} onClick={() => setOn(!on)}>{on ? <Pause size={16} /> : <Play size={16} />}</button>
      <span className="vbar"><i ref={bar} /></span>
    </div>
  );
}
