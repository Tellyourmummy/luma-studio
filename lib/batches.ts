'use client';
import { supabase } from './supabase/client';
import type { Batch, Item } from './types';

/**
 * Supprime un batch, ses contenus et leurs fichiers (visuels, vidéos).
 * Les propositions de la stratégie liées redeviennent disponibles : elles restent « retenues »
 * et peuvent repartir dans un nouveau batch de production. Les créas Figma ne sont pas touchées.
 */
export async function deleteBatch(b: Batch): Promise<{ items: number; files: number; freed: number }> {
  const sb = supabase();
  const { data: items, error: e0 } = await sb.from('items').select('id,slides,videos').eq('batch_id', b.id);
  if (e0) throw e0;
  const paths = (items as Pick<Item, 'id' | 'slides' | 'videos'>[] ?? []).flatMap((i) => [
    ...(i.slides ?? []).flatMap((s) => [s.bg, s.fg]),
    ...(i.videos ?? []).map((v) => v.path),
  ]).filter((p): p is string => !!p);

  // 1. Libérer les propositions et le plan (avant la suppression, pour ne rien laisser pointer vers le batch).
  const { data: freed, error: e1 } = await sb.from('proposals').update({ item_id: null, batch_id: null }).eq('batch_id', b.id).select('id');
  if (e1) throw e1;
  if (b.plan_id) {
    const { error: e2 } = await sb.from('plans').update({ batch_id: null, status: 'proposition' }).eq('id', b.plan_id).eq('batch_id', b.id);
    if (e2) throw e2;
  }
  // 2. Fichiers (par paquets), puis le batch (ses contenus partent avec lui).
  for (let i = 0; i < paths.length; i += 500) await sb.storage.from('media').remove(paths.slice(i, i + 500));
  const { error: e3 } = await sb.from('batches').delete().eq('id', b.id);
  if (e3) throw e3;
  return { items: items?.length ?? 0, files: paths.length, freed: freed?.length ?? 0 };
}

/** Remet tous les contenus d'un batch « à générer » (les anciens visuels sont gardés jusqu'à la nouvelle génération). */
export async function resetBatch(batchId: string) {
  const sb = supabase();
  const { error } = await sb.from('items').update({ status: 'en_attente', error: null }).eq('batch_id', batchId).neq('status', 'en_cours');
  if (error) throw error;
  await sb.from('batches').update({ status: 'en_attente', finished_at: null }).eq('id', batchId);
}
