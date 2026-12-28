'use client';
// Validation des contenus : à valider → validé → programmé (Buffer).
import { supabase } from './supabase/client';
import type { Batch, Item } from './types';

export type ReviewState = 'a_valider' | 'valide' | 'programme' | 'publie';

/** Étape de validation d'un contenu prêt (null : encore en production, son statut suffit). */
export function reviewState(i: Pick<Item, 'status' | 'buffer_status' | 'validated_at'>): ReviewState | null {
  if (i.status !== 'pret') return null;
  if (i.buffer_status === 'publie') return 'publie';
  if (i.buffer_status === 'planifie' || i.buffer_status === 'en_cours') return 'programme';
  return i.validated_at ? 'valide' : 'a_valider';
}

/** Nombre de contenus d'une liste à chaque étape (« publié » compte avec « programmé »). */
export function reviewCounts(items: Item[]) {
  const n = { a_valider: 0, valide: 0, programme: 0 };
  for (const i of items) { const s = reviewState(i); if (s) n[s === 'publie' ? 'programme' : s]++; }
  return n;
}

/** Statut affiché pour un batch : sa production tant qu'elle n'est pas finie, puis sa validation. */
export function batchState(b: Batch, items: Item[]): string {
  if (b.status !== 'termine' && b.status !== 'partiel') return b.status;
  const n = reviewCounts(items);
  if (n.a_valider) return 'a_valider';
  if (items.some((i) => i.status === 'a_reprendre')) return 'a_reprendre';
  if (b.status === 'partiel' || !items.length || items.some((i) => i.status !== 'pret')) return b.status;
  return n.valide ? 'valide' : 'programme';
}

export const reviewError = (m: string) => (/validated_|review_note/.test(m) ? 'lance d’abord la migration 0013_validation.sql dans Supabase.' : m);

export async function fetchItem(id: string): Promise<Item | null> {
  const { data, error } = await supabase().from('items').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Item | null;
}

/**
 * Applique une décision seulement si le contenu est toujours prêt et identique à ce qui a été vu (`seen` = updated_at).
 * Renvoie le contenu à jour, ou null s'il a changé entre-temps.
 */
async function decide(id: string, patch: Record<string, unknown>, seen?: string): Promise<Item | null> {
  let q = supabase().from('items').update(patch).eq('id', id).eq('status', 'pret');
  if (seen) q = q.eq('updated_at', seen);
  const { data, error } = await q.select('*');
  if (error) throw new Error(reviewError(error.message));
  return (data?.[0] as Item | undefined) ?? null;
}
export async function validateItem(id: string, seen?: string) {
  const { data } = await supabase().auth.getSession();
  return decide(id, { validated_at: new Date().toISOString(), validated_by: data.session?.user.id ?? null }, seen);
}
export const unvalidateItem = (id: string) => decide(id, { validated_at: null, validated_by: null });
export const refuseItem = (id: string, comment: string, seen?: string) => decide(id, { status: 'a_reprendre', revision: comment }, seen);

/** Annule un refus tant que Claude n'a pas commencé la correction ; `before` = le contenu avant la décision. */
export async function undoRefuse(before: Item): Promise<Item | null> {
  const patch = { status: 'pret', revision: before.revision, ...('review_note' in before ? { review_note: before.review_note } : {}) };
  const { data, error } = await supabase().from('items').update(patch).eq('id', before.id).eq('status', 'a_reprendre').select('*');
  if (error) throw new Error(reviewError(error.message));
  return (data?.[0] as Item | undefined) ?? null;
}
