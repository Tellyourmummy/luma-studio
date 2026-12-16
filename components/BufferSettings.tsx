'use client';
import { useEffect, useState } from 'react';
import { NetTag, useToast } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import type { Network } from '@/lib/constants';
import type { BufferCfg } from '@/lib/types';

type Channel = { id: string; name: string; service: string; displayName: string | null; avatar: string; isQueuePaused: boolean; boards?: { serviceId: string; name: string }[] };
type Setup = { configured: boolean; email?: string; organizations?: { id: string; name: string }[]; organization_id?: string | null; channels?: Channel[] };
const NETS: Network[] = ['instagram', 'facebook', 'tiktok', 'pinterest'];

export function fmtAgo(iso?: string | null) {
  if (!iso) return 'jamais';
  const d = new Date(iso);
  return d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Réglages → Buffer : organisation, compte par réseau, tableau Pinterest. Enregistré tout de suite. */
export default function BufferSettings() {
  const toast = useToast();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cfg, setCfg] = useState<BufferCfg>({});
  const [saved, setSaved] = useState<BufferCfg>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function load(org?: string) {
    setErr(null);
    const res = await fetch('/api/buffer/setup' + (org ? `?org=${encodeURIComponent(org)}` : ''));
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(body.error || 'Lecture de Buffer impossible.'); return; }
    setSetup(body);
    if (body.organization_id) setCfg((c) => {
      // Pré-remplit les comptes quand il n'y en a qu'un par réseau (à confirmer par « Enregistrer »).
      const auto = { ...(c.channels ?? {}) };
      for (const n of NETS) {
        const list = (body.channels as Channel[] ?? []).filter((x) => x.service === n);
        if (!auto[n] && list.length === 1) auto[n] = list[0].id;
      }
      return { ...c, organization_id: body.organization_id, channels: auto };
    });
  }
  useEffect(() => {
    supabase().from('settings').select('buffer').eq('id', 1).maybeSingle().then(({ data, error }) => {
      if (error) { setErr(/buffer/.test(error.message) ? 'Lance d’abord la migration 0004_buffer.sql dans Supabase.' : error.message); return; }
      const b = (data?.buffer ?? {}) as BufferCfg;
      setCfg(b); setSaved(b);
      load();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy('save');
    const { data } = await supabase().from('settings').select('buffer').eq('id', 1).maybeSingle();
    const next = { ...((data?.buffer ?? {}) as BufferCfg), organization_id: cfg.organization_id, channels: cfg.channels ?? {}, pinterest_board: cfg.pinterest_board || undefined, pinterest_board_mode: cfg.pinterest_board_mode ?? 'auto', pinterest_link: cfg.pinterest_link?.trim() || undefined };
    const { error } = await supabase().from('settings').update({ buffer: next }).eq('id', 1);
    setBusy(null);
    if (error) toast('Enregistrement impossible : ' + error.message);
    else { setSaved(next); setCfg(next); toast('Comptes Buffer enregistrés.'); }
  }
  async function sync() {
    setBusy('sync');
    const res = await fetch('/api/buffer/sync', { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) toast(body.error || 'Actualisation impossible.');
    else if (body.skipped === 'recent') toast('Déjà actualisé il y a moins de 10 minutes.');
    else if (body.skipped) toast('Associe d’abord les comptes ci-dessus.');
    else { toast(`Statistiques actualisées : ${body.posts} posts.`); setSaved((s) => ({ ...s, last_sync: body.last_sync, last_sync_error: null })); }
  }

  const channelsFor = (n: Network) => (setup?.channels ?? []).filter((c) => c.service === n);
  const pin = (setup?.channels ?? []).find((c) => c.id === cfg.channels?.pinterest);
  const dirty = JSON.stringify({ o: cfg.organization_id, c: cfg.channels ?? {}, b: cfg.pinterest_board ?? '', m: cfg.pinterest_board_mode ?? 'auto', l: cfg.pinterest_link ?? '' })
    !== JSON.stringify({ o: saved.organization_id, c: saved.channels ?? {}, b: saved.pinterest_board ?? '', m: saved.pinterest_board_mode ?? 'auto', l: saved.pinterest_link ?? '' });
  const auto = (cfg.pinterest_board_mode ?? 'auto') === 'auto';

  return (
    <section className="panel" id="buffer">
      <div className="ptitle"><h2>Buffer</h2><span className="note">Planification des publications et statistiques du tableau de bord.</span></div>
      <div className="pbody" style={{ display: 'grid', gap: 16 }}>
        {err && <div className="errbox">{err}</div>}
        {!setup && !err && <p className="note">Connexion à Buffer…</p>}
        {setup && !setup.configured && (
          <div className="genbox">
            La clé Buffer n’est pas encore branchée. Dans Vercel : <b>Settings → Environment Variables</b>, ajoute <code>BUFFER_API_KEY</code> (Production et Preview), puis <b>Redeploy</b>.
          </div>
        )}
        {setup?.configured && (
          <>
            <div className="acts">
              <span className="st termine">Connecté</span>
              <span className="note">{setup.email}</span>
              <span style={{ flex: 1 }} />
              <span className="note">Dernière actualisation : {fmtAgo(saved.last_sync)}</span>
              <button type="button" className="sm" disabled={busy === 'sync' || !saved.organization_id} onClick={sync}>{busy === 'sync' ? 'Actualisation…' : 'Actualiser les statistiques'}</button>
            </div>
            {saved.last_sync_error && <div className="errbox">Dernière actualisation en échec : {saved.last_sync_error}</div>}
            {(setup.organizations?.length ?? 0) > 1 && (
              <label style={{ maxWidth: 420 }}>Organisation Buffer
                <select value={cfg.organization_id ?? ''} onChange={(e) => { setCfg((c) => ({ ...c, organization_id: e.target.value, channels: {}, pinterest_board: undefined })); load(e.target.value); }}>
                  <option value="" disabled>Choisir…</option>
                  {setup.organizations!.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
            )}
            <div className="bufgrid">
              {NETS.map((n) => {
                const list = channelsFor(n);
                const cur = list.find((c) => c.id === cfg.channels?.[n]);
                return (
                  <div key={n} className="bufrow">
                    <NetTag n={n} />
                    {list.length ? (
                      <select aria-label={`Compte ${n}`} value={cfg.channels?.[n] ?? ''} onChange={(e) => setCfg((c) => ({ ...c, channels: { ...(c.channels ?? {}), [n]: e.target.value || undefined }, ...(n === 'pinterest' ? { pinterest_board: undefined } : {}) }))}>
                        <option value="">Ne pas publier sur ce réseau</option>
                        {list.map((c) => <option key={c.id} value={c.id}>{c.displayName || c.name}{c.isQueuePaused ? ' (file en pause)' : ''}</option>)}
                      </select>
                    ) : <span className="note">{n === 'facebook' ? 'Aucune page Facebook dans cette organisation Buffer (à connecter dans Buffer quand l’offre le permettra).' : `Aucun compte ${n} dans cette organisation Buffer.`}</span>}
                    {cur?.avatar && <img src={cur.avatar} alt="" width={28} height={28} style={{ borderRadius: '50%' }} />}
                  </div>
                );
              })}
            </div>
            {cfg.channels?.pinterest && (<>
              <div className="form">
                <label>Tableau de chaque épingle
                  <select value={cfg.pinterest_board_mode ?? 'auto'} onChange={(e) => setCfg((c) => ({ ...c, pinterest_board_mode: e.target.value as 'auto' | 'fixe' }))}>
                    <option value="auto">Claude choisit selon le contenu (recommandé)</option>
                    <option value="fixe">Toujours le même tableau</option>
                  </select>
                </label>
                <label>{auto ? 'Tableau de secours (optionnel)' : 'Tableau des épingles'}
                  {pin?.boards?.length ? (
                    <select value={cfg.pinterest_board ?? ''} onChange={(e) => setCfg((c) => ({ ...c, pinterest_board: e.target.value || undefined }))}>
                      <option value="" disabled={!auto}>{auto ? 'Aucun' : 'Choisir…'}</option>
                      {pin.boards.map((b) => <option key={b.serviceId} value={b.serviceId}>{b.name}</option>)}
                    </select>
                  ) : <input value={cfg.pinterest_board ?? ''} placeholder="Identifiant du tableau" onChange={(e) => setCfg((c) => ({ ...c, pinterest_board: e.target.value }))} />}
                </label>
                <label>Lien des épingles (optionnel)
                  <input type="url" value={cfg.pinterest_link ?? ''} placeholder="https://luma.coach" onChange={(e) => setCfg((c) => ({ ...c, pinterest_link: e.target.value }))} />
                </label>
              </div>
              {auto && <p className="note" style={{ margin: 0 }}>
                À la planification, Claude lit chaque épingle (accroche, légende, rubrique) et la range dans le tableau le plus pertinent
                {pin?.boards?.length ? <> parmi les {pin.boards.length} tableaux du compte</> : null}. Tu peux voir et changer son choix dans Publication.
                Le tableau de secours sert seulement si le choix automatique est indisponible.
              </p>}
            </>)}
            <div className="acts">
              <button type="button" className="pri" disabled={!dirty || busy === 'save' || !cfg.organization_id} onClick={save}>{busy === 'save' ? 'Enregistrement…' : 'Enregistrer les comptes'}</button>
              <span className="note">Les contenus sont programmés en publication automatique, à la date et l’heure de la stratégie (heure de Madrid).</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
