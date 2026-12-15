'use client';
import { supabase } from './supabase/client';
import { DEFAULT_NETWORKS, monthFromId, type Network, type Rhythm } from './constants';
import type { Brief, Plan } from './types';

export const ALL_NETWORKS: Network[] = ['instagram', 'facebook', 'tiktok', 'pinterest'];
export const emptyBrief = (rhythm: Rhythm = 'standard', networks: Network[] = DEFAULT_NETWORKS): Brief => ({ topics: [], recos: '', avoid: '', rhythm, networks: [...networks] });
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
  const { data: s } = await supabase().from('settings').select('*').eq('id', 1).maybeSingle();
  const { error } = await supabase().from('plans').insert({
    id, year: m.year, month_index: m.monthIndex, month: m.month, name: `Stratégie ${m.month}`, status: 'brouillon',
    brief: emptyBrief((s?.default_rhythm as Rhythm) ?? 'standard', (s?.networks as Network[] | undefined)?.length ? (s!.networks as Network[]) : DEFAULT_NETWORKS), ...patch,
  });
  if (error) throw error;
}
