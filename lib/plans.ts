'use client';
import { supabase } from './supabase/client';
import { monthFromId, type Network, type Rhythm } from './constants';
import type { Brief, Plan } from './types';

export const ALL_NETWORKS: Network[] = ['instagram', 'tiktok', 'pinterest'];
export const emptyBrief = (rhythm: Rhythm = 'standard'): Brief => ({ topics: [], recos: '', avoid: '', rhythm, networks: [...ALL_NETWORKS] });
export const briefOf = (p?: Plan | null): Brief => ({ ...emptyBrief(), ...(p?.brief ?? {}) });

/** Crée le plan du mois s'il n'existe pas encore (statut « brouillon »). */
export async function ensurePlan(id: string, plans: Plan[], patch: Partial<Plan> = {}) {
  if (plans.some((p) => p.id === id)) {
    if (Object.keys(patch).length) {
      const { error } = await supabase().from('plans').update(patch).eq('id', id);
      if (error) throw error;
    }
    return;
  }
  const m = monthFromId(id);
  if (!m) throw new Error('Mois invalide');
  const { data: s } = await supabase().from('settings').select('default_rhythm').eq('id', 1).maybeSingle();
  const { error } = await supabase().from('plans').insert({
    id, year: m.year, month_index: m.monthIndex, month: m.month, name: `Stratégie ${m.month}`, status: 'brouillon',
    brief: emptyBrief((s?.default_rhythm as Rhythm) ?? 'standard'), ...patch,
  });
  if (error) throw error;
}
