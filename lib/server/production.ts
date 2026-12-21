import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { plain } from '@/lib/constants';
import type { Brief, Plan, Proposal } from '@/lib/types';

/**
 * Envoie en production les propositions retenues d'un mois qui ne sont pas encore dans un batch
 * (même logique que le bouton « Lancer la production » de la page du mois). Retourne le batch.
 */
export async function addRetainedToBatch(supabase: SupabaseClient, planId: string) {
  const { data: p, error: pe } = await supabase.from('plans').select('*').eq('id', planId).maybeSingle<Plan>();
  if (pe) throw new Error(pe.message);
  if (!p) throw new Error('Mois introuvable.');
  const { data: list, error: le } = await supabase.from('proposals').select('*').eq('plan_id', planId).eq('status', 'retenue').is('item_id', null).order('date').order('time');
  if (le) throw new Error(le.message);
  const toAdd = (list ?? []) as Proposal[];
  if (!toAdd.length) throw new Error('Aucune proposition retenue à envoyer en production pour ce mois.');

  let batchId = p.batch_id;
  let base = 0;
  if (batchId) {
    const { data } = await supabase.from('batches').select('item_count').eq('id', batchId).maybeSingle();
    if (!data) batchId = null; else base = data.item_count ?? 0;
  }
  if (!batchId) {
    batchId = 'b' + Date.now().toString(36);
    const { error } = await supabase.from('batches').insert({ id: batchId, name: p.name || `Stratégie ${p.month}`, month: p.month, source: `Stratégie ${p.month}`, plan_id: p.id, item_count: 0 });
    if (error) throw new Error(error.message);
  }
  const brief = Object.assign({ topics: [] }, p.brief ?? {}) as Brief;
  const topicById = Object.fromEntries((brief.topics ?? []).map((t) => [t.id, t]));
  const rows = toAdd.map((x, k) => {
    const t = x.topic_id ? topicById[x.topic_id] : null;
    const notes = [x.notes, t ? `Sujet imposé : ${t.title}${t.details ? ` (${t.details})` : ''}` : '', x.hook ? `Accroche proposée : ${plain(x.hook)}` : '', x.trend ? `Tendance : ${x.trend}` : '', x.objective ? `Objectif : ${x.objective}` : '', x.pillar ? `Pilier : ${x.pillar}` : ''].filter(Boolean).join(' · ');
    return {
      id: `${batchId}-${String(base + k + 1).padStart(3, '0')}`, batch_id: batchId, idx: base + k + 1, network: x.network, type: x.type, format: x.format,
      caption: x.caption, ...(x.pin_title ? { pin_title: x.pin_title } : {}), hook: x.hook, month: p.month, date_iso: x.date, time: x.time, notes, proposal_id: x.id,
      animated: x.type === 'reel' || x.type === 'video',
    };
  });
  const { error: e1 } = await supabase.from('items').insert(rows);
  if (e1) throw new Error(e1.message);
  for (let k = 0; k < rows.length; k++) await supabase.from('proposals').update({ item_id: rows[k].id, batch_id: batchId }).eq('id', toAdd[k].id);
  await supabase.from('batches').update({ item_count: base + rows.length }).eq('id', batchId);
  if (p.status !== 'converti' || p.batch_id !== batchId) await supabase.from('plans').update({ status: 'converti', batch_id: batchId }).eq('id', p.id);
  return { batchId, added: rows.length };
}
