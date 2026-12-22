'use client';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/ui';
import { fmtAgo } from '@/components/BufferSettings';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { isHttps } from '@/lib/constants';
import type { NotionConfig, NotionReport } from '@/lib/types';

type Setup = { configured: boolean; name?: string; columns?: Record<string, string | undefined>; missingOptions?: { column: string; options: string[] }[]; severalSources?: boolean };
const FIELDS: [string, string, string][] = [
  ['title', 'Titre', ''], ['state', 'État', 'colonne « État », type État ou Sélection'], ['date', 'Date', 'colonne « Date », type Date'],
  ['network', 'Réseau', 'colonne « Réseau », type Sélection'], ['kind', 'Format', 'colonne « Format », type Sélection'],
  ['caption', 'Légende', 'colonne « Légende », type Texte'], ['link', 'Lien vers le studio', 'colonne « Lien studio », type URL'],
];
const SKIP: Record<string, string> = { cle: 'La clé Notion n’est pas encore branchée.', en_cours: 'Une synchronisation est déjà en cours : réessaie dans un instant.' };
const n = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`;

function Report({ r, dry }: { r: NotionReport; dry: boolean }) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <b>{dry ? 'Ce qui va se passer (rien n’est encore modifié)' : 'Dernière synchronisation'}</b>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        <li>{n(r.created, 'ligne créée', 'lignes créées')} dans Notion</li>
        <li>{n(r.imported, 'contenu ajouté', 'contenus ajoutés')} au studio depuis Notion</li>
        <li>{n(r.linked, 'contenu présent', 'contenus présents')} des deux côtés, {r.linked > 1 ? 'reliés' : 'relié'} sans doublon</li>
        <li>{n(r.to_notion, 'ligne mise à jour', 'lignes mises à jour')} dans Notion, {n(r.to_studio, 'contenu mis à jour', 'contenus mis à jour')} dans le studio</li>
      </ul>
      {r.remaining > 0 && <p className="note" style={{ margin: 0 }}>Il reste {n(r.remaining, 'contenu', 'contenus')} à traiter : relance la synchronisation.</p>}
      {r.issues.length > 0 && (
        <details>
          <summary>À vérifier ({r.issues.length})</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {r.issues.map((x, k) => <li key={k}>{isHttps(x.url) ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : <b>{x.title}</b>} : {x.text}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Réglages → Notion : base reliée, colonnes reconnues, aperçu et synchronisation. Enregistré tout de suite. */
export default function NotionSettings() {
  const toast = useToast();
  const { rows, loading, error } = useLive<NotionConfig>('notion_config');
  const cfg = rows[0];
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<NotionReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const saved = cfg?.database_url ?? '';
  useEffect(() => setUrl(saved), [saved]);

  const load = useCallback(async () => {
    setErr(null); setSetup(null); setPreview(null);
    const res = await fetch('/api/notion/setup');
    const body = await res.json().catch(() => ({}));
    if (res.ok) setSetup(body); else setErr(body.error || 'Lecture de Notion impossible.');
  }, []);
  const ready = !!cfg;
  useEffect(() => { if (ready) load(); }, [ready, saved, load]);

  async function save(patch: Partial<NotionConfig>, msg: string) {
    setBusy('save');
    const { error } = await supabase().from('notion_config').update(patch).eq('id', 1);
    setBusy(null);
    toast(error ? 'Enregistrement impossible : ' + error.message : msg);
  }
  async function sync(dry: boolean) {
    setBusy(dry ? 'dry' : 'sync');
    const res = await fetch('/api/notion/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dry }) });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) toast(body.error || 'Synchronisation impossible.', 6000);
    else if (body.skipped) toast(SKIP[body.skipped] ?? 'Rien à faire.');
    else if (dry) setPreview(body.report);
    else { setPreview(null); toast('Studio et Notion synchronisés.'); }
  }

  return (
    <section className="panel" id="notion">
      <div className="ptitle"><h2>Notion</h2><span className="note">Les contenus du studio et la base Notion de l’équipe, reliés dans les deux sens.</span></div>
      <div className="pbody" style={{ display: 'grid', gap: 16 }}>
        {!loading && !cfg && <div className="errbox">{error && !/notion_config/.test(error) ? error : 'Lance d’abord la migration 0012_notion.sql dans Supabase.'}</div>}
        {cfg && <>
          {err && <div className="errbox">{err}</div>}
          {!setup && !err && <p className="note">Connexion à Notion…</p>}
          {setup && !setup.configured && (
            <div className="genbox">
              La clé Notion n’est pas encore branchée. Dans Notion : <b>Paramètres → Connexions → Développer ou gérer des intégrations</b>, crée une intégration interne, puis ouvre la base → <b>••• → Connexions</b> et ajoute-la.
              Dans Vercel : <b>Settings → Environment Variables</b>, ajoute <code>NOTION_TOKEN</code> (Production et Preview), puis <b>Redeploy</b>.
            </div>
          )}
          <form className="acts" onSubmit={(e) => { e.preventDefault(); save({ database_url: url.trim() }, 'Base Notion enregistrée.'); }}>
            <label style={{ flex: '1 1 360px' }}>Lien de la base Notion
              <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.notion.so/…" />
            </label>
            <button type="submit" style={{ alignSelf: 'end' }} disabled={busy === 'save' || !url.trim() || url.trim() === saved}>Enregistrer</button>
          </form>
          {setup?.configured && <>
            <div className="acts">
              <span className="st termine">Connecté</span><span className="note">{setup.name}</span>
              <span style={{ flex: 1 }} />
              <span className="note">Dernière synchronisation : {fmtAgo(cfg.last_sync)}</span>
            </div>
            <div>
              <b>Colonnes reliées</b>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {FIELDS.map(([k, label, hint]) => <li key={k}>{label} : {setup.columns?.[k] ? <>« {setup.columns[k]} »</> : <span className="note">non trouvée. Pour la relier, ajoute dans Notion une {hint}.</span>}</li>)}
              </ul>
              {!setup.columns?.date && <p className="note" style={{ color: 'var(--warn)' }}>Sans colonne Date, les lignes créées dans Notion ne peuvent pas entrer dans le calendrier du studio.</p>}
              {setup.missingOptions?.map((m) => <p key={m.column} className="note" style={{ margin: '6px 0 0' }}>Choix absents de « {m.column} » (non remplis par le studio) : {m.options.join(', ')}.</p>)}
              {setup.severalSources && <p className="note" style={{ margin: '6px 0 0' }}>Cette base contient plusieurs sources de données : seule la première est reliée.</p>}
            </div>
            <div className="acts">
              <button type="button" disabled={!!busy} onClick={() => sync(true)}>{busy === 'dry' ? 'Lecture…' : 'Voir ce qui va changer'}</button>
              <button type="button" className="pri" disabled={!!busy || (!cfg.last_sync && !preview)} onClick={() => sync(false)}>{busy === 'sync' ? 'Synchronisation…' : 'Synchroniser maintenant'}</button>
              {!cfg.last_sync && !preview && <span className="note">Regarde d’abord l’aperçu avant la première synchronisation.</span>}
            </div>
            <label className="row" style={{ gap: 8 }}>
              <input type="checkbox" checked={cfg.auto} disabled={busy === 'save'} onChange={(e) => save({ auto: e.target.checked }, e.target.checked ? 'Synchronisation automatique activée.' : 'Synchronisation automatique désactivée.')} />
              Synchroniser automatiquement (chaque matin, et toutes les 10 minutes quand le studio est ouvert)
            </label>
          </>}
          {cfg.last_error && <div className="errbox">Dernière synchronisation en échec : {cfg.last_error}</div>}
          {(preview || cfg.report) && <Report r={(preview ?? cfg.report)!} dry={!!preview} />}
          <p className="note" style={{ margin: 0 }}>Rien n’est supprimé, ni dans Notion ni dans le studio.</p>
        </>}
      </div>
    </section>
  );
}
