import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aggregates, posts } from './buffer';
import { readCfg } from './publish';

const DAY = 86_400_000;
type Net = 'instagram' | 'facebook' | 'tiktok' | 'pinterest';

/** Rafraîchit les posts Buffer (60 j avant / 60 j après) et les statistiques 30 j vs 30 j précédents. */
export async function syncBuffer(db: SupabaseClient, opts: { force?: boolean } = {}) {
  const cfg = await readCfg(db);
  if (!cfg.organization_id || !cfg.channels || !Object.values(cfg.channels).some(Boolean)) return { skipped: 'non_configure' as const };
  if (!opts.force && cfg.last_sync && Date.now() - new Date(cfg.last_sync).getTime() < 10 * 60_000) return { skipped: 'recent' as const, last_sync: cfg.last_sync };

  const nets = (Object.entries(cfg.channels) as [Net, string | undefined][]).filter(([, id]) => !!id) as [Net, string][];
  const byChannel = Object.fromEntries(nets.map(([n, id]) => [id, n]));
  const now = new Date();
  const saveCfg = async (patch: Record<string, unknown>) => db.from('settings').update({ buffer: { ...(await readCfg(db)), ...patch } }).eq('id', 1);

  try {
    // 1. Statistiques agrégées (une seule requête).
    const wanted = nets.flatMap(([n, id]) => [
      { alias: `${n}_courante`, channelId: id, start: new Date(now.getTime() - 30 * DAY), end: now },
      { alias: `${n}_precedente`, channelId: id, start: new Date(now.getTime() - 60 * DAY), end: new Date(now.getTime() - 30 * DAY) },
    ]);
    const agg = await aggregates(cfg.organization_id, wanted);
    const stats = wanted.map((w) => {
      const r = agg[w.alias];
      const [network, period] = w.alias.split('_');
      return {
        id: `${network}:${period}`, network, period, start_at: w.start.toISOString(), end_at: w.end.toISOString(),
        metrics: Object.fromEntries((r?.metrics ?? []).map((m) => [m.type, m.value])), metrics_updated_at: r?.metricsUpdatedAt ?? null, synced_at: now.toISOString(),
      };
    });
    const { error: se } = await db.from('buffer_stats').upsert(stats);
    if (se) throw new Error(se.message);

    // 2. Posts (publiés et à venir) avec leurs statistiques.
    const list = await posts(cfg.organization_id, nets.map(([, id]) => id), new Date(now.getTime() - 60 * DAY), new Date(now.getTime() + 60 * DAY));
    const { data: linked } = await db.from('items').select('id,buffer_post_ids,buffer_status').neq('buffer_post_ids', '{}');
    const itemOf: Record<string, string> = {};
    for (const it of linked ?? []) for (const p of it.buffer_post_ids ?? []) itemOf[p] = it.id;
    const rows = list.map((p) => ({
      id: p.id, item_id: itemOf[p.id] ?? null, channel_id: p.channelId, network: byChannel[p.channelId] ?? p.channelService, status: p.status,
      due_at: p.dueAt, sent_at: p.sentAt, text: (p.text ?? '').slice(0, 1000), external_link: p.externalLink,
      metrics: Object.fromEntries((p.metrics ?? []).map((m) => [m.type, m.value])), metrics_updated_at: p.metricsUpdatedAt, synced_at: now.toISOString(),
    }));
    for (let k = 0; k < rows.length; k += 200) {
      const { error } = await db.from('buffer_posts').upsert(rows.slice(k, k + 200));
      if (error) throw new Error(error.message);
    }

    // 3. État des contenus du studio : publié / en échec.
    const status: Record<string, string> = Object.fromEntries(list.map((p) => [p.id, p.status]));
    for (const it of linked ?? []) {
      const sts = (it.buffer_post_ids ?? []).map((p: string) => status[p]).filter(Boolean);
      if (!sts.length) continue;
      const next = sts.includes('error') ? 'erreur' : sts.every((s: string) => s === 'sent') ? 'publie' : 'planifie';
      if (next !== it.buffer_status) {
        await db.from('items').update({ buffer_status: next, buffer_error: next === 'erreur' ? 'La publication a échoué dans Buffer : ouvre Buffer pour voir la raison.' : null }).eq('id', it.id);
      }
    }
    await saveCfg({ last_sync: now.toISOString(), last_sync_error: null });
    return { ok: true as const, posts: rows.length, stats: stats.length, last_sync: now.toISOString() };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await saveCfg({ last_sync_error: msg });
    throw e;
  }
}
