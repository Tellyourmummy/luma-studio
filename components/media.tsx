'use client';
import { useEffect, useRef } from 'react';
import JSZip from 'jszip';
import { PRESETS, loadImg, registerPreview, type Layer } from '@/lib/anim';
import { isVertical, isVideoType, norm } from '@/lib/constants';
import { signedUrlNow } from '@/lib/hooks';
import type { Item, Slide } from '@/lib/types';

export const isAnimated = (i: Item) => i.animated ?? (isVideoType(i.type) || (i.videos ?? []).length > 0);
export const itemPaths = (i: Item) => [...(i.slides ?? []).flatMap((s) => [s.bg, s.fg]), ...(i.videos ?? []).map((v) => v.path), ...(i.missing ?? []).map((m) => m.file)];

export async function loadLayers(slides: Slide[], url: (p?: string | null) => string | null): Promise<Layer[]> {
  return Promise.all(slides.map(async (s) => ({
    bg: await loadImg(s.bg, url(s.bg)!),
    fg: s.fg && url(s.fg) ? await loadImg(s.fg, url(s.fg)!) : null,
    blocks: (s.blocks ?? []).slice().sort((a, b) => a.y - b.y),
  })));
}

export function Layers({ s, url }: { s: Slide; url: (p?: string | null) => string | null }) {
  const bg = url(s.bg), fg = url(s.fg);
  return <>{bg && <img alt="" src={bg} loading="lazy" />}{fg && <img alt="" src={fg} loading="lazy" />}</>;
}

/** Aperçu de la grille : MP4 s'il existe, sinon animation en canvas si le contenu est animé, sinon image fixe. */
export function Preview({ item, url, offset }: { item: Item; url: (p?: string | null) => string | null; offset: number }) {
  const s = item.slides?.[0];
  const cv = useRef<HTMLCanvasElement>(null);
  const anim = isAnimated(item) && !!s;
  const vid = (item.videos ?? []).slice(-1)[0];
  const ready = s ? !!url(s.bg) : false;
  useEffect(() => {
    if (!anim || vid || !cv.current || !ready) return;
    let stop: (() => void) | null = null;
    let alive = true;
    loadLayers(item.slides, url).then((L) => {
      if (!alive || !cv.current) return;
      const W = s!.w || L[0].bg.naturalWidth, H = s!.h || L[0].bg.naturalHeight;
      stop = registerPreview(cv.current, L, W, H, isVideoType(item.type) ? 3.5 : 4, PRESETS[(item.preset as 'doux' | 'dyn') || 'doux'], offset);
    }).catch(() => {});
    return () => { alive = false; stop?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anim, vid?.path, ready, item.id, item.slides]);

  if (!s) return <div className="ph">{item.status === 'en_cours' ? 'Claude crée cette créa…' : item.status === 'erreur' ? item.error || 'Erreur' : 'En attente de génération'}</div>;
  if (anim && vid && url(vid.path)) return <video src={url(vid.path)!} muted loop playsInline autoPlay aria-label="Aperçu vidéo" />;
  return <><Layers s={s} url={url} />{anim && <canvas ref={cv} aria-hidden="true" data-fit={isVertical(item.type) || item.type === 'pin' ? 'contain' : 'cover'} />}</>;
}

/* ------------------------------------------------------------ export d'images */
export async function slidePng(s: Slide): Promise<Blob> { return slideImage(s, 'image/png'); }
/** Visuel final d'un écran (fond + calque texte), en PNG ou JPEG. */
export async function slideImage(s: Slide, type: 'image/png' | 'image/jpeg', quality = 0.92): Promise<Blob> {
  const bgUrl = signedUrlNow(s.bg), fgUrl = s.fg ? signedUrlNow(s.fg) : null;
  const bg = await loadImg(s.bg, bgUrl!);
  const fg = s.fg && fgUrl ? await loadImg(s.fg, fgUrl) : null;
  const c = document.createElement('canvas');
  c.width = s.w || bg.naturalWidth; c.height = s.h || bg.naturalHeight;
  const x = c.getContext('2d')!;
  x.drawImage(bg, 0, 0, c.width, c.height);
  if (fg) x.drawImage(fg, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob((b) => r(b!), type, quality));
}
const slug = (s?: string | null) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'luma';
export const itemFolder = (i: Item) => `${String(i.idx).padStart(2, '0')}-${i.network}-${i.type}${i.format === 'carrousel' ? '-carrousel' : ''}${i.rubrique ? '-' + slug(i.rubrique) : ''}`;
export function download(name: string, data: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export async function itemImages(i: Item) {
  if (i.slides.length === 1) return download(`${itemFolder(i)}.png`, await slidePng(i.slides[0]));
  const z = new JSZip();
  for (let k = 0; k < i.slides.length; k++) z.file(`${itemFolder(i)}/slide-${String(k + 1).padStart(2, '0')}.png`, await slidePng(i.slides[k]));
  z.file(`${itemFolder(i)}/legende.txt`, i.caption ?? '');
  download(`${itemFolder(i)}.zip`, await z.generateAsync({ type: 'blob' }));
}
export async function batchZip(name: string, items: Item[], progress: (m: string) => void) {
  const ready = items.filter((i) => i.status === 'pret' && i.slides.length);
  const z = new JSZip();
  let n = 0;
  const tot = ready.reduce((a, i) => a + i.slides.length, 0);
  for (const i of ready) {
    const dir = `${i.network}/${itemFolder(i)}`;
    for (let k = 0; k < i.slides.length; k++) { z.file(`${dir}/slide-${String(k + 1).padStart(2, '0')}.png`, await slidePng(i.slides[k])); progress(`ZIP : ${++n}/${tot} images`); }
    z.file(`${dir}/legende.txt`, i.caption ?? '');
  }
  progress('Compression…');
  download(`luma-${slug(name)}.zip`, await z.generateAsync({ type: 'blob' }));
}
