'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase/client';

type Row = { id: string | number };

/**
 * Charge une table et la garde à jour en temps réel.
 * `eq` filtre sur une colonne (ex. ['batch_id', 'b123']).
 */
export function useLive<T extends Row>(table: string, opts: { eq?: [string, string | number]; order?: string; ascending?: boolean; enabled?: boolean } = {}) {
  const { eq, order, ascending = true, enabled = true } = opts;
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const key = `${table}:${eq?.join('=') ?? ''}:${order ?? ''}:${ascending}:${enabled}`;

  useEffect(() => {
    if (!enabled) { setRows([]); setLoading(false); return; }
    let alive = true;
    const sb = supabase();
    setLoading(true);
    let q = sb.from(table).select('*');
    if (eq) q = q.eq(eq[0], eq[1]);
    if (order) q = q.order(order, { ascending });
    q.then(({ data, error }) => {
      if (!alive) return;
      if (error) setError(error.message);
      else setRows((data ?? []) as T[]);
      setLoading(false);
    });
    const channel = sb
      .channel(`live-${key}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(eq ? { filter: `${eq[0]}=eq.${eq[1]}` } : {}) }, (payload) => {
        setRows((prev) => {
          if (payload.eventType === 'DELETE') return prev.filter((r) => r.id !== (payload.old as Row).id);
          const row = payload.new as T;
          const i = prev.findIndex((r) => r.id === row.id);
          if (i === -1) return [...prev, row];
          const next = prev.slice();
          next[i] = row;
          return next;
        });
      })
      .subscribe();
    return () => { alive = false; sb.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { rows, loading, error, setRows };
}

/** URLs signées (1 h) pour des fichiers du bucket « media », demandées par lots et mises en cache. */
const urlCache = new Map<string, { url: string; exp: number }>();
export function useSignedUrls(paths: (string | null | undefined)[]) {
  const wanted = Array.from(new Set(paths.filter((p): p is string => !!p)));
  const sig = wanted.sort().join('|');
  const [, force] = useState(0);
  const inflight = useRef(new Set<string>());

  useEffect(() => {
    const now = Date.now();
    const missing = wanted.filter((p) => { const c = urlCache.get(p); return (!c || c.exp < now + 60_000) && !inflight.current.has(p); });
    if (!missing.length) return;
    missing.forEach((p) => inflight.current.add(p));
    (async () => {
      for (let i = 0; i < missing.length; i += 100) {
        const chunk = missing.slice(i, i + 100);
        const { data } = await supabase().storage.from('media').createSignedUrls(chunk, 3600);
        (data ?? []).forEach((d) => { if (d.signedUrl && d.path) urlCache.set(d.path, { url: d.signedUrl, exp: Date.now() + 3600_000 }); });
      }
      missing.forEach((p) => inflight.current.delete(p));
      force((n) => n + 1);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  return (p?: string | null) => (p ? urlCache.get(p)?.url ?? null : null);
}
export function signedUrlNow(p: string) { return urlCache.get(p)?.url ?? null; }
/** Moment où le lien en cache a été signé (null si aucun). */
export function urlSignedAt(p: string) { const c = urlCache.get(p); return c ? c.exp - 3600_000 : null; }
/** Remplace les liens en cache : à utiliser quand un fichier a été réécrit au même chemin. */
export async function refreshSignedUrls(paths: (string | null | undefined)[]) {
  const list = Array.from(new Set(paths.filter((p): p is string => !!p)));
  if (!list.length) return;
  const { data, error } = await supabase().storage.from('media').createSignedUrls(list, 3600);
  if (error) throw new Error('Lecture des visuels impossible : ' + error.message);
  (data ?? []).forEach((d) => { if (d.signedUrl && d.path) urlCache.set(d.path, { url: d.signedUrl, exp: Date.now() + 3600_000 }); });
}
