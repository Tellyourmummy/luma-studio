'use client';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/ui';

type State = { configured: boolean; hint: string | null; app_url: string | null; on_strategy: boolean; on_design: boolean; on_publication?: boolean; on_evolution?: boolean };

async function call(method: 'GET' | 'POST' | 'PUT', body?: unknown) {
  const res = await fetch('/api/slack', { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

/** Réglages → Alertes Slack. Enregistré tout de suite (indépendant de la barre « Enregistrer »). */
export default function SlackSettings() {
  const toast = useToast();
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    call('GET').then(({ ok, json }) => { if (ok) setSt(json); else setErr(json.message || json.error || 'Lecture impossible.'); });
  }, []);

  async function save(patch: Record<string, unknown>, what: string) {
    setBusy(what);
    const { ok, json } = await call('POST', { ...patch, app_url: window.location.origin });
    setBusy(null);
    if (!ok) { toast(json.message || json.error || 'Enregistrement impossible.'); return false; }
    setSt(json); return true;
  }
  async function test() {
    setBusy('test');
    const { ok, json } = await call('PUT');
    setBusy(null);
    toast(ok ? 'Message de test envoyé : regarde le channel Slack.' : json.error || 'Envoi impossible.');
  }

  const show = editing || (st && !st.configured);
  return (
    <section className="panel" id="slack">
      <div className="ptitle"><h2>Alertes Slack</h2><span className="note">Un message sur le channel de l’équipe aux grandes étapes : stratégie prête, design terminé, mois planifié sur Buffer.</span></div>
      <div className="pbody" style={{ display: 'grid', gap: 16 }}>
        {err && <div className="errbox">{err}</div>}
        {!st && !err && <p className="note">Chargement…</p>}
        {st && (
          <>
            {show ? (
              <form className="acts" onSubmit={async (e) => { e.preventDefault(); if (await save({ webhook_url: url }, 'url')) { setUrl(''); setEditing(false); toast('Webhook enregistré. Envoie un test pour vérifier.'); } }}>
                <label style={{ flex: '1 1 360px' }}>Adresse du webhook Slack
                  <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.slack.com/services/…" autoComplete="off" spellCheck={false} />
                </label>
                <button type="submit" className="pri" style={{ alignSelf: 'end' }} disabled={busy === 'url' || !url.trim()}>{busy === 'url' ? 'Enregistrement…' : 'Enregistrer'}</button>
                {editing && <button type="button" style={{ alignSelf: 'end' }} onClick={() => { setEditing(false); setUrl(''); }}>Annuler</button>}
              </form>
            ) : (
              <div className="acts">
                <span className="st termine">Connecté</span>
                <span className="note">Webhook enregistré ({st.hint})</span>
                <span className="sp" style={{ flex: 1 }} />
                <button type="button" className="sm" disabled={busy === 'test'} onClick={test}>{busy === 'test' ? 'Envoi…' : 'Envoyer un test'}</button>
                <button type="button" className="sm" onClick={() => setEditing(true)}>Changer</button>
                <button type="button" className="sm ghost danger" disabled={busy === 'off'} onClick={async () => { if (await save({ webhook_url: null }, 'off')) toast('Alertes Slack retirées.'); }}>Retirer</button>
              </div>
            )}
            <div style={{ display: 'grid', gap: 10, opacity: st.configured ? 1 : 0.5 }}>
              <label className="switch">
                <input type="checkbox" role="switch" disabled={!st.configured || !!busy} checked={st.on_strategy} onChange={(e) => save({ on_strategy: e.target.checked }, 'sw')} />
                <span className="track" aria-hidden="true"><span /></span>
                Stratégies : propositions prêtes, mises à jour, échecs et lancements automatiques
              </label>
              <label className="switch">
                <input type="checkbox" role="switch" disabled={!st.configured || !!busy} checked={st.on_design} onChange={(e) => save({ on_design: e.target.checked }, 'sw')} />
                <span className="track" aria-hidden="true"><span /></span>
                Design : batch terminé, terminé en partie ou en échec
              </label>
              {st.on_publication !== undefined && (
                <label className="switch">
                  <input type="checkbox" role="switch" disabled={!st.configured || !!busy} checked={st.on_publication} onChange={(e) => save({ on_publication: e.target.checked }, 'sw')} />
                  <span className="track" aria-hidden="true"><span /></span>
                  Publication : tous les contenus retenus du mois sont planifiés sur Buffer
                </label>
              )}
              {st.on_evolution !== undefined && (
                <label className="switch">
                  <input type="checkbox" role="switch" disabled={!st.configured || !!busy} checked={st.on_evolution} onChange={(e) => save({ on_evolution: e.target.checked }, 'sw')} />
                  <span className="track" aria-hidden="true"><span /></span>
                  Recommandations : version de test prête, question de Claude, mise en ligne
                </label>
              )}
            </div>
            {!st.configured && (
              <details className="help">
                <summary>Où trouver l’adresse du webhook ?</summary>
                <ol>
                  <li>Sur api.slack.com/apps : <b>Create New App</b> → <b>From scratch</b>, nom « Luma Studio », ton espace de travail.</li>
                  <li>Menu <b>Incoming Webhooks</b> → active l’interrupteur.</li>
                  <li><b>Add New Webhook to Workspace</b> → choisis le channel dédié → <b>Autoriser</b>.</li>
                  <li>Copie l’adresse qui commence par https://hooks.slack.com/services/ et colle-la ici.</li>
                </ol>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  );
}
