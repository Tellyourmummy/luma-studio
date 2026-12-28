'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { KIND, NET, ST, kindOf, type Network } from '@/lib/constants';
import { AssistantToggle } from './Assistant';

/* ------------------------------------------------------------ toast */
const ToastCtx = createContext<(m: string, ms?: number) => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string, ms = 3500) => {
    setMsg(m);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setMsg(null), ms);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ------------------------------------------------------------ dialog */
export function Dialog({ title, onClose, children, narrow, extra }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; narrow?: boolean; extra?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  // À l'ouverture seulement : une mise à jour en temps réel ne doit pas déplacer le focus pendant la saisie.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', k);
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    return () => document.removeEventListener('keydown', k);
  }, []);
  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`dlg ${narrow ? 'narrow' : ''}`} role="dialog" aria-modal="true" ref={ref}>
        <header><h2>{title}</h2>{extra}<button className="x" type="button" onClick={onClose} aria-label="Fermer">✕</button></header>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ petits éléments */
export function Status({ s, label }: { s: string; label?: string }) {
  return <span className={`st ${s}`}>{label ?? ST[s] ?? s}</span>;
}
export function TypeTag({ type, format }: { type: string; format?: string | null }) {
  const k = kindOf(type, format);
  return <span className="ty"><i style={{ background: KIND[k].color }} />{KIND[k].label}{k === 'story' ? ' ×3' : ''}</span>;
}
export function NetTag({ n }: { n: Network }) {
  return <span className="net" style={{ ['--nc' as string]: NET[n].color }}>{NET[n].label}</span>;
}
/** Texte avec *italique* (pour les accroches). */
export function Ital({ text }: { text?: string | null }) {
  const parts = String(text ?? '').split(/(\*[^*]+\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : <span key={i}>{p}</span>))}</>;
}
export function Kpi({ n, label, color }: { n: React.ReactNode; label: string; color?: string }) {
  return <div className="kpi"><b style={color ? { color } : undefined}>{n}</b><span>{label}</span></div>;
}
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}
/** Bouton qui demande un second clic pour confirmer (suppression). */
export function ConfirmButton({ onConfirm, children, className = 'sm ghost', label = 'Confirmer ?' }: { onConfirm: () => void; children: React.ReactNode; className?: string; label?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return <button type="button" className={armed ? 'sm danger' : className} onClick={() => (armed ? onConfirm() : setArmed(true))}>{armed ? label : children}</button>;
}
export function Bar({ crumb, title, children }: { crumb?: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="bar">
      <div className="tt">{crumb && <span className="crumb">{crumb}</span>}<h1>{title}</h1></div>
      <div className="tools">{children}<AssistantToggle /></div>
    </header>
  );
}
