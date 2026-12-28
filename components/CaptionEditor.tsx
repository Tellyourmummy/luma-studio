'use client';
import { useEffect, useRef, useState } from 'react';
import { useToast } from './ui';
import { plain, type Network } from '@/lib/constants';
import { supabase } from '@/lib/supabase/client';
import type { Item } from '@/lib/types';

type BufferStatus = Item['buffer_status'];
export type CaptionDraft = { caption: string; pinTitle?: string };

/** Garde le texte tel qu'écrit (sauts de ligne, emojis, hashtags) ; seuls les retours chariot Windows sont normalisés. */
const clean = (s: string) => s.replace(/\r\n?/g, '\n');

/**
 * Enregistre la légende (et le titre d'épingle) d'un contenu en production, à l'identique sur
 * le contenu du batch et sur sa proposition de la stratégie. Ne touche ni au statut ni aux visuels.
 */
export async function saveCaption(p: { itemId: string | null; proposalId: string | null; caption: string; pinTitle?: string | null }): Promise<BufferStatus> {
  const sb = supabase();
  const patch: Record<string, string | null> = { caption: clean(p.caption) };
  if (p.pinTitle !== undefined) patch.pin_title = p.pinTitle?.trim() ? clean(p.pinTitle).trim() : null;
  const fail = (m: string) => new Error(/pin_title/.test(m) ? 'lance d’abord la migration 0011_titre_epingle.sql dans Supabase.' : m);

  let itemId = p.itemId, proposalId = p.proposalId, buffer: BufferStatus = null;
  if (itemId) {
    const { data, error } = await sb.from('items').update(patch).eq('id', itemId).select('proposal_id,buffer_status').maybeSingle();
    if (error) throw fail(error.message);
    proposalId = proposalId ?? (data?.proposal_id as string | null) ?? null;
    buffer = (data?.buffer_status as BufferStatus) ?? null;
  }
  if (proposalId) {
    const { data, error } = await sb.from('proposals').update(patch).eq('id', proposalId).select('item_id').maybeSingle();
    if (error) throw fail(error.message);
    if (!itemId && data?.item_id) {
      itemId = data.item_id as string;
      const r = await sb.from('items').update(patch).eq('id', itemId).select('buffer_status').maybeSingle();
      if (r.error) throw fail(r.error.message);
      buffer = (r.data?.buffer_status as BufferStatus) ?? null;
    }
  }
  return buffer;
}

export function BufferNotice({ status }: { status: BufferStatus | undefined }) {
  if (status === 'planifie' || status === 'en_cours') {
    return <p className="note" role="status" style={{ margin: 0, color: 'var(--warn)' }}>Ce contenu est déjà planifié sur Buffer : la nouvelle légende n’y est pas encore. Dans Publication, clique sur « Replanifier » pour l’envoyer (ou modifie-la directement dans Buffer).</p>;
  }
  if (status === 'publie') return <p className="note" role="status" style={{ margin: 0, color: 'var(--warn)' }}>Ce contenu est déjà publié : la légende en ligne ne changera pas.</p>;
  return null;
}

/** Champ(s) de légende avec bouton « Enregistrer » : batch (fiche du contenu) et stratégie (contenu déjà en production). */
export function CaptionEditor({ network, type, hook, caption, pinTitle, itemId, proposalId, bufferStatus, onDraft, onSaved }: {
  network: Network; type: string; hook: string | null; caption: string | null; pinTitle?: string | null;
  itemId: string | null; proposalId: string | null; bufferStatus?: BufferStatus;
  /** Fiche du contenu : reçoit le texte en cours d'écriture (null si tout est enregistré) ; l'alerte Buffer est alors affichée par la fiche. */
  onDraft?: (d: CaptionDraft | null) => void; onSaved?: () => void;
}) {
  const toast = useToast();
  const pin = network === 'pinterest';
  const [text, setText] = useState(caption ?? '');
  const [title, setTitle] = useState(pinTitle ?? '');
  const [saved, setSaved] = useState({ text: caption ?? '', title: pinTitle ?? '' });
  const [busy, setBusy] = useState(false);
  const [buffer, setBuffer] = useState<BufferStatus | undefined>(bufferStatus);
  const dirty = text !== saved.text || title !== saved.title;

  // Mise à jour en temps réel (autre onglet, autre membre) : on la reprend tant que rien n'est en cours d'écriture.
  useEffect(() => {
    const same = clean(text) === clean(caption ?? '') && (!pin || title.trim() === (pinTitle ?? ''));
    if (dirty && !same) return;
    setText(caption ?? ''); setTitle(pinTitle ?? ''); setSaved({ text: caption ?? '', title: pinTitle ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caption, pinTitle]);
  useEffect(() => setBuffer(bufferStatus), [bufferStatus]);
  const draft = useRef(onDraft);
  useEffect(() => { draft.current = onDraft; });
  useEffect(() => { draft.current?.(dirty ? { caption: text, ...(pin ? { pinTitle: title } : {}) } : null); }, [dirty, text, title, pin]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const b = await saveCaption({ itemId, proposalId, caption: text, ...(pin ? { pinTitle: title } : {}) });
      setSaved({ text, title });
      if (b !== undefined && b !== null) setBuffer(b);
      onSaved?.();
      toast(b === 'planifie' || b === 'en_cours' ? 'Légende enregistrée. Pense à mettre à jour le post programmé.' : pin ? 'Titre et description enregistrés.' : 'Légende enregistrée.');
    } catch (err) {
      toast('Enregistrement impossible : ' + (err instanceof Error ? err.message : String(err)));
    }
    setBusy(false);
  }

  const story = type === 'story';
  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 10 }}>
      <h3 style={{ fontSize: 18, margin: 0 }}>{pin ? 'Titre et description de l’épingle' : story ? 'Brief de la story' : 'Légende'}</h3>
      {pin && <label>Titre de l’épingle<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder={plain(hook) || 'Titre clair avec les mots-clés du sujet'} /><span className="note">Vide = l’accroche du visuel. 100 caractères maximum.</span></label>}
      <label>{pin ? 'Description' : story ? 'Brief' : 'Texte de la publication'}<textarea style={{ minHeight: 160 }} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {(!onDraft || buffer === 'publie') && <BufferNotice status={buffer} />}
      <div className="acts">
        <button className="dark" type="submit" disabled={busy || !dirty}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        <span className="note">Ne relance pas la génération du visuel et ne change pas le statut.</span>
      </div>
    </form>
  );
}
