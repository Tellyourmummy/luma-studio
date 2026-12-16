import { NextResponse } from 'next/server';
import { BufferError } from '@/lib/server/buffer';
import { pinterestBoards, resolveBoard } from '@/lib/server/pin-board';
import { readCfg } from '@/lib/server/publish';
import type { Item } from '@/lib/types';
import { fail, session, unauthorized } from '../_auth';

export const maxDuration = 60;

// Tableaux du compte Pinterest (pour choisir à la main dans Publication) et mode de choix.
export async function GET() {
  const s = await session();
  if (!s) return unauthorized();
  try {
    const cfg = await readCfg(s.db);
    return NextResponse.json({ mode: cfg.pinterest_board_mode ?? 'auto', boards: await pinterestBoards(cfg) });
  } catch (e) { return fail(e); }
}

/**
 * { item_ids, board } — board = 'auto' : Claude choisit (ou rechoisit) d'après le contenu ;
 * board = identifiant d'un tableau : choix de l'équipe, que Claude ne changera plus.
 */
export async function POST(request: Request) {
  const s = await session();
  if (!s) return unauthorized();
  try {
    const body = await request.json().catch(() => ({}));
    const ids: string[] = (Array.isArray(body?.item_ids) ? body.item_ids : []).map(String).slice(0, 40);
    const board = String(body?.board ?? '');
    if (!ids.length || !board) return NextResponse.json({ error: 'Demande incomplète.' }, { status: 400 });
    const cfg = await readCfg(s.db);
    const { data, error } = await s.db.from('items').select('*').in('id', ids).eq('network', 'pinterest');
    if (error) throw new BufferError(/pin_board/.test(error.message) ? 'Lance d’abord la migration 0010_tableaux_pinterest.sql dans Supabase.' : error.message, 409, 'migration');
    const items = (data ?? []) as Item[];
    const locked = items.filter((i) => i.buffer_status === 'planifie' || i.buffer_status === 'publie' || i.buffer_status === 'en_cours');
    const todo = items.filter((i) => !locked.includes(i));
    const out: Record<string, unknown> = {};
    if (board === 'auto') {
      // Quelques choix en parallèle : un appel court à Claude par épingle.
      for (let k = 0; k < todo.length; k += 4) {
        await Promise.all(todo.slice(k, k + 4).map(async (i) => {
          try { out[i.id] = await resolveBoard(s.db, cfg, { ...i, pin_board: null }, { force: true }); }
          catch (e) { out[i.id] = { error: e instanceof Error ? e.message : String(e) }; }
        }));
      }
    } else {
      const b = (await pinterestBoards(cfg)).find((x) => x.serviceId === board);
      if (!b) return NextResponse.json({ error: 'Tableau inconnu.' }, { status: 400 });
      const pick = { id: b.serviceId, name: b.name, by: 'equipe' as const, reason: null };
      if (todo.length) {
        const { error: ue } = await s.db.from('items').update({ pin_board: pick }).in('id', todo.map((i) => i.id));
        if (ue) throw new BufferError(ue.message, 500);
      }
      for (const i of todo) out[i.id] = pick;
    }
    return NextResponse.json({ boards: out, locked: locked.map((i) => i.id) });
  } catch (e) { return fail(e); }
}
