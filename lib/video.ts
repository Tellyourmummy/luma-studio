'use client';
// Export MP4 dans le navigateur (WebCodecs H.264 + mp4-muxer), partagé par le studio vidéo et la génération en masse.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { PRESETS, animFrame, animTotal, type Layer } from './anim';
import { isVideoType } from './constants';
import { supabase } from './supabase/client';
import type { Item } from './types';

export type PresetId = 'doux' | 'dyn';
export const FPS = 30;
/** Durée par écran par défaut : reels et TikTok un peu plus rythmés. */
export const defaultDuration = (i: Pick<Item, 'type'>) => (isVideoType(i.type) ? 3.5 : 4);

export async function canEncode(W: number, H: number) {
  if (typeof window === 'undefined' || !('VideoEncoder' in window)) return false;
  return !!(await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: W, height: H, bitrate: 8e6, framerate: FPS })).supported;
}

/**
 * Encode l'animation des calques en MP4. `onProgress` reçoit 0 → 100 ; `stopped()` permet d'annuler.
 * Le canvas peut être celui du studio (aperçu visible) ou un canvas hors page.
 */
export async function encodeMp4(opts: {
  layers: Layer[]; W: number; H: number; preset: PresetId; D: number; canvas?: HTMLCanvasElement;
  onProgress?: (pct: number) => void; stopped?: () => boolean;
}): Promise<Blob> {
  const { layers: L, W, H, preset, D } = opts;
  const cfg: VideoEncoderConfig = { codec: 'avc1.640028', width: W, height: H, bitrate: 8e6, framerate: FPS };
  if (!(await canEncode(W, H))) throw new Error('Ton navigateur ne sait pas encoder le MP4 (H.264). Utilise Chrome, Edge ou un Safari récent.');
  const cv = opts.canvas ?? Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = cv.getContext('2d')!;
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
  let encErr: unknown = null;
  const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encErr = e; } });
  enc.configure(cfg);
  const n = Math.ceil(animTotal(L.length, D) * FPS);
  try {
    for (let f = 0; f < n; f++) {
      if (opts.stopped?.()) throw new Error('Export annulé.');
      if (encErr) throw encErr;
      animFrame(ctx, L, W, H, f / FPS, PRESETS[preset], D);
      const vf = new VideoFrame(cv, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(vf, { keyFrame: f % 60 === 0 });
      vf.close();
      if (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 8));
      if (f % 10 === 0) { opts.onProgress?.(Math.round((f / n) * 100)); await new Promise((r) => setTimeout(r, 0)); }
    }
    await enc.flush();
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
  muxer.finalize();
  opts.onProgress?.(100);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

/** Range la vidéo dans le stockage et l'ajoute à l'item (c'est elle que Publication envoie à Buffer). */
export async function saveVideo(i: Pick<Item, 'id'>, blob: Blob, preset: PresetId, D: number) {
  const path = `videos/${i.id}/${Date.now()}-${preset}.mp4`;
  const up = await supabase().storage.from('media').upload(path, blob, { contentType: 'video/mp4' });
  if (up.error) throw new Error('Envoi de la vidéo impossible : ' + up.error.message);
  // Relit la liste à jour (une autre personne a pu exporter entre-temps).
  const { data, error: readErr } = await supabase().from('items').select('videos').eq('id', i.id).single();
  if (readErr) throw new Error(readErr.message);
  const videos = [...((data?.videos as Item['videos']) ?? []), { path, preset: PRESETS[preset].label, duration: D, created_at: new Date().toISOString() }];
  const { error } = await supabase().from('items').update({ videos, animated: true, preset }).eq('id', i.id);
  if (error) throw new Error(error.message);
  return { path, videos };
}
