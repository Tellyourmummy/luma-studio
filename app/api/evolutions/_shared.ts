import 'server-only';
import { supabaseServer } from '@/lib/supabase/server';

/** Utilisateur connecté + son nom affichable (pour le fil d'échanges). */
export async function who() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: p } = await supabase.from('profiles').select('full_name,email').eq('id', data.user.id).maybeSingle();
  const name = p?.full_name || (p?.email ?? data.user.email ?? '').split('@')[0] || 'Équipe';
  return { supabase, user: data.user, name };
}
export const msg = (by: 'equipe' | 'claude', name: string, text: string) => ({ by, name, text: text.trim().slice(0, 8000), at: new Date().toISOString() });
