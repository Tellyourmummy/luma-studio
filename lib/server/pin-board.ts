import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';
import { plain } from '@/lib/constants';
import type { Item, PinBoard } from '@/lib/types';
import { BufferError, channels } from './buffer';
import type { BufferCfg } from './publish';

export type Board = { serviceId: string; name: string };

/** Tableaux du compte Pinterest associé dans Réglages → Buffer. */
export async function pinterestBoards(cfg: BufferCfg): Promise<Board[]> {
  if (!cfg.organization_id || !cfg.channels?.pinterest) throw new BufferError('Associe d’abord le compte Pinterest dans Réglages → Buffer.', 400, 'config');
  const ch = (await channels(cfg.organization_id)).find((c) => c.id === cfg.channels!.pinterest);
  return ch?.boards ?? [];
}

const MODEL = process.env.ANTHROPIC_FAST_MODEL || 'claude-haiku-5-5';

/**
 * Claude lit l'épingle (accroche, légende, rubrique) et choisit le tableau dont le thème lui correspond le mieux.
 * Renvoie null si l'IA n'est pas disponible ; le choix est toujours un des tableaux existants.
 */
export async function chooseBoard(item: Pick<Item, 'hook' | 'caption' | 'rubrique' | 'format' | 'type'>, boards: Board[]): Promise<PinBoard | null> {
  if (!boards.length) return null;
  if (boards.length === 1) return { id: boards[0].serviceId, name: boards[0].name, by: 'claude', reason: 'Seul tableau du compte.' };
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const client = new Anthropic();
  const list = boards.map((b, k) => `${k + 1}. ${b.name}`).join('\n');
  const pin = [`Titre / accroche : ${plain(item.hook) || '—'}`, `Rubrique : ${item.rubrique || '—'}`, `Description : ${String(item.caption ?? '').slice(0, 1500) || '—'}`].join('\n');
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 300,
    system: 'Tu ranges les épingles Pinterest de Luma (bien-être, confiance en soi, vie amoureuse des femmes) dans le tableau thématique le plus pertinent pour la recherche Pinterest. Choisis d’après le sujet réel de l’épingle, pas d’après un mot isolé. Si plusieurs tableaux conviennent, prends le plus précis.',
    messages: [{ role: 'user', content: `Tableaux disponibles :\n${list}\n\nÉpingle :\n${pin}` }],
    tools: [{
      name: 'choisir_tableau',
      description: 'Enregistre le tableau choisi pour cette épingle.',
      input_schema: {
        type: 'object',
        properties: {
          numero: { type: 'integer', minimum: 1, maximum: boards.length, description: 'Numéro du tableau dans la liste.' },
          raison: { type: 'string', description: 'Une phrase courte : pourquoi ce tableau.' },
        },
        required: ['numero', 'raison'],
      },
    }],
    tool_choice: { type: 'tool', name: 'choisir_tableau' },
  });
  const use = res.content.find((b) => b.type === 'tool_use') as Anthropic.ToolUseBlock | undefined;
  const input = (use?.input ?? {}) as { numero?: number; raison?: string };
  const b = boards[Math.round(Number(input.numero)) - 1];
  if (!b) return null;
  return { id: b.serviceId, name: b.name, by: 'claude', reason: String(input.raison ?? '').slice(0, 240) || null };
}

/**
 * Tableau à utiliser pour une épingle : choix manuel de l'équipe > choix déjà fait par Claude > nouveau choix de Claude
 * (mode automatique) > tableau par défaut. Le choix est enregistré sur le contenu.
 */
export async function resolveBoard(db: SupabaseClient, cfg: BufferCfg, item: Item, opts: { force?: boolean } = {}): Promise<PinBoard> {
  const fixed = cfg.pinterest_board_mode === 'fixe';
  const keep = item.pin_board && (item.pin_board.by === 'equipe' || (!opts.force && !fixed));
  if (keep && item.pin_board) return item.pin_board;
  let boards: Board[] = [];
  try { boards = await pinterestBoards(cfg); } catch (e) { if (!cfg.pinterest_board) throw e; }
  let pick: PinBoard | null = null;
  if (!fixed) pick = await chooseBoard(item, boards).catch(() => null);
  if (!pick && cfg.pinterest_board) {
    const d = boards.find((b) => b.serviceId === cfg.pinterest_board);
    pick = { id: cfg.pinterest_board, name: d?.name ?? 'Tableau par défaut', by: 'claude', reason: fixed ? 'Tableau unique choisi dans les réglages.' : 'Tableau par défaut (choix automatique indisponible).' };
  }
  if (!pick) throw new BufferError(fixed ? 'Choisis le tableau Pinterest dans Réglages → Buffer.' : 'Choix du tableau Pinterest impossible (clé ANTHROPIC_API_KEY manquante ?) : choisis un tableau par défaut dans Réglages → Buffer.', 400, 'config');
  await db.from('items').update({ pin_board: pick }).eq('id', item.id);
  return pick;
}
