'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, History } from 'lucide-react';
import { Bar, Dialog, Status, useToast } from '@/components/ui';
import { useLive } from '@/lib/hooks';
import { EVOL_STATUS, evolTitle } from '@/lib/evolutions';
import type { Evolution, Version } from '@/lib/types';

const when = (d: string) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Versions() {
  const toast = useToast();
  const router = useRouter();
  const { rows: evols } = useLive<Evolution>('evolutions', { order: 'created_at', ascending: false });
  const [data, setData] = useState<{ github: boolean; versions: Version[]; error?: string } | null>(null);
  const [back, setBack] = useState<Version | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/versions');
    setData(await res.json().catch(() => ({ github: false, versions: [], error: 'Lecture impossible.' })));
  }, []);
  useEffect(() => { load(); }, [load]);

  const evolOf = (v: Version) => evols.find((e) => e.pr_number === v.pr || (e.branch && e.branch === v.branch));
  const pendingBack = evols.find((e) => e.kind === 'retour' && !['en_ligne', 'refusee'].includes(e.status));
  const last = data?.versions[0];

  async function goBack() {
    if (!back) return;
    setBusy(true);
    const res = await fetch('/api/versions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: back.n, reason }) });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast(body.error || 'Impossible.');
    setBack(null); setReason('');
    toast(body.ok ? 'Claude prépare le retour en arrière : il arrive à valider comme une évolution.' : `À lancer à la main : ${body.text}`, 8000);
    router.push(`/recommandations/${body.id}`);
  }

  return (
    <>
      <Bar crumb={<Link href="/recommandations">Recommandations</Link>} title="Versions" />
      <main className="content">
        <section className="panel">
          <div className="ptitle"><h2>Versions du studio</h2><span className="note">Chaque mise en ligne crée une version. La plus récente est celle que l’équipe utilise.</span></div>
          {!data ? <p className="pbody note">Chargement…</p> : !data.github ? (
            <div className="pbody genbox">L’historique des versions s’affiche quand GitHub est branché (variable <code>GITHUB_TOKEN</code> dans Vercel, voir le README). En attendant, il est visible sur GitHub dans la liste des pull requests fusionnées.</div>
          ) : data.error ? <div className="pbody"><div className="errbox">{data.error}</div></div> : (
            <div className="scroll"><table>
              <thead><tr><th>Version</th><th>Changement</th><th>Mise en ligne</th><th>Recommandation</th><th><span className="hide">Actions</span></th></tr></thead>
              <tbody>{data.versions.map((v) => {
                const e = evolOf(v);
                return (
                  <tr key={v.pr}>
                    <td className="nowrap"><b>v{v.n}</b> {v === last && <Status s="en_ligne" label="Actuelle" />}</td>
                    <td style={{ maxWidth: 460 }}>{v.title}<div className="note">PR #{v.pr} · {v.branch}</div></td>
                    <td className="note nowrap">{when(v.merged_at)}</td>
                    <td>{e ? <Link href={`/recommandations/${e.id}`}>{evolTitle(e)}</Link> : <span className="note">—</span>}</td>
                    <td className="nowrap">
                      <a className="btn sm ghost" href={v.url} target="_blank" rel="noopener noreferrer" title="Voir sur GitHub"><ExternalLink size={14} /></a>
                      {v !== last && <button type="button" className="sm" disabled={!!pendingBack} onClick={() => setBack(v)} title={pendingBack ? 'Un retour en arrière est déjà en cours' : undefined}><History size={14} />Revenir ici</button>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>

        {pendingBack && <div className="genbox">Retour en arrière en cours : <Link href={`/recommandations/${pendingBack.id}`}>{evolTitle(pendingBack)}</Link> — <Status s={pendingBack.status} label={EVOL_STATUS[pendingBack.status]} /></div>}

        <section className="panel">
          <div className="ptitle"><h2>Le studio est cassé ? Retour immédiat</h2></div>
          <div className="pbody" style={{ display: 'grid', gap: 8, maxWidth: 820 }}>
            <p style={{ margin: 0 }}>« Revenir ici » passe par Claude et une validation : c’est propre mais ça prend un moment. En urgence, Vercel peut remettre l’ancienne version tout de suite :</p>
            <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
              <li>vercel.com → projet du studio → <b>Deployments</b>.</li>
              <li>Repère le dernier déploiement <b>Production</b> qui marchait (date de la version voulue ci-dessus).</li>
              <li>Menu <b>⋯</b> → <b>Instant Rollback</b> (ou « Promote to Production »).</li>
            </ol>
            <p className="note" style={{ margin: 0 }}>Ensuite, fais quand même « Revenir ici » sur la même version : sinon la prochaine mise en ligne ramènera le problème.</p>
          </div>
        </section>
      </main>

      {back && (
        <Dialog title={<>Revenir à la version v{back.n}</>} narrow onClose={() => setBack(null)}>
          <p style={{ margin: 0 }}>Claude prépare une pull request qui annule {last && last.n - back.n > 1 ? `les ${last.n - back.n} versions suivantes` : 'la version suivante'} (v{back.n + 1}{last && last.n > back.n + 1 ? ` à v${last.n}` : ''}). Elle arrivera dans Recommandations, à tester puis valider comme une évolution.</p>
          <label>Pourquoi ? (facultatif)<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ce qui ne marche plus depuis…" /></label>
          <div className="acts">
            <button type="button" className="pri" disabled={busy} onClick={goBack}>{busy ? 'Envoi…' : 'Préparer le retour'}</button>
            <button type="button" onClick={() => setBack(null)}>Annuler</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
