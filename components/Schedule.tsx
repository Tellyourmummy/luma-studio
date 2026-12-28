'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmButton, Dialog, NetTag, Status, TypeTag, useToast } from './ui';
import { Layers } from './media';
import { saveCaption, type CaptionDraft } from './CaptionEditor';
import { NET, fmtDate, isVertical, isVideoType, isoDay, madridToUtc } from '@/lib/constants';
import { useLive } from '@/lib/hooks';
import { lastVideo, scheduleContent, unscheduleContent, visualsChangedAt } from '@/lib/schedule';
import type { BufferPostRow, Item, Settings } from '@/lib/types';

type Url = (p?: string | null) => string | null;
type When = { date: string; time: string };

const NOT_READY = 'Le post doit être prêt pour être programmé';
const hour = (t?: string | null) => { const m = /^(\d{1,2}):(\d{2})/.exec(t ?? ''); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '18:30'; };
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Badge de programmation d'un contenu prêt (null : on garde le statut de production). */
export function scheduleBadge(i: Item) {
  if (i.status !== 'pret') return null;
  if (i.buffer_status === 'planifie') return <Status s="termine" label="Programmé" />;
  if (i.buffer_status === 'publie') return <Status s="termine" label="Publié" />;
  if (i.buffer_status === 'en_cours') return <Status s="demande" label="Envoi…" />;
  return null;
}

/** La légende actuelle diffère-t-elle de celle envoyée à Buffer ? (les textes longs sont coupés dans la copie locale) */
function captionDiffers(i: Item, post?: BufferPostRow) {
  if (!post || i.type === 'story') return false;
  const now = String(i.caption ?? '').replace(/\r\n?/g, '\n').trim(), sent = String(post.text ?? '').replace(/\r\n?/g, '\n').trim();
  return now !== sent && !(sent.length > 480 && now.startsWith(sent.replace(/…$/, '').trimEnd()));
}

/** Programmation depuis la fiche : état, alerte « le visuel a changé », fenêtre de confirmation. */
export function useSchedule(i: Item, url: Url, onStudio: () => void) {
  const toast = useToast();
  const { rows: settings } = useLive<Settings>('settings');
  const { rows: posts } = useLive<BufferPostRow>('buffer_posts', { eq: ['item_id', i.id] });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CaptionDraft | null>(null);
  const [savedSince, setSavedSince] = useState(false);
  const [changedAt, setChangedAt] = useState<number | null>(null);
  const planned = i.buffer_status === 'planifie';
  const ready = i.status === 'pret';

  // À l'ouverture et à chaque nouvelle version des visuels : date des fichiers, et liens renouvelés s'ils ont été remplacés.
  useEffect(() => {
    let alive = true;
    visualsChangedAt(i).then((t) => { if (alive) setChangedAt(t); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i.id, i.status, i.slides, i.buffer_scheduled_at]);
  useEffect(() => setSavedSince(false), [i.buffer_scheduled_at]);

  const video = isVideoType(i.type) ? lastVideo(i) : undefined;
  const videoAt = video?.created_at ? Date.parse(video.created_at) : null;
  const videoOld = videoAt !== null && changedAt !== null && changedAt > videoAt;
  const sentAt = i.buffer_scheduled_at ? Date.parse(i.buffer_scheduled_at) : null;
  const visualNew = planned && ready && sentAt !== null && Math.max(changedAt ?? 0, videoAt ?? 0) > sentAt;
  const captionNew = planned && (savedSince || captionDiffers(i, posts.find((p) => (i.buffer_post_ids ?? []).includes(p.id))));

  const cfg = settings[0]?.buffer;
  const blocker = !settings.length ? null
    : !cfg?.organization_id ? <>Buffer n’est pas encore branché : associe les comptes dans <Link href="/reglages#buffer">Réglages → Buffer</Link>.</>
    : !cfg.channels?.[i.network] ? <>Aucun compte {NET[i.network].label} n’est associé dans <Link href="/reglages#buffer">Réglages → Buffer</Link>.</>
    : isVideoType(i.type) && (!video || videoOld) ? <>{video ? 'Le visuel a changé depuis la dernière vidéo : exporte-la à nouveau' : 'La vidéo n’est pas encore générée : exporte-la'} avant de programmer. <button type="button" className="sm" onClick={() => { setOpen(false); onStudio(); }}>Studio vidéo</button></>
    : !isVideoType(i.type) && !i.slides.length ? <>Ce contenu n’a pas encore de visuel.</>
    : null;

  /** Enregistre la légende en cours d'écriture, puis envoie la version actuelle (visuels et texte) à Buffer. */
  async function program(when?: When) {
    setBusy(true); setError(null);
    try {
      if (draft) await saveCaption({ itemId: i.id, proposalId: i.proposal_id, ...draft });
      await scheduleContent(i.id, when);
      setSavedSince(false); setOpen(false);
      toast(planned ? 'Post programmé mis à jour.' : 'Post programmé.');
    } catch (e) { setError(errText(e)); if (!open) toast(errText(e)); }
    setBusy(false);
  }
  async function cancel() {
    setBusy(true); setError(null);
    try { await unscheduleContent(i.id); setOpen(false); toast('Programmation annulée.'); } catch (e) { setError(errText(e)); if (!open) toast(errText(e)); }
    setBusy(false);
  }
  const show = useCallback(() => { setError(null); setOpen(true); }, []);
  const captionSaved = useCallback(() => setSavedSince(true), []);

  const label = `${fmtDate(i.date_iso)} ${hour(i.time)}`;
  const alert = visualNew || captionNew ? (
    <div className="genbox acts" role="alert" style={{ color: 'var(--warn)', background: 'var(--warnbg)' }}>
      <span style={{ flex: 1, minWidth: 220 }}>{visualNew && captionNew ? 'Le visuel et la légende ont changé' : visualNew ? 'Le visuel a changé' : 'La légende a changé'} depuis la programmation. Mettre à jour le post programmé ?</span>
      {ready && !blocker ? <button type="button" className="dark" disabled={busy} onClick={() => program()}>{busy ? 'Mise à jour…' : 'Mettre à jour'}</button>
        : <span className="note">{ready ? blocker : 'Possible dès que le contenu est de nouveau prêt.'}</span>}
    </div>
  ) : null;

  return {
    item: i, ready, planned, busy, error, open, label, show, cancel, setDraft, captionSaved, alert, badge: scheduleBadge(i),
    dialog: open ? <ScheduleDialog item={i} url={url} draft={draft} planned={planned} busy={busy} error={error} blocker={blocker} onClose={() => setOpen(false)} onConfirm={program} onCancel={cancel} /> : null,
  };
}
type Sched = ReturnType<typeof useSchedule>;

/** Bouton en haut de la fiche. */
export function ScheduleButton({ s }: { s: Sched }) {
  if (s.item.buffer_status === 'publie') return null;
  if (s.planned) return <button type="button" className="sm" disabled={s.busy} onClick={s.show} title="Modifier ou annuler la programmation">Programmé · {s.label}</button>;
  const sending = s.busy || s.item.buffer_status === 'en_cours';
  return <span title={s.ready ? undefined : NOT_READY}><button type="button" className="pri" disabled={!s.ready || sending} onClick={s.show}>{sending ? 'Envoi…' : 'Programmer'}</button></span>;
}

/** Rappel sous la légende. */
export function SchedulePanel({ s }: { s: Sched }) {
  const i = s.item;
  if (i.buffer_status === 'publie') return null;
  const err = s.open ? null : s.error ?? (i.buffer_status === 'erreur' ? i.buffer_error : null);
  return (
    <section style={{ display: 'grid', gap: 10 }} aria-label="Programmation">
      <h3 style={{ fontSize: 18, margin: 0 }}>Programmation</h3>
      {err && <div className="errbox" role="alert">{i.buffer_status === 'planifie' ? '' : 'Le post n’est pas programmé. '}{err}</div>}
      <div className="acts">
        {s.planned ? <>
          <span>Programmé · {s.label}</span>
          <button type="button" className="sm" disabled={s.busy || !s.ready} onClick={s.show}>Modifier</button>
          <ConfirmButton onConfirm={s.cancel} label="Annuler pour de bon ?">Annuler la programmation</ConfirmButton>
          {!s.ready && <span className="note">Une nouvelle version est en préparation : pour l’instant, c’est l’ancienne qui est programmée.</span>}
        </> : <>
          <ScheduleButton s={s} />
          {!s.ready && <span className="note">{NOT_READY}.</span>}
        </>}
      </div>
    </section>
  );
}

function ScheduleDialog({ item: i, url, draft, planned, busy, error, blocker, onClose, onConfirm, onCancel }: {
  item: Item; url: Url; draft: CaptionDraft | null; planned: boolean; busy: boolean; error: string | null; blocker: React.ReactNode;
  onClose: () => void; onConfirm: (w: When) => void; onCancel: () => void;
}) {
  const [date, setDate] = useState(i.date_iso ?? '');
  const [time, setTime] = useState(hour(i.time));
  const past = !!date && !!time && Date.parse(madridToUtc(date, time)) < Date.now() + 10 * 60_000;
  const caption = (draft?.caption ?? i.caption ?? '').trim();
  const s = i.slides[0];
  const ready = i.status === 'pret';
  return (
    <Dialog title={planned ? 'Modifier la programmation' : 'Programmer le post'} narrow onClose={busy ? () => {} : onClose}>
      <form style={{ display: 'grid', gap: 16 }} onSubmit={(e) => { e.preventDefault(); onConfirm({ date, time }); }}>
        <div className="acts"><NetTag n={i.network} /><TypeTag type={i.type} format={i.format} /></div>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {s && <div className={`thumb ${isVertical(i.type) ? 'v' : ''} ${i.type === 'pin' ? 'pin' : ''}`} role="img" aria-label="Première slide" style={{ width: 140, flex: 'none', borderRadius: 10, ...(i.type === 'pin' ? { aspectRatio: '2/3' } : isVertical(i.type) ? { aspectRatio: '9/16' } : {}) }}><Layers s={s} url={url} /></div>}
          <div style={{ flex: 1, minWidth: 220, display: 'grid', gap: 12 }}>
            <div className="acts">
              <label>Date<input type="date" required min={isoDay(new Date())} value={date} onChange={(e) => setDate(e.target.value)} disabled={busy} /></label>
              <label>Heure (Madrid)<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} disabled={busy} /></label>
            </div>
            {past && <div className="errbox" role="alert">Cette date est passée ou trop proche (moins de 10 minutes) : choisis une nouvelle date.</div>}
            <div style={{ whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{caption || <span className="note">Sans légende</span>}</div>
            {draft && <span className="note">Ta légende modifiée sera enregistrée en même temps.</span>}
          </div>
        </div>
        <p className="note" style={{ margin: 0 }}>Le post part avec les visuels et la légende affichés dans la fiche. Une retouche faite à la main dans Figma n’y est pas : demande-la d’abord à Claude dans la fiche.</p>
        {blocker && <div className="genbox">{blocker}</div>}
        {!ready && <div className="genbox">{NOT_READY}.</div>}
        {error && <div className="errbox" role="alert">{planned ? '' : 'Le post n’est pas programmé. '}{error}</div>}
        <div className="acts">
          <button className="pri" type="submit" disabled={busy || !ready || !!blocker || past || !date || !time}>{busy ? 'Envoi en cours…' : planned ? 'Mettre à jour la programmation' : 'Confirmer la programmation'}</button>
          <button type="button" onClick={onClose} disabled={busy}>Fermer</button>
          {planned && !busy && <ConfirmButton onConfirm={onCancel} label="Annuler pour de bon ?">Annuler la programmation</ConfirmButton>}
        </div>
        {busy && <span className="note" role="status">Garde cette page ouverte pendant l’envoi.</span>}
      </form>
    </Dialog>
  );
}
