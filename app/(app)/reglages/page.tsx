'use client';
import { useEffect, useState } from 'react';
import { Bar, useToast } from '@/components/ui';
import Migration from '@/components/Migration';
import { useLive } from '@/lib/hooks';
import { supabase } from '@/lib/supabase/client';
import { DEFAULT_VOLUMES, IG_KINDS, KIND, RHYTHMS, type Rhythm, type Volumes } from '@/lib/constants';
import type { Settings } from '@/lib/types';

export default function Reglages() {
  const { rows, loading } = useLive<Settings>('settings');
  const s = rows[0];
  const toast = useToast();
  const [vol, setVol] = useState<Volumes>(DEFAULT_VOLUMES);
  const [rhythm, setRhythm] = useState<Rhythm>('standard');
  const [auto, setAuto] = useState(true);
  const [day, setDay] = useState(15);
  const [figma, setFigma] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!s || dirty) return;
    setVol({ ...DEFAULT_VOLUMES, ...s.volumes });
    setRhythm(s.default_rhythm); setAuto(s.auto_strategy); setDay(s.auto_strategy_day); setFigma(s.figma_file_key ?? '');
  }, [s, dirty]);

  const num = (v: string) => Math.max(0, Math.min(200, Math.round(Number(v) || 0)));
  function setIg(r: Rhythm, k: 'post' | 'carrousel' | 'story' | 'reel', v: string) {
    setDirty(true); setVol((x) => ({ ...x, instagram: { ...x.instagram, [r]: { ...x.instagram[r], [k]: num(v) } } }));
  }
  function setNet(n: 'tiktok' | 'pinterest', r: Rhythm, v: string) {
    setDirty(true); setVol((x) => ({ ...x, [n]: { ...x[n], [r]: num(v) } }));
  }
  async function save() {
    const { data: u } = await supabase().auth.getUser();
    const { error } = await supabase().from('settings').update({ volumes: vol, default_rhythm: rhythm, auto_strategy: auto, auto_strategy_day: day, figma_file_key: figma.trim() || null, updated_by: u.user?.id }).eq('id', 1);
    if (error) toast('Enregistrement impossible : ' + error.message);
    else { setDirty(false); toast('Réglages enregistrés.'); }
  }
  const igTotal = (r: Rhythm) => IG_KINDS.reduce((a, k) => a + (vol.instagram[r][k as 'post'] ?? 0), 0);

  return (
    <>
      <Bar crumb="Studio" title="Réglages">
        <button type="button" className="pri" disabled={!dirty} onClick={save}>Enregistrer</button>
      </Bar>
      <main className="content">
        {loading ? <p className="note">Chargement…</p> : !s ? <div className="errbox">Réglages introuvables : la migration SQL n’a pas été lancée sur Supabase.</div> : null}
        <section className="panel">
          <div className="ptitle"><h2>Volumes mensuels</h2><span className="note">Nombre de contenus que Claude propose par mois, selon le rythme choisi dans le brief.</span></div>
          <div className="scroll vol"><table>
            <thead><tr><th>Réseau</th><th>Type</th>{RHYTHMS.map((r) => <th key={r.id}>{r.label}</th>)}</tr></thead>
            <tbody>
              {IG_KINDS.map((k, i) => (
                <tr key={k}>
                  {i === 0 && <td rowSpan={IG_KINDS.length + 1} style={{ fontWeight: 500, verticalAlign: 'top' }}>Instagram</td>}
                  <td><span className="ty"><i style={{ background: KIND[k].color }} />{KIND[k].label}{k === 'story' ? ' (3 écrans)' : ''}</span></td>
                  {RHYTHMS.map((r) => <td key={r.id}><input type="number" min={0} max={200} aria-label={`${KIND[k].label} ${r.label}`} value={vol.instagram[r.id][k as 'post']} onChange={(e) => setIg(r.id, k as 'post', e.target.value)} /></td>)}
                </tr>
              ))}
              <tr><td className="note">Total Instagram</td>{RHYTHMS.map((r) => <td key={r.id}><b>{igTotal(r.id)}</b></td>)}</tr>
              <tr><td style={{ fontWeight: 500 }}>TikTok</td><td><span className="ty"><i style={{ background: KIND.video.color }} />Vidéos 9:16</span></td>
                {RHYTHMS.map((r) => <td key={r.id}><input type="number" min={0} max={200} aria-label={`TikTok ${r.label}`} value={vol.tiktok[r.id]} onChange={(e) => setNet('tiktok', r.id, e.target.value)} /></td>)}</tr>
              <tr><td style={{ fontWeight: 500 }}>Pinterest</td><td><span className="ty"><i style={{ background: KIND.pin.color }} />Épingles 2:3</span></td>
                {RHYTHMS.map((r) => <td key={r.id}><input type="number" min={0} max={200} aria-label={`Pinterest ${r.label}`} value={vol.pinterest[r.id]} onChange={(e) => setNet('pinterest', r.id, e.target.value)} /></td>)}</tr>
              <tr><td colSpan={2} style={{ fontWeight: 500 }}>Total tous réseaux</td>{RHYTHMS.map((r) => <td key={r.id}><b>{igTotal(r.id) + vol.tiktok[r.id] + vol.pinterest[r.id]}</b></td>)}</tr>
            </tbody>
          </table></div>
        </section>
        <section className="panel">
          <div className="ptitle"><h2>Stratégie automatique</h2></div>
          <div className="pbody form">
            <label className="row"><input type="checkbox" checked={auto} onChange={(e) => { setDirty(true); setAuto(e.target.checked); }} />Préparer automatiquement la stratégie du mois suivant</label>
            <label>Jour du lancement (heure de Madrid, vers 8 h)<input type="number" min={1} max={28} value={day} onChange={(e) => { setDirty(true); setDay(Math.max(1, Math.min(28, Number(e.target.value) || 15))); }} /></label>
            <label>Rythme par défaut des nouveaux mois<select value={rhythm} onChange={(e) => { setDirty(true); setRhythm(e.target.value as Rhythm); }}>{RHYTHMS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
            <p className="note" style={{ gridColumn: '1/-1', margin: 0 }}>Exemple : le {day} janvier, Claude prépare février. Si le brief de février est déjà rempli, il le suit ; si février est déjà proposé ou en préparation, rien n’est relancé.</p>
          </div>
        </section>
        <section className="panel">
          <div className="ptitle"><h2>Figma</h2></div>
          <div className="pbody form"><label>Clé du fichier « LUMA - Réseaux Sociaux »<input value={figma} onChange={(e) => { setDirty(true); setFigma(e.target.value); }} /></label></div>
        </section>
        <Migration />
      </main>
    </>
  );
}
