'use client';
// Moteur d'animation partagé : aperçus dans la grille et export MP4.

export type Preset = { label: string; kb: number; stag: number; dur: number; dy: number; trans: number; mode: 'fade' | 'slide' };
export const PRESETS: Record<'doux' | 'dyn', Preset> = {
  doux: { label: 'Doux', kb: 0.06, stag: 0.22, dur: 0.8, dy: 34, trans: 0.7, mode: 'fade' },
  dyn: { label: 'Dynamique', kb: 0.1, stag: 0.12, dur: 0.5, dy: 70, trans: 0.4, mode: 'slide' },
};
export type Layer = { bg: HTMLImageElement; fg: HTMLImageElement | null; blocks: { x: number; y: number; w: number; h: number }[] };

const ease = (p: number) => 1 - Math.pow(1 - Math.min(Math.max(p, 0), 1), 3);
const cache = new Map<string, { url: string; p: Promise<HTMLImageElement> }>();

/** Charge une image (URL signée) ; gardée par chemin de stockage tant que son lien ne change pas. */
export function loadImg(key: string, url: string) {
  const hit = cache.get(key);
  let p = hit?.url === url ? hit.p : undefined; // lien renouvelé : le fichier a pu changer
  if (!p) {
    p = new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = () => { cache.delete(key); rej(new Error('image')); };
      im.src = url;
    });
    cache.set(key, { url, p });
  }
  return p;
}

export const animTotal = (n: number, D: number) => D * n + 0.6;

export function animFrame(ctx: CanvasRenderingContext2D, L: Layer[], W: number, H: number, t: number, P: Preset, D: number) {
  const drawSlide = (k: number, lt: number, alpha: number, dx: number) => {
    const x = L[k];
    if (!x) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(dx, 0);
    const z = 1 + P.kb * Math.min(lt / D, 1.2);
    ctx.drawImage(x.bg, (-(z - 1) * W) / 2, (-(z - 1) * H) / 2, W * z, H * z);
    if (x.fg) {
      if (!x.blocks.length) {
        ctx.globalAlpha = alpha * ease(lt / P.dur);
        ctx.drawImage(x.fg, 0, 0, W, H);
      } else {
        x.blocks.forEach((b, j) => {
          const p = ease((lt - 0.25 - j * P.stag) / P.dur);
          if (p <= 0) return;
          const pad = 14, sx = Math.max(b.x - pad, 0), sy = Math.max(b.y - pad, 0);
          const sw = Math.min(b.w + 2 * pad, W - sx), sh = Math.min(b.h + 2 * pad, H - sy);
          ctx.globalAlpha = alpha * p;
          ctx.drawImage(x.fg!, sx, sy, sw, sh, sx, sy + (1 - p) * P.dy, sw, sh);
        });
      }
    }
    ctx.restore();
  };
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const k = Math.min(Math.floor(t / D), L.length - 1);
  const lt = t - k * D;
  if (k > 0 && lt < P.trans) {
    const p = ease(lt / P.trans);
    if (P.mode === 'slide') { drawSlide(k - 1, lt + D, 1, -p * W); drawSlide(k, lt, 1, (1 - p) * W); }
    else { drawSlide(k - 1, lt + D, 1, 0); drawSlide(k, lt, p, 0); }
  } else drawSlide(k, lt, 1, 0);
}

/* ---------- boucle unique pour tous les aperçus visibles de la grille ---------- */
type Live = { vis: boolean; ctx: CanvasRenderingContext2D; L: Layer[]; W: number; H: number; scale: number; D: number; P: Preset; off: number };
const live = new Map<HTMLCanvasElement, Live>();
let io: IntersectionObserver | null = null;
let started = false;
const reduce = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function registerPreview(cv: HTMLCanvasElement, L: Layer[], W: number, H: number, D: number, P: Preset, off: number) {
  if (!io) io = new IntersectionObserver((es) => es.forEach((e) => { const r = live.get(e.target as HTMLCanvasElement); if (r) r.vis = e.isIntersecting; }), { rootMargin: '120px' });
  const box = cv.getBoundingClientRect();
  const fit = cv.dataset.fit === 'cover' ? Math.max : Math.min;
  const scale = Math.min(2, window.devicePixelRatio || 1) * (fit(box.width / W, box.height / H) || 0.25);
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  const ctx = cv.getContext('2d')!;
  live.set(cv, { vis: true, ctx, L, W, H, scale, D, P, off });
  io.observe(cv);
  if (reduce()) { ctx.setTransform(scale, 0, 0, scale, 0, 0); animFrame(ctx, L, W, H, D * 0.9, P, D); }
  if (!started && !reduce()) { started = true; requestAnimationFrame(loop); }
  return () => { live.delete(cv); io?.unobserve(cv); };
}
let lastT = 0;
function loop(now: number) {
  if (now - lastT > 40) {
    lastT = now;
    for (const [cv, r] of live) {
      if (!cv.isConnected) { live.delete(cv); io?.unobserve(cv); continue; }
      if (!r.vis) continue;
      const t = (now / 1000 + r.off) % animTotal(r.L.length, r.D);
      r.ctx.setTransform(r.scale, 0, 0, r.scale, 0, 0);
      animFrame(r.ctx, r.L, r.W, r.H, t, r.P, r.D);
    }
  }
  requestAnimationFrame(loop);
}
