'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowUp, Check, Loader2, Plus, Sparkles, Square, X } from 'lucide-react';

// Assistant IA : panneau latéral accessible depuis toutes les pages (bouton en haut à droite, ou Ctrl/⌘ + J).
// L'historique (format API) vit dans le navigateur, le temps de la session de l'onglet.

type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean };
type Msg = { role: 'user' | 'assistant'; content: string | Block[] };
type PendingAction = { id: string; name: string; title: string; details: string[] };
type Ctx = { open: boolean; toggle: () => void; setOpen: (v: boolean) => void };

const AssistantCtx = createContext<Ctx | null>(null);
export const useAssistant = () => useContext(AssistantCtx);

const READ_LABEL: Record<string, string> = {
  vue_ensemble: 'Vue d’ensemble du studio', lire_mois: 'Stratégie du mois', lire_batch: 'Batch', rechercher_contenus: 'Recherche', statistiques_performance: 'Statistiques',
};
const ACTION_LABEL: Record<string, string> = {
  modifier_brief: 'Brief modifié', statut_propositions: 'Propositions mises à jour', modifier_proposition: 'Proposition modifiée', ajouter_proposition: 'Proposition ajoutée',
  lancer_strategie: 'Stratégie lancée', lancer_production: 'Production lancée', relancer_batch: 'Génération relancée', demander_modification: 'Modification demandée',
};
const SUGGESTIONS = [
  'Qu’est-ce qui attend une action de ma part ?',
  'Fais-moi la synthèse de la stratégie du mois prochain',
  'Où en est la production des visuels ?',
  'Quels sujets et formats reviennent le plus dans nos stratégies ?',
];

export function AssistantProvider({ email, children }: { email: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { if (sessionStorage.getItem('luma-ai-open') === '1') setOpen(true); } catch { /* stockage indisponible */ }
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem('luma-ai-open', open ? '1' : '0'); } catch { /* idem */ }
  }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setOpen((v) => !v); }
      if (e.key === 'Escape' && open && document.activeElement?.closest('.aipanel')) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const value = useMemo(() => ({ open, setOpen, toggle: () => setOpen((v) => !v) }), [open]);
  return (
    <AssistantCtx.Provider value={value}>
      <div className={`app ${open ? 'with-ai' : ''}`}>
        {children}
        {open && <AssistantPanel email={email} onClose={() => setOpen(false)} />}
      </div>
    </AssistantCtx.Provider>
  );
}

/** Bouton « Assistant » affiché à droite de chaque barre de page. */
export function AssistantToggle() {
  const a = useAssistant();
  if (!a) return null;
  return (
    <button type="button" className={`aitoggle ${a.open ? 'on' : ''}`} onClick={a.toggle} aria-pressed={a.open} title="Assistant (Ctrl/⌘ + J)">
      <Sparkles size={16} />Assistant
    </button>
  );
}

function Md({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        a: ({ href = '', children }) => href.startsWith('/') && !href.startsWith('//')
          ? <Link href={href}>{children}</Link>
          : <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
      }}>{text}</ReactMarkdown>
    </div>
  );
}

function AssistantPanel({ email, onClose }: { email: string; onClose: () => void }) {
  const path = usePathname();
  const key = `luma-ai:${email}`;
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pending, setPending] = useState<PendingAction[] | null>(null);
  const [live, setLive] = useState<{ text: string; steps: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (s?.messages) { setMessages(s.messages); setPending(s.pending ?? null); }
    } catch { /* rien */ }
    field.current?.focus();
  }, [key]);
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify({ messages, pending })); } catch { /* quota */ }
  }, [key, messages, pending]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [messages, live, pending, error]);

  const run = useCallback(async (history: Msg[], decision?: 'confirm' | 'cancel') => {
    setError(null); setPending(null); setLive({ text: '', steps: [] });
    const ctrl = new AbortController();
    abort.current = ctrl;
    let final: Msg[] | null = null;
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ messages: history, decision, path }),
      });
      if (!res.ok || !res.body) {
        const b = await res.json().catch(() => ({}));
        throw new Error(b.message || b.error || `Erreur ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.t === 'text') setLive((l) => ({ text: (l?.text ?? '') + ev.d, steps: l?.steps ?? [] }));
          else if (ev.t === 'step') setLive((l) => ({ text: l?.text ?? '', steps: [...(l?.steps ?? []), ev.label] }));
          else if (ev.t === 'confirm') setPending(ev.actions);
          else if (ev.t === 'error') setError(ev.message);
          else if (ev.t === 'messages') final = ev.messages;
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof Error ? e.message : String(e));
    }
    setMessages(final ?? history);
    setLive(null);
    abort.current = null;
  }, [path]);

  function send(text: string) {
    const t = text.trim();
    if (!t || live) return;
    setInput('');
    run([...messages, { role: 'user', content: t }]);
  }
  function reset() {
    abort.current?.abort();
    setMessages([]); setPending(null); setError(null); setLive(null);
    try { sessionStorage.removeItem(key); } catch { /* rien */ }
    field.current?.focus();
  }

  // Résultats d'outils par id, pour afficher « fait / annulé / échec » sur les actions.
  const results = useMemo(() => {
    const r: Record<string, { error: boolean; cancelled: boolean }> = {};
    for (const m of messages) if (m.role === 'user' && Array.isArray(m.content)) for (const b of m.content) {
      if (b.type === 'tool_result' && b.tool_use_id) {
        const c = typeof b.content === 'string' ? b.content : '';
        r[b.tool_use_id] = { error: !!b.is_error, cancelled: /annulée|Non confirmé/.test(c) };
      }
    }
    return r;
  }, [messages]);

  const view = messages.flatMap((m, k) => {
    if (m.role === 'user') {
      const text = typeof m.content === 'string' ? m.content : m.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      return text ? [<div key={k} className="aimsg me">{text}</div>] : [];
    }
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    return blocks.map((b, j) => {
      if (b.type === 'text' && b.text?.trim()) return <div key={`${k}-${j}`} className="aimsg ai"><Md text={b.text} /></div>;
      if (b.type === 'tool_use' && b.name) {
        const res = b.id ? results[b.id] : undefined;
        if (ACTION_LABEL[b.name]) {
          if (!res) return null;
          return <div key={`${k}-${j}`} className={`aichip act ${res.error ? 'err' : res.cancelled ? 'off' : 'ok'}`}>
            {res.error ? <X size={13} /> : res.cancelled ? <X size={13} /> : <Check size={13} />}
            {res.cancelled ? 'Action annulée' : res.error ? 'Action en échec' : ACTION_LABEL[b.name]}
          </div>;
        }
        return <div key={`${k}-${j}`} className="aichip">{READ_LABEL[b.name] ?? 'Studio'} consulté</div>;
      }
      return null;
    });
  });

  return (
    <aside className="aipanel" aria-label="Assistant">
      <header>
        <span className="t"><Sparkles size={16} />Assistant</span>
        <span className="sp" />
        <button type="button" className="ghost sm" onClick={reset} title="Nouvelle conversation" aria-label="Nouvelle conversation"><Plus size={16} /></button>
        <button type="button" className="ghost sm" onClick={onClose} title="Fermer (Échap)" aria-label="Fermer l’assistant"><X size={16} /></button>
      </header>
      <div className="aibody" ref={scroller} aria-live="polite">
        {!messages.length && !live && (
          <div className="aiempty">
            <p>Pose une question sur tout le studio : stratégies, propositions, production, réglages. Je peux aussi agir (écrire un brief, retenir des propositions, lancer une stratégie…) après ta confirmation.</p>
            <div className="aisugg">{SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {view}
        {live && (
          <>
            {live.steps.map((s, i) => <div key={i} className="aichip">{s}…</div>)}
            {live.text ? <div className="aimsg ai"><Md text={live.text} /></div> : <div className="aithink"><Loader2 size={14} className="spin" />Je réfléchis…</div>}
          </>
        )}
        {pending && !live && (
          <div className="aiconfirm" role="group" aria-label="Action à confirmer">
            <b>{pending.length > 1 ? 'Actions à confirmer' : 'Action à confirmer'}</b>
            <ul>{pending.map((a) => (
              <li key={a.id}>{a.title}{a.details.length > 0 && <ul>{a.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}</li>
            ))}</ul>
            <div className="acts">
              <button type="button" className="pri sm" onClick={() => run(messages, 'confirm')}>Confirmer</button>
              <button type="button" className="sm" onClick={() => run(messages, 'cancel')}>Annuler</button>
            </div>
          </div>
        )}
        {error && <div className="errbox">{error}</div>}
      </div>
      <form className="aiform" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <textarea ref={field} rows={2} value={input} placeholder={pending ? 'Ou précise ta demande…' : 'Demande une synthèse, une analyse, une action…'}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }} />
        {live
          ? <button type="button" className="sm" onClick={() => abort.current?.abort()} aria-label="Arrêter"><Square size={14} /></button>
          : <button type="submit" className="pri sm" disabled={!input.trim()} aria-label="Envoyer"><ArrowUp size={16} /></button>}
      </form>
    </aside>
  );
}
