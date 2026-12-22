'use client';
import { useEffect, useMemo, useState } from 'react';
import { Bar, NetTag, Seg, useToast } from '@/components/ui';
import Migration from '@/components/Migration';
import SlackSettings from '@/components/SlackSettings';
import EvolSettings from '@/components/EvolSettings';
import BufferSettings from '@/components/BufferSettings';
import NotionSettings from '@/components/NotionSettings';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { DEFAULT_NETWORKS, DEFAULT_START, DEFAULT_VOLUMES, monthFromId, monthsAhead, startOf, IG_KINDS, KIND, MOIS, NET, NETWORKS, RHYTHMS, isHttps, type Network, type Rhythm, type Volumes } from '@/lib/constants';
import type { Settings } from '@/lib/types';

type IgKey = 'post' | 'carrousel' | 'story' | 'reel';
const WEEKS = 4.33;
const perWeek = (n: number) => (n / WEEKS).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const SECTIONS = [['reseaux', 'Réseaux'], ['volumes', 'Volumes mensuels'], ['auto', 'Calendrier et stratégie automatique'], ['labo', 'Labo'], ['evol', 'Recommandations'], ['buffer', 'Buffer'], ['notion', 'Notion'], ['slack', 'Alertes Slack'], ['figma', 'Figma'], ['reprise', 'Reprise des données']] as const;

function Stepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const set = (v: number) => onChange(Math.max(0, Math.min(200, Math.round(v) || 0)));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Moins de ${label}`} onClick={() => set(value - 1)} disabled={value <= 0}>−</button>
      <input type="number" inputMode="numeric" min={0} max={200} value={value} aria-label={label} onChange={(e) => set(Number(e.target.value))} />
      <button type="button" aria-label={`Plus de ${label}`} onClick={() => set(value + 1)}>+</button>
    </div>
  );
}

function nextRun(day: number) {
  const now = new Date();
  let d = new Date(now.getFullYear(), now.getMonth(), day, 8);
  if (d <= now) d = new Date(now.getFullYear(), now.getMonth() + 1, day, 8);
  const target = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return { run: `${day} ${MOIS[d.getMonth()].toLowerCase()} ${d.getFullYear()}`, target: `${MOIS[target.getMonth()].toLowerCase()} ${target.getFullYear()}` };
}

export default function Reglages() {
  const { rows, loading } = useLive<Settings>('settings');
  const s = rows[0];
  const toast = useToast();
  const [vol, setVol] = useState<Volumes>(DEFAULT_VOLUMES);
  const [def, setDef] = useState<Rhythm>('standard');
  const [auto, setAuto] = useState(true);
  const [day, setDay] = useState(15);
  const [figma, setFigma] = useState('');
  const [nets, setNets] = useState<Network[]>(DEFAULT_NETWORKS);
  const [start, setStart] = useState(DEFAULT_START);
  const [labAuto, setLabAuto] = useState(true);
  const [labDay, setLabDay] = useState(5);
  const [labCount, setLabCount] = useState(6);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<Rhythm>('standard');

  function load(x: Settings) {
    setVol({ ...DEFAULT_VOLUMES, ...x.volumes });
    setDef(x.default_rhythm); setAuto(x.auto_strategy); setDay(x.auto_strategy_day); setFigma(x.figma_file_key ?? '');
    setNets(x.networks?.length ? x.networks : DEFAULT_NETWORKS);
    setStart(startOf(x));
    setLabAuto(x.lab_auto ?? true); setLabDay(x.lab_day ?? 5); setLabCount(x.lab_count ?? 6);
  }
  useEffect(() => { if (s && !dirty) { load(s); setEdit(s.default_rhythm); } }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const touch = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setDirty(true); };
  type KN = 'instagram' | 'facebook';
  const setKind = (n: KN, k: IgKey, v: number) => { setVol((x) => ({ ...x, [n]: { ...x[n], [edit]: { ...x[n][edit], [k]: v } } })); setDirty(true); };
  const setNet = (n: 'tiktok' | 'pinterest', v: number) => { setVol((x) => ({ ...x, [n]: { ...x[n], [edit]: v } })); setDirty(true); };
  const kindTotal = (n: KN, r: Rhythm) => IG_KINDS.reduce((a, k) => a + vol[n][r][k as IgKey], 0);
  const netTotal = (n: Network, r: Rhythm) => (n === 'instagram' || n === 'facebook' ? kindTotal(n, r) : vol[n][r]);
  const total = (r: Rhythm) => nets.reduce((a, n) => a + netTotal(n, r), 0);
  const ordered = NETWORKS.map((n) => n.id).filter((n) => nets.includes(n));
  const next = useMemo(() => nextRun(day), [day]);

  async function save() {
    setSaving(true);
    const { data: u } = await supabase().auth.getUser();
    const { error } = await supabase().from('settings').update({ volumes: vol, default_rhythm: def, auto_strategy: auto, auto_strategy_day: day, figma_file_key: figma.trim() || null, networks: ordered, start_month: start, ...(s && 'lab_auto' in s ? { lab_auto: labAuto, lab_day: labDay, lab_count: labCount } : {}), updated_by: u.user?.id }).eq('id', 1);
    setSaving(false);
    if (error) toast(/networks/.test(error.message) ? 'Lance d’abord la migration 0005_facebook.sql dans Supabase.' : /start_month/.test(error.message) ? 'Lance d’abord la migration 0006_debut_calendrier.sql dans Supabase.' : 'Enregistrement impossible : ' + error.message);
    else { setDirty(false); toast('Réglages enregistrés.'); }
  }

  const netCard = (n: Network, children: React.ReactNode, sub: number, unit: string) => nets.includes(n) && (
    <article className="netcard" style={{ ['--nc' as string]: NET[n].color }}>
      <header><NetTag n={n} /><span className="note">{NET[n].hint}</span></header>
      <div className="rows">{children}</div>
      <footer><b>{sub}</b> {unit} par mois<span className="note">≈ {perWeek(sub)} par semaine</span></footer>
    </article>
  );
  const row = (k: keyof typeof KIND, v: number, on: (v: number) => void, note?: string) => (
    <div className="vrow" key={k}>
      <span className="ty"><i style={{ background: KIND[k].color }} />{KIND[k].label}{note && <span className="note" style={{ fontWeight: 400 }}> {note}</span>}</span>
      <Stepper value={v} onChange={on} label={`${KIND[k].label} (${RHYTHMS.find((r) => r.id === edit)?.label})`} />
    </div>
  );

  return (
    <>
      <Bar crumb="Studio" title="Réglages" />
      <main className="content settings">
        <nav className="snav" aria-label="Sections des réglages">
          {SECTIONS.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}
        </nav>
        <div className="sbody">
          {loading ? <p className="note">Chargement…</p> : !s && <div className="errbox">Réglages introuvables : la migration SQL n’a pas été lancée sur Supabase.</div>}

          <section className="panel" id="reseaux">
            <div className="ptitle"><h2>Réseaux actifs</h2><span className="note">Réseaux proposés par défaut dans les nouveaux briefs et dans la stratégie automatique. Chaque brief peut encore cocher ou décocher un réseau.</span></div>
            <div className="pbody netpick">
              {NETWORKS.map((n) => (
                <label key={n.id} className="switch">
                  <input type="checkbox" role="switch" checked={nets.includes(n.id)} disabled={nets.length === 1 && nets.includes(n.id)}
                    onChange={(e) => { setNets((x) => (e.target.checked ? [...x, n.id] : x.filter((y) => y !== n.id))); setDirty(true); }} />
                  <span className="track" aria-hidden="true"><span /></span>
                  <span className="net" style={{ ['--nc' as string]: n.color }}>{n.label}</span>
                  <span className="note">{n.hint}{n.id === 'facebook' ? ' · nécessite une page Facebook connectée dans Buffer' : ''}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="panel" id="volumes">
            <div className="ptitle"><h2>Volumes mensuels</h2><span className="note">Nombre de contenus que Claude propose chaque mois, selon le rythme choisi dans le brief du mois.</span></div>
            <div className="pbody" style={{ display: 'grid', gap: 18 }}>
              <div className="rhythms">
                {RHYTHMS.map((r) => (
                  <button key={r.id} type="button" className={`rcard ${edit === r.id ? 'on' : ''}`} aria-pressed={edit === r.id} onClick={() => setEdit(r.id)}>
                    <span className="rl">{r.label}{def === r.id && <span className="chip">par défaut</span>}</span>
                    <b>{total(r.id)}</b><span className="note">contenus / mois · ≈ {perWeek(total(r.id))} par semaine</span>
                    <span className="note">{ordered.map((n) => `${NET[n].label} ${netTotal(n, r.id)}`).join(' · ')}</span>
                  </button>
                ))}
              </div>
              <div className="acts">
                <span>Tu modifies le rythme <b>{RHYTHMS.find((r) => r.id === edit)?.label}</b>.</span>
                {def !== edit && <button type="button" className="sm" onClick={() => touch(setDef)(edit)}>En faire le rythme par défaut</button>}
              </div>
              <div className="netcards">
                {(['instagram', 'facebook'] as KN[]).map((n) => netCard(n, <>
                  {row('post', vol[n][edit].post, (v) => setKind(n, 'post', v))}
                  {row('carrousel', vol[n][edit].carrousel, (v) => setKind(n, 'carrousel', v), n === 'facebook' ? '(album)' : undefined)}
                  {row('story', vol[n][edit].story, (v) => setKind(n, 'story', v), '(3 écrans)')}
                  {row('reel', vol[n][edit].reel, (v) => setKind(n, 'reel', v))}
                </>, kindTotal(n, edit), 'contenus'))}
                {netCard('tiktok', row('video', vol.tiktok[edit], (v) => setNet('tiktok', v)), vol.tiktok[edit], 'vidéos')}
                {netCard('pinterest', row('pin', vol.pinterest[edit], (v) => setNet('pinterest', v)), vol.pinterest[edit], 'épingles')}
              </div>
            </div>
          </section>

          <section className="panel" id="auto">
            <div className="ptitle"><h2>Calendrier et stratégie automatique</h2></div>
            <div className="pbody" style={{ display: 'grid', gap: 16 }}>
              <label style={{ maxWidth: 420 }}>Début du calendrier
                <select value={start} onChange={(e) => touch(setStart)(e.target.value)}>
                  {[...new Set([start, ...monthsAhead(18, new Date(new Date().getFullYear(), new Date().getMonth() - 3, 1)).map((m) => m.id)])].sort()
                    .map((id) => <option key={id} value={id}>{monthFromId(id)?.month ?? id}</option>)}
                </select>
                <span className="note" style={{ fontWeight: 400 }}>Les mois d’avant sont masqués partout (stratégie, batchs, tableau de bord, à faire, publication). Rien n’est supprimé.</span>
              </label>
              <label className="switch">
                <input type="checkbox" role="switch" checked={auto} onChange={(e) => touch(setAuto)(e.target.checked)} />
                <span className="track" aria-hidden="true"><span /></span>
                Préparer automatiquement la stratégie du mois suivant
              </label>
              <div className="form" style={{ opacity: auto ? 1 : 0.5 }}>
                <label>Jour du lancement chaque mois<select value={day} disabled={!auto} onChange={(e) => touch(setDay)(Number(e.target.value))}>{Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Le {d}</option>)}</select></label>
                <label>Rythme utilisé si le brief n’en précise pas<select value={def} disabled={!auto} onChange={(e) => touch(setDef)(e.target.value as Rhythm)}>{RHYTHMS.map((r) => <option key={r.id} value={r.id}>{r.label} · {total(r.id)} contenus</option>)}</select></label>
              </div>
              <div className="genbox">{auto
                ? <>Prochain lancement : <b>le {next.run}</b>, vers 8 h, pour la stratégie de <b>{next.target}</b>. Si ce mois a déjà un brief, Claude le suit ; s’il est déjà proposé ou en préparation, rien n’est relancé.</>
                : <>Désactivé : les stratégies ne se lancent qu’à la main, depuis la page Stratégie.</>}</div>
            </div>
          </section>

          <section className="panel" id="labo">
            <div className="ptitle"><h2>Labo</h2><span className="note">Chaque mois, Claude invente de nouveaux modèles à la charte (à partir des résultats et de vos retours). Ils n’entrent dans les créations qu’une fois validés dans la page Labo.</span></div>
            <div className="pbody" style={{ display: 'grid', gap: 16 }}>
              {s && !('lab_auto' in s) && <div className="errbox">Lance d’abord la migration 0007_labo.sql dans Supabase.</div>}
              <label className="switch">
                <input type="checkbox" role="switch" checked={labAuto} onChange={(e) => touch(setLabAuto)(e.target.checked)} />
                <span className="track" aria-hidden="true"><span /></span>
                Lancer automatiquement un run du labo chaque mois
              </label>
              <div className="form" style={{ opacity: labAuto ? 1 : 0.5 }}>
                <label>Jour du run<select value={labDay} disabled={!labAuto} onChange={(e) => touch(setLabDay)(Number(e.target.value))}>{Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Le {d}</option>)}</select></label>
                <label>Modèles par run<select value={labCount} disabled={!labAuto} onChange={(e) => touch(setLabCount)(Number(e.target.value))}>{[3, 4, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              </div>
              <div className="genbox">{labAuto
                ? <>Le {labDay} de chaque mois, vers 8 h : {labCount} nouveaux modèles à valider{labDay < day ? <>, avant la stratégie du {day}</> : null}. Alerte Slack quand ils sont prêts.</>
                : <>Désactivé : les runs ne se lancent qu’à la main, depuis la page Labo.</>}</div>
            </div>
          </section>

          <EvolSettings settings={s} />

          <BufferSettings />

          <NotionSettings />

          <SlackSettings />

          <section className="panel" id="figma">
            <div className="ptitle"><h2>Figma</h2><span className="note">Fichier dans lequel Claude crée les visuels.</span></div>
            <div className="pbody acts">
              <label style={{ flex: '1 1 320px' }}>Clé du fichier « LUMA - Réseaux Sociaux »<input value={figma} onChange={(e) => touch(setFigma)(e.target.value)} placeholder="tfrcIclPM872eW8MS7XWWp" /></label>
              {figma.trim() && isHttps(`https://www.figma.com/design/${figma.trim()}`) && <a className="btn" style={{ alignSelf: 'end' }} href={`https://www.figma.com/design/${encodeURIComponent(figma.trim())}`} target="_blank" rel="noopener noreferrer">Ouvrir le fichier ↗</a>}
            </div>
          </section>

          <div id="reprise"><Migration /></div>
        </div>
      </main>
      {dirty && (
        <div className="savebar" role="region" aria-label="Modifications non enregistrées">
          <span>Modifications non enregistrées</span>
          <span className="sp" />
          <button type="button" onClick={() => { if (s) load(s); setDirty(false); }}>Annuler</button>
          <button type="button" className="pri" disabled={saving} onClick={save}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      )}
    </>
  );
}
