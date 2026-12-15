import Anthropic from '@anthropic-ai/sdk';
import { supabaseServer } from '@/lib/supabase/server';
import { ACTIONS, describe, runTool, STEP_LABEL, systemPrompt, TOOLS } from '@/lib/server/assistant-tools';

// Assistant IA du studio. Sans état : le navigateur renvoie l'historique complet (format API) à chaque tour.
// Réponse en NDJSON : {t:'text',d} · {t:'step',label} · {t:'confirm',actions} · {t:'messages',messages} · {t:'error',message}
// Les outils de lecture s'exécutent tout de suite ; les actions attendent { decision: 'confirm' | 'cancel' }.

export const maxDuration = 120;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const MAX_ROUNDS = 8;
const MAX_CHARS = 180_000;

type Msg = Anthropic.MessageParam;
type Block = Anthropic.ContentBlockParam;

/** Garde la fin de la conversation, en coupant uniquement avant un message texte de l'utilisateur. */
function trim(messages: Msg[]) {
  let size = 0;
  let start = messages.length;
  for (let k = messages.length - 1; k >= 0; k--) {
    size += JSON.stringify(messages[k].content).length;
    if (size > MAX_CHARS) break;
    start = k;
  }
  const isUserText = (m: Msg) => m.role === 'user' && (typeof m.content === 'string' || (m.content as Block[]).every((b) => b.type === 'text'));
  while (start < messages.length && !isUserText(messages[start])) start++;
  return start < messages.length ? messages.slice(start) : messages.slice(-1);
}
/**
 * Répare l'historique : tout appel d'outil resté sans réponse (carte de confirmation ignorée, coupure)
 * reçoit un résultat « non confirmé », sauf le dernier message qu'on est en train de reprendre.
 */
function repair(messages: Msg[]) {
  const out: Msg[] = [];
  for (let k = 0; k < messages.length; k++) {
    const m = messages[k];
    out.push(m);
    const uses = toolUses(m);
    if (!uses.length || k === messages.length - 1) continue;
    const next = messages[k + 1];
    const answered = new Set(Array.isArray(next?.content) ? (next.content as Block[]).filter((b) => b.type === 'tool_result').map((b) => (b as Anthropic.ToolResultBlockParam).tool_use_id) : []);
    const missing: Block[] = uses.filter((u) => !answered.has(u.id)).map((u) => ({ type: 'tool_result', tool_use_id: u.id, content: 'Non confirmé par l’utilisateur : action non exécutée.' }));
    if (!missing.length) continue;
    if (next?.role === 'user') {
      const rest: Block[] = typeof next.content === 'string' ? [{ type: 'text', text: next.content }] : (next.content as Block[]);
      out.push({ role: 'user', content: [...missing, ...rest] });
      k++;
    } else out.push({ role: 'user', content: missing });
  }
  return out;
}
const toolUses = (m?: Msg) => (m && m.role === 'assistant' && Array.isArray(m.content) ? (m.content as Block[]).filter((b): b is Anthropic.ToolUseBlockParam => b.type === 'tool_use') : []);
const resultText = (v: unknown) => { const s = JSON.stringify(v); return s.length > 60_000 ? s.slice(0, 60_000) + '…(tronqué)' : s; };

export async function POST(request: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return Response.json({ error: 'non_connecte' }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'non_configure', message: 'Ajoute la variable ANTHROPIC_API_KEY dans Vercel puis redéploie.' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const incoming: Msg[] = Array.isArray(body?.messages) ? body.messages : [];
  if (!incoming.length) return Response.json({ error: 'Conversation vide.' }, { status: 400 });
  const decision: 'confirm' | 'cancel' | null = body?.decision === 'confirm' || body?.decision === 'cancel' ? body.decision : null;
  const path = typeof body?.path === 'string' ? body.path.slice(0, 120) : '/';
  const ctx = { db: supabase, userId: auth.user.id };
  const client = new Anthropic();

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
      const messages = repair(incoming.filter((m) => (m.role === 'user' || m.role === 'assistant') && (typeof m.content === 'string' || Array.isArray(m.content))));
      const added = () => messages;
      try {
        // Reprise après une demande de confirmation : on exécute (ou non) les outils du dernier tour.
        const pending = toolUses(messages[messages.length - 1]);
        if (pending.length) {
          const results: Block[] = [];
          for (const tu of pending) {
            const isAction = ACTIONS.has(tu.name);
            if (isAction && decision !== 'confirm') {
              results.push({ type: 'tool_result', tool_use_id: tu.id, content: 'Action annulée par l’utilisateur : ne la relance pas.' });
              continue;
            }
            if (isAction) send({ t: 'step', label: describe(tu.name, tu.input as Record<string, unknown>).title });
            try {
              results.push({ type: 'tool_result', tool_use_id: tu.id, content: resultText(await runTool(ctx, tu.name, tu.input as Record<string, unknown>)) });
            } catch (e) {
              results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: e instanceof Error ? e.message : String(e) });
            }
          }
          messages.push({ role: 'user', content: results });
        }

        for (let round = 0; round < MAX_ROUNDS; round++) {
          if (round > 0 || pending.length) send({ t: 'text', d: '\n\n' });
          const s = client.messages.stream({
            model: MODEL,
            max_tokens: 4096,
            system: [{ type: 'text', text: systemPrompt(path, auth.user.email ?? ''), cache_control: { type: 'ephemeral' } }],
            tools: TOOLS.map((t, k) => (k === TOOLS.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t)) as unknown as Anthropic.Tool[],
            messages: trim(messages),
          });
          s.on('text', (d) => send({ t: 'text', d }));
          const final = await s.finalMessage();
          messages.push({ role: 'assistant', content: final.content as Block[] });
          const uses = toolUses(messages[messages.length - 1]);
          if (final.stop_reason !== 'tool_use' || !uses.length) break;

          const actions = uses.filter((u) => ACTIONS.has(u.name));
          if (actions.length) {
            // On s'arrête : le navigateur affiche la carte de confirmation et rappelle avec decision.
            send({ t: 'confirm', actions: actions.map((u) => ({ id: u.id, name: u.name, ...describe(u.name, u.input as Record<string, unknown>) })) });
            break;
          }
          const results: Block[] = [];
          for (const tu of uses) {
            send({ t: 'step', label: STEP_LABEL[tu.name] ?? 'Je consulte le studio' });
            try {
              results.push({ type: 'tool_result', tool_use_id: tu.id, content: resultText(await runTool(ctx, tu.name, tu.input as Record<string, unknown>)) });
            } catch (e) {
              results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: e instanceof Error ? e.message : String(e) });
            }
          }
          messages.push({ role: 'user', content: results });
          if (round === MAX_ROUNDS - 1) send({ t: 'text', d: '\n\n_(J’ai atteint ma limite de recherches pour cette question : reformule ou précise si besoin.)_' });
        }
      } catch (e) {
        const msg = e instanceof Anthropic.APIError
          ? e.status === 401 ? 'Clé API Anthropic refusée : vérifie ANTHROPIC_API_KEY dans Vercel.'
            : e.status === 429 ? 'Trop de demandes pour le moment, réessaie dans une minute.'
            : `Erreur de l’API Claude (${e.status ?? '?'}) : ${e.message}`
          : e instanceof Error ? e.message : String(e);
        send({ t: 'error', message: msg });
      }
      send({ t: 'messages', messages: added() });
      controller.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
