'use client';
// Programmation d'un contenu sur Buffer depuis le navigateur : même fonction pour Publication et pour la fiche du contenu.
import { slideImage } from '@/components/media';
import { isVideoType } from './constants';
import { refreshSignedUrls, urlSignedAt } from './hooks';
import { supabase } from './supabase/client';
import type { Item, Video } from './types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let uploads: number[] = [];

/** Vidéo envoyée à Buffer : la plus récente (même choix que côté serveur). */
export const lastVideo = (i: Item): Video | undefined => [...(i.videos ?? [])].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0];
const slidePaths = (i: Item) => (i.slides ?? []).flatMap((s) => [s.bg, s.fg]).filter((p): p is string => !!p);

/**
 * Compose les écrans en JPEG à partir des visuels actuels, les dépose dans le stockage puis demande la programmation.
 * `when` : nouvelle date (heure de Madrid), enregistrée sur le contenu et sa proposition.
 */
export async function scheduleContent(itemId: string, when?: { date: string; time: string }) {
  // Relit le contenu : la page peut être ouverte depuis longtemps.
  const { data, error: readErr } = await supabase().from('items').select('*').eq('id', itemId).single();
  if (readErr) throw new Error('Lecture du contenu impossible : ' + readErr.message);
  const i = data as Item;
  if (i.status !== 'pret') throw new Error('Le post doit être prêt pour être programmé.');
  const paths: string[] = [];
  if (!isVideoType(i.type)) {
    const slides = i.network === 'pinterest' ? i.slides.slice(0, 1) : i.slides;
    // Buffer accepte 30 envois de fichiers par minute : on garde de la marge.
    const now = Date.now();
    uploads = uploads.filter((t) => now - t < 60_000);
    if (uploads.length && uploads.length + slides.length > 24) await sleep(60_000 - (now - uploads[0]) + 500);
    // Une nouvelle génération réécrit les mêmes fichiers : nouveaux liens pour ne jamais reprendre une image gardée en mémoire.
    await refreshSignedUrls(slides.flatMap((s) => [s.bg, s.fg]));
    for (let k = 0; k < slides.length; k++) {
      const blob = await slideImage(slides[k], 'image/jpeg', 0.92);
      const path = `buffer/${i.id}/${k + 1}.jpg`;
      const { error } = await supabase().storage.from('media').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (error) throw new Error('Dépôt de l’image impossible : ' + error.message);
      paths.push(path);
    }
    uploads.push(...slides.map(() => Date.now()));
  } else uploads.push(Date.now());
  const res = await fetch('/api/buffer/schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_id: i.id, paths, ...(when ?? {}) }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(body.error || `Erreur ${res.status}`) as Error & { status?: number }; e.status = res.status; throw e; }
}

/** Retire un contenu de Buffer. */
export async function unscheduleContent(itemId: string) {
  const res = await fetch('/api/buffer/unschedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_id: itemId }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Retrait impossible.');
}

/**
 * Date de la dernière modification des visuels (fichiers du stockage), en millisecondes ; null si inconnue.
 * Renouvelle au passage les liens des visuels remplacés depuis leur affichage.
 */
export async function visualsChangedAt(i: Item): Promise<number | null> {
  const paths = slidePaths(i);
  const at = new Map<string, number>();
  for (const dir of new Set(paths.map((p) => p.slice(0, p.lastIndexOf('/'))))) {
    const { data } = await supabase().storage.from('media').list(dir, { limit: 200 });
    for (const f of data ?? []) if (f.updated_at) at.set(`${dir}/${f.name}`, Date.parse(f.updated_at));
  }
  // Marge de 2 minutes : l'horloge de l'ordinateur peut différer de celle du serveur.
  const old = paths.filter((p) => { const s = urlSignedAt(p); return s !== null && (at.get(p) ?? 0) > s - 120_000; });
  if (old.length) await refreshSignedUrls(old);
  const known = paths.map((p) => at.get(p)).filter((t): t is number => !!t);
  return known.length ? Math.max(...known) : null;
}
