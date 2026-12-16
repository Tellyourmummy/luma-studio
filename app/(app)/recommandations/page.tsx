'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { Bar, Dialog, Kpi, Seg, Status, useToast } from '@/components/ui';
import { useLive } from '@/lib/hooks';
import { EVOL_KIND, EVOL_STATUS, evolTitle } from '@/lib/evolutions';
import type { Evolution } from '@/lib/types';

type Profile = { id: string; email: string | null; full_name: string | null };
type Tab = 'en_cours' | 'a_valider' | 'en_ligne' | 'toutes';
const ACTIVE: Evolution['status'][] = ['nouvelle', 'en_cours', 'a_preciser', 'erreur'];
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function Recommandations() {
  const toast = useToast();
  const router = useRouter();
  const { rows, loading } = useLive<Evolution>('evolutions', { order: 'created_at', ascending: false });
  const { rows: people } = useLive<Profile>('profiles');
  const [kind, setKind] = useState<Evolution['kind']>('fonctionnalite');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<{ id: string; text: string; error: string } | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);

  const name = (id: string | null) => { const p = people.find((x) => x.id === id); return p ? p.full_name || (p.email ?? '').split('@')[0] : '—'; };
  const counts = useMemo(() => ({
    en_cours: rows.filter((e) => ACTIVE.includes(e.status)).length,
    a_valider: rows.filter((e) => e.status === 'a_valider').length,
    en_ligne: rows.filter((e) => e.status === 'en_ligne').length,
  }), [rows]);
  const current: Tab = tab ?? (counts.a_valider ? 'a_valider' : counts.en_cours ? 'en_cours' : 'toutes');
  const list = rows.filter((e) => current === 'toutes' ? true : current === 'en_cours' ? ACTIVE.includes(e.status) : e.status === current);

  async function send(ev: React.FormEvent) {
    ev.preventDefault();
    if (text.trim().length < 15) return toast('Décris un peu plus ce dont tu as besoin.');
    setBusy(true);
    try {
      const res = await fetch('/api/evolutions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: text, kind }) });
      const body = await res.json();
      if (!res.ok) toast(body.error || 'Envoi impossible.');
      else {
        setText('');
        if (body.ok) { toast('Envoyé : Claude s’y met. Tu seras prévenu·e sur Slack quand ce sera prêt à tester.', 6000); router.push(`/recommandations/${body.id}`); }
        else setManual({ id: body.id, text: body.text, error: body.error });
      }
    } catch { toast('Envoi impossible.'); }
    setBusy(false);
  }

  return (
    <>
      <Bar crumb="Studio" title="Recommandations" />
      <main className="content">
        <section className="panel">
          <div className="ptitle"><h2>Demander une évolution</h2><span className="note">Une nouvelle fonctionnalité, une amélioration des créations ou de la stratégie, une correction…</span></div>
          <form className="pbody" style={{ display: 'grid', gap: 12 }} onSubmit={send}>
            <Seg label="Type de demande" value={kind} onChange={setKind} options={(['fonctionnalite', 'skill', 'correction', 'autre'] as const).map((k) => [k, EVOL_KIND[k]] as [Evolution['kind'], string])} />
            <label>Ce dont tu as besoin
              <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)}
                placeholder={'Décris le besoin le plus concrètement possible : ce que tu veux pouvoir faire, sur quelle page, pourquoi, un exemple.\n\nEx. : « Dans la stratégie, je veux pouvoir marquer un contenu comme “collab” avec le nom du partenaire, et que Claude adapte la légende et ajoute la mention @partenaire. »'} />
            </label>
            <div className="acts">
              <button type="submit" className="pri" disabled={busy}><Send size={15} />{busy ? 'Envoi…' : 'Envoyer à Claude'}</button>
              <span className="note">Claude code la demande sur une copie du studio et prépare une version de test. Rien ne change pour l’équipe tant que ce n’est pas validé.</span>
            </div>
          </form>
        </section>

        <div className="kpis">
          <Kpi n={counts.en_cours} label="en cours" />
          <Kpi n={counts.a_valider} label="à tester et valider" color={counts.a_valider ? 'var(--warn)' : undefined} />
          <Kpi n={counts.en_ligne} label="mises en ligne" color="var(--ok)" />
          <Kpi n={rows.length} label="demandes au total" />
        </div>

        <section className="panel">
          <div className="ptitle">
            <h2>Demandes</h2>
            <span style={{ flex: 1 }} />
            <Seg label="Filtre" value={current} onChange={setTab} options={[['en_cours', `En cours (${counts.en_cours})`], ['a_valider', `À valider (${counts.a_valider})`], ['en_ligne', `En ligne (${counts.en_ligne})`], ['toutes', 'Toutes']]} />
          </div>
          {loading ? <p className="pbody note">Chargement…</p> : !list.length ? <p className="pbody note">{rows.length ? 'Rien dans ce filtre.' : 'Aucune demande pour l’instant.'}</p> : (
            <div className="scroll"><table>
              <thead><tr><th>Demande</th><th>Type</th><th>Statut</th><th>Par</th><th>Le</th><th>Version</th></tr></thead>
              <tbody>{list.map((e) => (
                <tr key={e.id} className="rowlink" onClick={() => router.push(`/recommandations/${e.id}`)}>
                  <td style={{ maxWidth: 460 }}><Link href={`/recommandations/${e.id}`} style={{ fontWeight: 500, color: 'inherit', textDecoration: 'none' }}>{evolTitle(e)}</Link><div className="note">{e.id}{e.error && e.status !== 'en_ligne' ? <span className="errtxt"> · {e.error}</span> : null}</div></td>
                  <td className="note">{EVOL_KIND[e.kind]}</td>
                  <td><Status s={e.status} label={EVOL_STATUS[e.status]} /></td>
                  <td className="note">{name(e.requested_by)}</td>
                  <td className="note nowrap">{fmt(e.created_at)}</td>
                  <td className="note">{e.version ? `v${e.version}` : '—'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
        <p className="note">Historique des mises en ligne et retour en arrière : <Link href="/versions">Versions</Link>.</p>
      </main>
      {manual && (
        <Dialog title="Lancement à faire à la main" narrow onClose={() => setManual(null)}>
          <div className="errbox">{manual.error}</div>
          <p style={{ margin: 0 }}>La demande est enregistrée ({manual.id}). Colle ce texte dans la routine « Luma Studio — Évolutions » (claude.ai/code/routines → Exécuter) :</p>
          <div className="pre">{manual.text}</div>
          <div className="acts">
            <button type="button" className="pri" onClick={() => { navigator.clipboard?.writeText(manual.text); toast('Copié.'); }}>Copier</button>
            <Link className="btn" href={`/recommandations/${manual.id}`}>Voir la demande</Link>
          </div>
        </Dialog>
      )}
    </>
  );
}
