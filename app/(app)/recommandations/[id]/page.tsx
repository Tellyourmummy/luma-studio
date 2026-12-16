'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ExternalLink, Rocket } from 'lucide-react';
import { Bar, ConfirmButton, Dialog, Status, useToast } from '@/components/ui';
import { Md } from '@/components/Md';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { EVOL_KIND, EVOL_STATUS, evolTitle } from '@/lib/evolutions';
import type { Evolution, Settings } from '@/lib/types';

type Profile = { id: string; email: string | null; full_name: string | null };
const when = (d?: string | null) => (d ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export default function Evolution() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { rows, loading, setRows } = useLive<Evolution>('evolutions', { eq: ['id', id] });
  const { rows: people } = useLive<Profile>('profiles');
  const { rows: settingsRows } = useLive<Settings>('settings');
  const e = rows[0];
  const [me, setMe] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sql, setSql] = useState<{ path: string; sql: string | null } | null>(null);
  const [manual, setManual] = useState<{ text: string; error: string } | null>(null);

  useEffect(() => { supabase().auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);
  // Synchronise avec GitHub (version de test, mise en ligne faite sur GitHub) à l'ouverture.
  useEffect(() => { fetch('/api/versions').catch(() => null); }, [id]);

  const approvers = settingsRows[0]?.evol_approvers ?? [];
  const canApprove = !approvers.length || (!!me && approvers.includes(me));
  const name = (uid: string | null) => { const p = people.find((x) => x.id === uid); return p ? p.full_name || (p.email ?? '').split('@')[0] : null; };

  async function act(action: string, text?: string) {
    setBusy(action);
    try {
      const res = await fetch(`/api/evolutions/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, text }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { toast(body.error || 'Action impossible.', 7000); setBusy(null); return; }
      if (body.manual) {
        toast('GitHub n’est pas branché : fusionne la pull request sur GitHub, puis clique « C’est en ligne ».', 8000);
        if (body.pr_url) window.open(body.pr_url, '_blank', 'noopener');
      } else if (body.text && body.ok === false) setManual({ text: body.text, error: body.error });
      else {
        const msgs: Record<string, string> = {
          repondre: 'Réponse envoyée : Claude reprend la demande.', retouches: 'Retouches envoyées : Claude reprend la demande.', relancer: 'Relancé.',
          refuser: 'Demande refusée.', mettre_en_ligne: `En ligne${body.version ? ` (v${body.version})` : ''} : Vercel déploie la nouvelle version (1 à 2 minutes).`, marquer_en_ligne: 'Marquée en ligne.',
        };
        toast(msgs[action] ?? 'Fait.', 7000);
        setReply('');
        const status = ({ repondre: 'nouvelle', retouches: 'nouvelle', relancer: 'nouvelle', refuser: 'refusee', mettre_en_ligne: 'en_ligne', marquer_en_ligne: 'en_ligne' } as Record<string, Evolution['status']>)[action];
        if (status) setRows((x) => x.map((y) => ({ ...y, status, error: null, ...(body.version ? { version: body.version } : {}) })));
      }
    } catch { toast('Action impossible.'); }
    setBusy(null);
  }
  async function showSql() {
    const res = await fetch(`/api/evolutions/${id}/migration`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return toast(body.error || 'Lecture impossible.');
    setSql(body);
  }

  if (loading) return <main className="content"><p className="empty">Chargement…</p></main>;
  if (!e) return <main className="content"><p className="empty">Demande introuvable. <Link href="/recommandations">Retour aux recommandations</Link></p></main>;

  const thread = (e.messages ?? []).slice(1);
  const working = e.status === 'nouvelle' || e.status === 'en_cours';
  return (
    <>
      <Bar crumb={<Link href="/recommandations">Recommandations</Link>} title={<>{evolTitle(e)} <Status s={e.status} label={EVOL_STATUS[e.status]} /></>}>
        {e.pr_url && <a className="btn" href={e.pr_url} target="_blank" rel="noopener noreferrer">Pull request #{e.pr_number}<ExternalLink size={13} /></a>}
      </Bar>
      <main className="content evol">
        <div className="evolgrid">
          <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <section className="panel">
              <div className="ptitle"><h2>Demande</h2><span className="note">{EVOL_KIND[e.kind]} · {name(e.requested_by) ?? '—'} · {when(e.created_at)} · {e.id}</span></div>
              <div className="pbody"><div className="pre" style={{ margin: 0 }}>{e.request}</div></div>
            </section>

            {thread.length > 0 && (
              <section className="panel">
                <div className="ptitle"><h2>Échanges</h2></div>
                <ol className="pbody thread">
                  {thread.map((m, k) => (
                    <li key={k} className={m.by}>
                      <div className="who">{m.by === 'claude' ? 'Claude' : m.name} <span className="note">{when(m.at)}</span></div>
                      {m.by === 'claude' ? <Md text={m.text} /> : <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {e.status === 'a_preciser' && (
              <section className="panel">
                <div className="ptitle"><h2>Répondre à Claude</h2></div>
                <div className="pbody" style={{ display: 'grid', gap: 10 }}>
                  <textarea rows={4} value={reply} onChange={(ev) => setReply(ev.target.value)} aria-label="Ta réponse" placeholder="Ta réponse à ses questions…" />
                  <div className="acts"><button type="button" className="pri" disabled={!!busy || reply.trim().length < 3} onClick={() => act('repondre', reply)}>{busy === 'repondre' ? 'Envoi…' : 'Envoyer la réponse'}</button></div>
                </div>
              </section>
            )}

            {e.summary && (
              <section className="panel">
                <div className="ptitle"><h2>Ce que Claude a changé</h2>{e.ready_at && <span className="note">{when(e.ready_at)}</span>}</div>
                <div className="pbody"><Md text={e.summary} /></div>
              </section>
            )}
          </div>

          <aside style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            {working && (
              <section className="panel">
                <div className="pbody" style={{ display: 'grid', gap: 8 }}>
                  <b>{e.status === 'nouvelle' ? 'Envoyée à Claude' : 'Claude code la demande'}</b>
                  <span className="note">{e.error ? '' : 'Il travaille sur une copie du studio. Une alerte Slack préviendra quand la version de test sera prête (ou s’il a une question).'}</span>
                  {e.error && <div className="errbox">{e.error}</div>}
                  {(e.error || e.status === 'nouvelle') && <button type="button" disabled={!!busy} onClick={() => act('relancer')}>{busy === 'relancer' ? 'Lancement…' : 'Relancer Claude'}</button>}
                </div>
              </section>
            )}
            {e.status === 'erreur' && (
              <section className="panel">
                <div className="pbody" style={{ display: 'grid', gap: 10 }}>
                  <div className="errbox">{e.error ?? 'La demande n’a pas abouti.'}</div>
                  <button type="button" disabled={!!busy} onClick={() => act('relancer')}>Relancer Claude</button>
                </div>
              </section>
            )}

            {e.status === 'a_valider' && (
              <section className="panel testcard">
                <div className="ptitle"><h2>Tester puis valider</h2></div>
                <ol className="pbody steps">
                  {e.migration && (
                    <li>
                      <span><b>Lancer la migration</b> dans Supabase → SQL Editor : <code>{e.migration.split('/').pop()}</code></span>
                      <span className="note">Elle ajoute ce dont la nouvelle version a besoin sans gêner la version en ligne.</span>
                      <button type="button" className="sm" onClick={showSql}>Afficher le SQL</button>
                    </li>
                  )}
                  <li>
                    <b>Ouvrir la version de test</b>
                    {e.preview_url ? <a className="btn sm pri" href={e.preview_url} target="_blank" rel="noopener noreferrer">Version de test<ExternalLink size={13} /></a>
                      : <span className="note">Vercel la prépare (quelques minutes). Le lien est aussi dans la {e.pr_url ? <a href={e.pr_url} target="_blank" rel="noopener noreferrer">pull request</a> : 'pull request'} (commentaire du bot Vercel).</span>}
                    <span className="note">Même base de données que le studio en ligne : teste sur des contenus sans importance.</span>
                  </li>
                  {e.test_steps && <li><b>Vérifier</b><Md text={e.test_steps} /></li>}
                  <li>
                    <b>Décider</b>
                    <div className="acts">
                      <ConfirmButton className="pri" label={e.migration ? 'Migration lancée ? Confirmer' : 'Confirmer la mise en ligne ?'} onConfirm={() => act('mettre_en_ligne')}><Rocket size={15} />Mettre en ligne</ConfirmButton>
                    </div>
                    {!canApprove && <span className="note">Seules les personnes choisies dans Réglages → Recommandations peuvent mettre en ligne.</span>}
                  </li>
                </ol>
                <div className="pbody" style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--line)' }}>
                  <label>Demander des retouches<textarea rows={3} value={reply} onChange={(ev) => setReply(ev.target.value)} placeholder="Ce qui ne va pas, ce qu’il faut changer…" /></label>
                  <div className="acts">
                    <button type="button" disabled={!!busy || reply.trim().length < 3} onClick={() => act('retouches', reply)}>{busy === 'retouches' ? 'Envoi…' : 'Envoyer les retouches'}</button>
                    <ConfirmButton className="ghost danger" label="Refuser la demande ?" onConfirm={() => act('refuser', reply)}>Refuser</ConfirmButton>
                  </div>
                  <details className="note"><summary>Pull request déjà fusionnée à la main sur GitHub ?</summary>
                    <button type="button" className="sm" style={{ marginTop: 8 }} onClick={() => act('marquer_en_ligne')}>C’est en ligne</button>
                  </details>
                </div>
              </section>
            )}

            {e.status === 'en_ligne' && (
              <section className="panel"><div className="pbody" style={{ display: 'grid', gap: 6 }}>
                <b>En ligne{e.version ? ` — version v${e.version}` : ''}</b>
                <span className="note">Depuis le {when(e.merged_at)}{name(e.decided_by) ? `, validée par ${name(e.decided_by)}` : ''}. En cas de problème : <Link href="/versions">revenir à une version précédente</Link>.</span>
              </div></section>
            )}
            {e.status === 'refusee' && (
              <section className="panel"><div className="pbody note">Refusée{name(e.decided_by) ? ` par ${name(e.decided_by)}` : ''}. Rien n’a changé dans le studio.</div></section>
            )}

            {(e.branch || e.started_at) && <section className="panel"><div className="pbody note" style={{ display: 'grid', gap: 4 }}>
              {e.branch && <span>Branche : <code>{e.branch}</code></span>}
              {e.started_at && <span>Commencée : {when(e.started_at)}</span>}
              {e.ready_at && <span>Prête à tester : {when(e.ready_at)}</span>}
            </div></section>}
          </aside>
        </div>
      </main>

      {sql && (
        <Dialog title={sql.path.split('/').pop()} onClose={() => setSql(null)}>
          {sql.sql === null ? <p style={{ margin: 0 }}>Le contenu n’est lisible qu’avec GitHub branché. Ouvre le fichier <code>{sql.path}</code> dans la pull request.</p> : <>
            <p className="note" style={{ margin: 0 }}>À coller dans Supabase → SQL Editor → Run.</p>
            <pre className="pre" style={{ maxHeight: 420, overflow: 'auto', fontSize: 12 }}>{sql.sql}</pre>
            <div className="acts"><button type="button" className="pri" onClick={() => { navigator.clipboard?.writeText(sql.sql!); toast('SQL copié.'); }}>Copier le SQL</button></div>
          </>}
        </Dialog>
      )}
      {manual && (
        <Dialog title="Lancement à faire à la main" narrow onClose={() => setManual(null)}>
          <div className="errbox">{manual.error}</div>
          <p style={{ margin: 0 }}>Colle ce texte dans la routine « Luma Studio — Évolutions » (claude.ai/code/routines → Exécuter) :</p>
          <div className="pre">{manual.text}</div>
          <div className="acts"><button type="button" className="pri" onClick={() => { navigator.clipboard?.writeText(manual.text); toast('Copié.'); }}>Copier</button></div>
        </Dialog>
      )}
    </>
  );
}
