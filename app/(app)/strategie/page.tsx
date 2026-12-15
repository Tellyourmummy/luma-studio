'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Bar, Kpi, Status, useToast } from '@/components/ui';
import { useLaunch } from '@/components/Launch';
import { useLive } from '@/lib/hooks';
import { ensurePlan } from '@/lib/plans';
import { KIND, MOIS, NETWORKS, firstMonthId, fmtDate, kindOf, monthFromId, monthsAhead, startOf } from '@/lib/constants';
import type { Plan, Proposal, Settings } from '@/lib/types';

const canLaunch = (p?: Plan) => !p || p.status === 'brouillon' || p.status === 'erreur';

export default function StrategyOverview() {
  const { rows: settingsRows } = useLive<Settings>('settings');
  const settings = settingsRows[0];
  const { rows: allPlans } = useLive<Plan>('plans', { order: 'id' });
  const { rows: allProps } = useLive<Proposal>('proposals');
  // Rien d'antérieur au début du calendrier (réglage) dans cette page.
  const plans = useMemo(() => allPlans.filter((p) => p.id >= startOf(settings)), [allPlans, settings]);
  const props = useMemo(() => allProps.filter((p) => p.plan_id >= startOf(settings)), [allProps, settings]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { launch, dialog } = useLaunch();

  const months = useMemo(() => {
    // Le calendrier commence au réglage « Début du calendrier » : rien d'antérieur n'est affiché.
    const first = monthFromId(firstMonthId(settings))!;
    const ahead = monthsAhead(12, new Date(first.year, first.monthIndex, 1));
    const start = startOf(settings);
    const past = plans.filter((p) => p.id >= start && !ahead.some((m) => m.id === p.id)).map((p) => monthFromId(p.id)!).filter(Boolean);
    return [...past, ...ahead];
  }, [plans, settings]);
  const byPlan = useMemo(() => {
    const m: Record<string, Proposal[]> = {};
    props.forEach((p) => (m[p.plan_id] ??= []).push(p));
    return m;
  }, [props]);
  const planOf = (id: string) => plans.find((p) => p.id === id);
  const selected = [...sel].filter((id) => canLaunch(planOf(id)));

  async function launchSelected() {
    if (!selected.length) return;
    setBusy(true);
    try {
      for (const id of selected) await ensurePlan(id, plans);
      if (await launch({ kind: 'strategie', mode: 'preparer', targets: selected.sort() })) setSel(new Set());
    } catch (e) {
      toast('Enregistrement impossible : ' + (e instanceof Error ? e.message : ''));
    }
    setBusy(false);
  }

  return (
    <>
      <Bar crumb="Planifier" title="Stratégie">
        <button type="button" className="pri" disabled={!selected.length || busy} onClick={launchSelected}>
          {busy ? 'Lancement…' : `Lancer la stratégie${selected.length ? ` (${selected.length} mois)` : ''}`}
        </button>
      </Bar>
      <main className="content">
        <div className="kpis">
          <Kpi n={plans.filter((p) => (byPlan[p.id] ?? []).length).length} label="mois proposés" />
          <Kpi n={plans.filter((p) => p.status === 'brouillon').length} label="briefs prêts à lancer" />
          <Kpi n={plans.filter((p) => p.status === 'en_preparation').length} label="en préparation" />
          <Kpi n={props.length} label="contenus proposés" />
          <Kpi n={props.filter((p) => p.status === 'retenue').length} label="retenus" />
          <Kpi n={plans.filter((p) => p.status === 'converti').length} label="mois en production" />
        </div>
        <p className="note" style={{ margin: 0 }}>
          Coche les mois à préparer puis « Lancer la stratégie ». Ouvre un mois pour écrire son brief : sujets à aborder absolument, recommandations, sujets à éviter et rythme. Chaque mois a un calendrier par réseau coché dans son brief (Instagram, Facebook, TikTok, Pinterest).
        </p>
        <div className="mgrid">
          {months.map((m) => {
            const p = planOf(m.id);
            const list = byPlan[m.id] ?? [];
            const topics = p?.brief?.topics ?? [];
            const st = p?.status ?? 'vide';
            const cov = topics.filter((t) => list.some((x) => x.topic_id === t.id)).length;
            return (
              <article key={m.id} className={`mcard ${sel.has(m.id) ? 'sel' : ''}`}>
                <div className="mtop">
                  {canLaunch(p) && (
                    <input type="checkbox" aria-label={`Sélectionner ${m.month}`} checked={sel.has(m.id)}
                      onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} />
                  )}
                  <h3>{MOIS[m.monthIndex]} {m.year}</h3>
                  <Status s={st} />
                </div>
                {list.length ? (
                  <>
                    {p?.name && <div style={{ fontSize: 14, fontWeight: 500 }}>{p.name.split('—').slice(1).join('—').trim() || p.name}</div>}
                    <div className="mnets">
                      {NETWORKS.filter((n) => list.some((x) => x.network === n.id) || (p?.brief?.networks ?? []).includes(n.id)).map((n) => {
                        const nl = list.filter((x) => x.network === n.id);
                        const c: Record<string, number> = {};
                        nl.forEach((x) => { const k = kindOf(x.type, x.format); c[k] = (c[k] ?? 0) + 1; });
                        return (
                          <div key={n.id} className="mnet">
                            <span>{n.label}</span>
                            <div className="mix">{Object.entries(c).map(([k, v]) => <i key={k} title={`${KIND[k as keyof typeof KIND].label} : ${v}`} style={{ flex: v, background: KIND[k as keyof typeof KIND].color }} />)}</div>
                            <span className="note" style={{ textAlign: 'right' }}>{nl.length}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="note">{list.filter((x) => x.status === 'retenue').length} retenus{topics.length ? ` · sujets couverts ${cov}/${topics.length}` : ''}</div>
                  </>
                ) : (
                  <div className="note">
                    {st === 'en_preparation' ? 'Claude prépare ce mois…' : st === 'brouillon' ? 'Brief prêt, proposition à lancer.' : st === 'erreur' ? p?.error || 'La dernière préparation a échoué.' : 'Rien de prévu pour l’instant.'}
                  </div>
                )}
                {topics.length > 0 && (
                  <ul className="tlist">
                    {topics.slice(0, 4).map((t) => (
                      <li key={t.id}>{t.priority === 'incontournable' && <span className="star" title="Incontournable">★</span>}{t.title}{t.date && <span className="note"> · {fmtDate(t.date)}</span>}</li>
                    ))}
                    {topics.length > 4 && <li className="note">+ {topics.length - 4} autre(s)</li>}
                  </ul>
                )}
                <div className="acts" style={{ marginTop: 'auto' }}>
                  <Link className="btn sm" href={`/strategie/${m.id}`}>{p ? (list.length ? 'Ouvrir' : 'Compléter le brief') : 'Écrire le brief'}</Link>
                </div>
              </article>
            );
          })}
        </div>
      </main>
      {dialog}
    </>
  );
}
