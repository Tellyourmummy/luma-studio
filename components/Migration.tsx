'use client';
import { useState } from 'react';
import JSZip from 'jszip';
import { useToast } from './ui';
import { supabase } from '@/lib/supabase/client';

/* Reprise des données exportées depuis l'ancien Luma Studio (artefact claude.ai) :
   un ZIP contenant data.json et, en option, assets/<id> (calques et vidéos). */

type Old = Record<string, unknown> & { id: string };
const ms = (v: unknown) => (typeof v === 'number' ? new Date(v).toISOString() : typeof v === 'string' ? v : null);
const frToIso = (s: unknown) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s ?? '')); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
const KIND_MAP: Record<string, string> = { car: 'carrousel', post: 'post', story: 'story', reel: 'reel', libre: 'libre' };

export default function Migration() {
  const toast = useToast();
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const say = (m: string) => setLog((l) => [...l, m]);

  async function run(file: File) {
    setBusy(true); setLog([]);
    const sb = supabase();
    try {
      const zip = await JSZip.loadAsync(file);
      const dataFile = zip.file('data.json');
      if (!dataFile) throw new Error('data.json introuvable dans le ZIP.');
      const d = JSON.parse(await dataFile.async('string')) as { plans?: Old[]; proposals?: Old[]; batches?: Old[]; items?: Old[] };

      // 1. Fichiers : assets/<id>.<ext> → media/legacy/<id>.<ext>
      const paths: Record<string, string> = {};
      const files = Object.values(zip.files).filter((f) => !f.dir && f.name.startsWith('assets/'));
      let n = 0;
      for (const f of files) {
        const base = f.name.slice('assets/'.length);
        const idPart = base.replace(/\.[^.]+$/, '');
        const ext = (base.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'bin').toLowerCase();
        const type = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'mp4' ? 'video/mp4' : 'application/octet-stream';
        const path = `legacy/${idPart}.${ext}`;
        const { error } = await sb.storage.from('media').upload(path, await f.async('blob'), { contentType: type, upsert: true });
        if (error) throw new Error(`Envoi de ${base} : ${error.message}`);
        paths[idPart] = path;
        if (++n % 10 === 0) say(`Fichiers envoyés : ${n}/${files.length}`);
      }
      if (files.length) say(`Fichiers envoyés : ${files.length}/${files.length}`);
      const p = (id: unknown) => (typeof id === 'string' ? paths[id] ?? null : null);

      // 2. Plans
      const plans = (d.plans ?? []).map((x) => {
        const ob = (x.brief ?? {}) as Record<string, unknown>;
        return {
          id: x.id, year: x.year, month_index: x.monthIndex, month: x.month, name: x.name ?? null,
          status: ['brouillon', 'en_preparation', 'proposition', 'converti', 'erreur'].includes(String(x.status)) ? x.status : 'proposition',
          summary: x.summary ?? null, objectives: x.objectives ?? [], pillars: x.pillars ?? [],
          rhythm: Array.isArray(x.rhythm) ? { instagram: x.rhythm } : x.rhythm ?? {},
          kpis: x.kpis ?? [], trends: x.trends ?? [], moments: x.moments ?? [],
          brief: {
            topics: ((ob.topics as Old[]) ?? []).map((t) => ({ id: t.id, title: t.title, priority: t.priority ?? 'incontournable', date: t.date || undefined, network: 'instagram', kind: KIND_MAP[String(t.type ?? 'libre')] ?? 'libre', details: t.details ?? '' })),
            recos: [ob.recos, x.request].filter(Boolean).join('\n'), avoid: ob.avoid ?? '', rhythm: ob.volume ?? 'standard', networks: ['instagram', 'tiktok', 'pinterest'],
          },
          error: x.error ?? null, batch_id: x.batchId ?? null, created_at: ms(x.createdAt) ?? undefined,
        };
      });
      if (plans.length) { const { error } = await sb.from('plans').upsert(plans); if (error) throw new Error('Plans : ' + error.message); }
      say(`Stratégies : ${plans.length}`);

      // 3. Propositions
      const props = (d.proposals ?? []).map((x) => ({
        id: x.id, plan_id: x.planId, network: 'instagram', idx: x.index ?? null, date: x.date ?? null, time: x.time ?? null,
        type: x.type, format: x.format ?? 'seul', pillar: x.pillar ?? null, trend: x.trend ?? null, hook: x.hook ?? null, objective: x.objective ?? null,
        caption: x.caption ?? null, notes: x.notes ?? null, topic_id: x.topicId ?? null, origin: x.origin === 'manuel' ? 'manuel' : 'claude',
        status: ['proposee', 'retenue', 'ecartee'].includes(String(x.status)) ? x.status : 'proposee', item_id: x.itemId ?? null, batch_id: x.batchId ?? null,
      }));
      for (let i = 0; i < props.length; i += 200) { const { error } = await sb.from('proposals').upsert(props.slice(i, i + 200)); if (error) throw new Error('Propositions : ' + error.message); }
      say(`Propositions : ${props.length}`);

      // 4. Batchs puis contenus
      const batches = (d.batches ?? []).map((x) => ({
        id: x.id, name: x.name, month: x.month ?? null, source: x.source ?? null, plan_id: x.planId ?? null,
        status: ['en_attente', 'demande', 'en_cours', 'termine', 'partiel', 'erreur'].includes(String(x.status)) ? x.status : 'termine',
        item_count: x.itemCount ?? 0, created_at: ms(x.createdAt) ?? undefined, finished_at: ms(x.finishedAt),
      }));
      if (batches.length) { const { error } = await sb.from('batches').upsert(batches); if (error) throw new Error('Batchs : ' + error.message); }
      say(`Batchs : ${batches.length}`);
      const items = (d.items ?? []).map((x) => ({
        id: x.id, batch_id: x.batchId, idx: x.index ?? 0, network: 'instagram', type: x.type, format: x.format ?? 'seul',
        caption: x.caption ?? null, hook: x.hook ?? null, month: x.month ?? null, date_iso: (x.dateIso as string) || frToIso(x.date), time: x.time ?? null,
        notes: x.notes ?? null, proposal_id: x.proposalId ?? null, animated: typeof x.animated === 'boolean' ? x.animated : null,
        status: ['en_attente', 'a_reprendre', 'en_cours', 'pret', 'erreur'].includes(String(x.status)) ? x.status : 'en_attente',
        error: x.error ?? null, revision: x.revision ?? null, rubrique: x.rubrique ?? null, decisions: x.decisions ?? [],
        figma_url: x.figmaUrl ?? null, figma_page_url: x.figmaPageUrl ?? null, preset: x.preset ?? null,
        slides: ((x.slides as Old[]) ?? []).map((s) => ({ bg: p(s.bg), fg: p(s.fg), w: s.w, h: s.h, blocks: s.blocks ?? [] })).filter((s) => s.bg),
        videos: ((x.videos as Old[]) ?? []).map((v) => ({ path: p(v.assetId), preset: v.preset, duration: v.duration })).filter((v) => v.path),
      }));
      for (let i = 0; i < items.length; i += 100) { const { error } = await sb.from('items').upsert(items.slice(i, i + 100)); if (error) throw new Error('Contenus : ' + error.message); }
      const noImg = items.filter((i) => i.status === 'pret' && !i.slides.length).length;
      say(`Contenus : ${items.length}${noImg ? ` (dont ${noImg} sans visuels : export « données seules » ou fichiers manquants)` : ''}`);
      toast('Reprise terminée.');
    } catch (e) {
      say('Erreur : ' + (e instanceof Error ? e.message : String(e)));
      toast('Reprise interrompue.');
    }
    setBusy(false);
  }

  return (
    <section className="panel">
      <div className="ptitle"><h2>Reprendre les données de l’ancien studio</h2></div>
      <div className="pbody" style={{ display: 'grid', gap: 12 }}>
        <p className="note" style={{ margin: 0 }}>Dans l’ancien Luma Studio (artefact claude.ai), clique sur « Exporter pour la migration » en bas du menu, puis dépose ici le ZIP obtenu. Stratégies, propositions, batchs et visuels sont repris ; relancer la reprise met simplement à jour les mêmes éléments.</p>
        <div className="acts">
          <label className="btn" style={{ cursor: 'pointer', display: 'inline-flex' }}>
            {busy ? 'Reprise en cours…' : 'Choisir le ZIP'}
            <input type="file" accept=".zip" className="hide" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) run(f); e.target.value = ''; }} />
          </label>
        </div>
        {log.length > 0 && <div className="pre">{log.join('\n')}</div>}
      </div>
    </section>
  );
}
