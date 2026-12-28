import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { madridToUtc, plain } from '@/lib/constants';
import type { Item } from '@/lib/types';
import type { Network } from '@/lib/constants';
import { BufferError, createPost, deletePost, uploadFromUrl, type CreatePost } from './buffer';
import { resolveBoard } from './pin-board';

export type BufferCfg = {
  organization_id?: string;
  channels?: Partial<Record<Network, string>>;
  pinterest_board?: string;
  /** auto (défaut) : Claude choisit le tableau de chaque épingle ; fixe : toujours pinterest_board */
  pinterest_board_mode?: 'auto' | 'fixe';
  pinterest_link?: string;
  last_sync?: string;
  last_sync_error?: string | null;
};

export async function readCfg(db: SupabaseClient): Promise<BufferCfg> {
  const { data, error } = await db.from('settings').select('buffer').eq('id', 1).maybeSingle();
  if (error) throw new BufferError(/buffer/.test(error.message) ? 'Lance d’abord la migration 0004_buffer.sql dans Supabase.' : error.message, 409, 'migration');
  return (data?.buffer ?? {}) as BufferCfg;
}

/** Coupe sans casser un emoji (paire UTF-16) ; sauts de ligne et hashtags restent tels quels. */
const cut = (s: string, n: number) => {
  if (s.length <= n) return s;
  let t = s.slice(0, n - 1);
  if (/[\uD800-\uDBFF]$/.test(t)) t = t.slice(0, -1);
  return t + '…';
};

/** Retire les posts Buffer d'un contenu (avant une nouvelle planification ou sur demande). */
export async function unscheduleItem(db: SupabaseClient, item: Pick<Item, 'id'> & { buffer_post_ids?: string[] | null }) {
  for (const id of item.buffer_post_ids ?? []) await deletePost(id);
  await db.from('buffer_posts').delete().in('id', item.buffer_post_ids ?? []);
  await db.from('items').update({ buffer_status: null, buffer_post_ids: [], buffer_error: null, buffer_due_at: null, buffer_scheduled_at: null }).eq('id', item.id);
}

/**
 * Planifie un contenu « prêt » sur Buffer à sa date (heure de Madrid).
 * `when` : nouvelle date choisie dans la fiche, enregistrée sur le contenu et sa proposition avant l'envoi.
 * Images : fichiers JPEG déjà composés par le navigateur dans media/buffer/<item>/… (paths) ; vidéos : dernier MP4 du contenu.
 */
export async function scheduleItem(db: SupabaseClient, itemId: string, paths: string[], when?: { date: string; time: string }) {
  const cfg = await readCfg(db);
  const { data: item, error } = await db.from('items').select('*').eq('id', itemId).maybeSingle();
  if (error) throw new BufferError(error.message, 500);
  if (!item) throw new BufferError('Contenu introuvable.', 404);
  const it = item as Item & { buffer_post_ids: string[] | null };

  if (when) { it.date_iso = when.date; it.time = when.time; }

  if (!cfg.organization_id) throw new BufferError('Choisis l’organisation Buffer dans Réglages → Buffer.', 400, 'config');
  const channelId = cfg.channels?.[it.network];
  if (!channelId) throw new BufferError(`Aucun compte ${it.network} associé dans Réglages → Buffer.`, 400, 'config');
  if (it.status !== 'pret') throw new BufferError('Ce contenu n’est pas encore prêt.', 400);
  if (!it.date_iso) throw new BufferError('Ce contenu n’a pas de date de publication.', 400);
  const dueAt = madridToUtc(it.date_iso, it.time);
  if (new Date(dueAt).getTime() < Date.now() + 5 * 60_000) throw new BufferError('La date de publication est passée : change-la dans la fiche du contenu ou publie ce contenu à la main.', 400, 'date');

  const isVideo = it.type === 'reel' || it.type === 'video';
  let files: { path: string; name: string }[];
  if (isVideo) {
    const v = [...(it.videos ?? [])].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0];
    if (!v?.path) throw new BufferError('Vidéo à générer d’abord (studio vidéo du batch).', 400, 'video');
    files = [{ path: v.path, name: `${it.id}.mp4` }];
  } else {
    const ok = paths.filter((p) => typeof p === 'string' && p.startsWith(`buffer/${it.id}/`) && /\.(jpe?g|png)$/i.test(p));
    if (!ok.length) throw new BufferError('Images introuvables pour ce contenu.', 400);
    files = ok.slice(0, it.network === 'pinterest' ? 1 : 10).map((p, k) => ({ path: p, name: `${it.id}-${k + 1}.${p.split('.').pop()}` }));
  }
  // Pinterest : tableau choisi par Claude d'après le contenu (ou par l'équipe), avant tout envoi.
  const board = it.network === 'pinterest' ? await resolveBoard(db, cfg, it) : null;

  if (when) {
    const { error: we } = await db.from('items').update({ date_iso: when.date, time: when.time }).eq('id', it.id);
    if (we) throw new BufferError(we.message, 500);
    if (it.proposal_id) {
      const { error: pe } = await db.from('proposals').update({ date: when.date, time: when.time }).eq('id', it.proposal_id);
      if (pe) throw new BufferError(pe.message, 500);
    }
  }
  await db.from('items').update({ buffer_status: 'en_cours', buffer_error: null }).eq('id', it.id);
  const created: string[] = [];
  try {
    if (it.buffer_post_ids?.length) for (const id of it.buffer_post_ids) await deletePost(id);

    const { data: signed, error: se } = await db.storage.from('media').createSignedUrls(files.map((f) => f.path), 900);
    if (se || !signed) throw new BufferError(`Lien des fichiers impossible : ${se?.message ?? 'inconnu'}`, 500);
    const assets: CreatePost['assets'] = [];
    for (let k = 0; k < files.length; k++) {
      const url = signed[k]?.signedUrl;
      if (!url) throw new BufferError(`Fichier manquant : ${files[k].path}`, 400);
      const a = await uploadFromUrl(url, files[k].name, cfg.organization_id);
      assets.push(a.type === 'video' ? { video: { id: a.id } } : { image: { id: a.id } });
    }

    const text = String(it.caption ?? '').replace(/\r\n?/g, '\n').trim();
    const pinTitle = String(it.pin_title ?? '').trim();
    const hook = plain(it.hook).trim();
    if (it.network === 'instagram' || it.network === 'facebook') {
      // Facebook reprend les formats d'Instagram : post (une ou plusieurs photos), story, reel.
      const meta = (type: 'post' | 'story' | 'reel') => (it.network === 'instagram'
        ? { instagram: { type, shouldShareToFeed: type !== 'story' } }
        : { facebook: { type } });
      if (it.type === 'story') {
        // Une story par écran, à une minute d'écart pour garder l'ordre.
        for (let k = 0; k < assets.length; k++) {
          created.push(await createPost({ channelId, text: '', dueAt: new Date(new Date(dueAt).getTime() + k * 60_000).toISOString(), assets: [assets[k]], metadata: meta('story') }));
        }
      } else {
        created.push(await createPost({ channelId, text: cut(text, it.network === 'facebook' ? 5000 : 2200), dueAt, assets, metadata: meta(it.type === 'reel' ? 'reel' : 'post') }));
      }
    } else if (it.network === 'tiktok') {
      created.push(await createPost({ channelId, text: cut(text, 2200), dueAt, assets, metadata: { tiktok: { title: cut(hook, 90) } } }));
    } else {
      created.push(await createPost({ channelId, text: cut(text, 500), dueAt, assets: assets.slice(0, 1), metadata: { pinterest: { boardServiceId: board!.id, title: cut(pinTitle || hook || text, 100), ...(cfg.pinterest_link ? { url: cfg.pinterest_link } : {}) } } }));
    }
  } catch (e) {
    for (const id of created) await deletePost(id).catch(() => {});
    const msg = e instanceof Error ? e.message : String(e);
    await db.from('items').update({ buffer_status: 'erreur', buffer_error: msg, buffer_post_ids: [] }).eq('id', it.id);
    throw e;
  }

  const now = new Date().toISOString();
  await db.from('items').update({ buffer_status: 'planifie', buffer_post_ids: created, buffer_error: null, buffer_due_at: dueAt, buffer_scheduled_at: now }).eq('id', it.id);
  await db.from('buffer_posts').upsert(created.map((id) => ({ id, item_id: it.id, channel_id: channelId, network: it.network, status: 'scheduled', due_at: dueAt, text: String(it.caption ?? '').slice(0, 1000), synced_at: now })));
  return { post_ids: created, due_at: dueAt };
}
