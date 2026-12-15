'use client';
import { useEffect, useMemo, useState } from 'react';
import { Bar, NetTag, Seg, useToast } from '@/components/ui';
import Migration from '@/components/Migration';
import SlackSettings from '@/components/SlackSettings';
import BufferSettings from '@/components/BufferSettings';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { DEFAULT_VOLUMES, IG_KINDS, KIND, MOIS, NET, RHYTHMS, isHttps, type Network, type Rhythm, type Volumes } from '@/lib/constants';
import type { Settings } from '@/lib/types';

type IgKey = 'post' | 'carrousel' | 'story' | 'reel';
const WEEKS = 4.33;
const perWeek = (n: number) => (n / WEEKS).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const SECTIONS = [['volumes', 'Volumes mensuels'], ['auto', 'Stratégie automatique'], ['buffer', 'Buffer'], ['slack', 'Alertes Slack'], ['figma', 'Figma'], ['reprise', 'Reprise des données']] as const;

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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<Rhythm>('standard');

  function load(x: Settings) {
    setVol({ ...DEFAULT_VOLUMES, ...x.volumes });
    setDef(x.default_rhythm); setAuto(x.auto_strategy); setDay(x.auto_strategy_day); setFigma(x.figma_file_key ?? '');
  }
  useEffect(() => { if (s && !dirty) { load(s); setEdit(s.default_rhythm); } }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const touch = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setDirty(true); };
  const setIg = (k: IgKey, v: number) => { setVol((x) => ({ ...x, instagram: { ...x.instagram, [edit]: { ...x.instagram[edit], [k]: v } } })); setDirty(true); };
  const setNet = (n: 'tiktok' | 'pinterest', v: number) => { setVol((x) => ({ ...x, [n]: { ...x[n], [edit]: v } })); setDirty(true); };
  const igTotal = (r: Rhythm) => IG_KINDS.reduce((a, k) => a + vol.instagram[r][k as IgKey], 0);
  const total = (r: Rhythm) => igTotal(r) + vol.tiktok[r] + vol.pinterest[r];
  const next = useMemo(() => nextRun(day), [day]);

  async function save() {
    setSaving(true);
    const { data: u } = await supabase().auth.getUser();
    const { error } = await supabase().from('settings').update({ volumes: vol, default_rhythm: def, auto_strategy: auto, auto_strategy_day: day, figma_file_key: figma.trim() || null, updated_by: u.user?.id }).eq('id', 1);
    setSaving(false);
    if (error) toast('Enregistrement impossible : ' + error.message);
    else { setDirty(false); toast('Réglages enregistrés.'); }
  }

  const netCard = (n: Network, children: React.ReactNode, sub: number, unit: string) => (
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

          <section className="panel" id="volumes">
            <div className="ptitle"><h2>Volumes mensuels</h2><span className="note">Nombre de contenus que Claude propose chaque mois, selon le rythme choisi dans le brief du mois.</span></div>
            <div className="pbody" style={{ display: 'grid', gap: 18 }}>
              <div className="rhythms">
                {RHYTHMS.map((r) => (
                  <button key={r.id} type="button" className={`rcard ${edit === r.id ? 'on' : ''}`} aria-pressed={edit === r.id} onClick={() => setEdit(r.id)}>
                    <span className="rl">{r.label}{def === r.id && <span className="chip">par défaut</span>}</span>
                    <b>{total(r.id)}</b><span className="note">contenus / mois · ≈ {perWeek(total(r.id))} par semaine</span>
                    <span className="note">Instagram {igTotal(r.id)} · TikTok {vol.tiktok[r.id]} · Pinterest {vol.pinterest[r.id]}</span>
                  </button>
                ))}
              </div>
              <div className="acts">
                <span>Tu modifies le rythme <b>{RHYTHMS.find((r) => r.id === edit)?.label}</b>.</span>
                {def !== edit && <button type="button" className="sm" onClick={() => touch(setDef)(edit)}>En faire le rythme par défaut</button>}
              </div>
              <div className="netcards">
                {netCard('instagram', <>
                  {row('post', vol.instagram[edit].post, (v) => setIg('post', v))}
                  {row('carrousel', vol.instagram[edit].carrousel, (v) => setIg('carrousel', v))}
                  {row('story', vol.instagram[edit].story, (v) => setIg('story', v), '(3 écrans)')}
                  {row('reel', vol.instagram[edit].reel, (v) => setIg('reel', v))}
                </>, igTotal(edit), 'contenus')}
                {netCard('tiktok', row('video', vol.tiktok[edit], (v) => setNet('tiktok', v)), vol.tiktok[edit], 'vidéos')}
                {netCard('pinterest', row('pin', vol.pinterest[edit], (v) => setNet('pinterest', v)), vol.pinterest[edit], 'épingles')}
              </div>
            </div>
          </section>

          <section className="panel" id="auto">
            <div className="ptitle"><h2>Stratégie automatique</h2></div>
            <div className="pbody" style={{ display: 'grid', gap: 16 }}>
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

          <BufferSettings />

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
