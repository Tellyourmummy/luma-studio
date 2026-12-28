#!/usr/bin/env node
// Outil en ligne de commande utilisé par la routine Claude « Production » pour lire et écrire
// la base Supabase et le stockage de Luma Studio. Aucune dépendance (Node 20+).
//
// Authentification : dans l'environnement cloud de la routine, la clé secrète Supabase (sb_secret_…)
// est un « network secret » que le proxy ajoute dans l'en-tête `apikey` : ce script n'envoie donc
// aucune clé. En local, on peut définir SUPABASE_SECRET_KEY pour tester.
//
// Variables : STUDIO_SUPABASE_URL=https://xxxx.supabase.co (obligatoire)
//
// Commandes (sortie JSON sur stdout) :
//   context <planId>                     plan + propositions + réglages + mois précédent
//   plan:set <planId> <fichier.json>     met à jour des champs du plan
//   proposals:write <planId> <fichier.json> --mode preparer|mettre_a_jour|refaire
//                                        nettoie selon le mode puis insère les propositions du fichier
//   batch <batchId>                      batch + contenus
//   batch:set <batchId> <fichier.json>
//   item:claim <itemId>                  passe en_attente/a_reprendre → en_cours (sinon refus)
//   item:set <itemId> <fichier.json>     (caption / pin_title : seulement si l'équipe demande de corriger la légende)
//   upload <fichier local> <chemin dans le bucket media>
//   download <chemin dans le bucket media> <fichier local>   (visuels déposés par l'équipe : items.missing[].file)
//   run:done <strategie|batch|labo|evolution> <cible> <termine|erreur> [message]
//
// Labo de modèles et variété :
//   layouts [--format post|story|tiktok|pin]   modèles VALIDÉS (spec complète, à passer à lumaBuild en SPEC.layouts)
//                                        + leur utilisation récente (pour varier)
//   report [--months 3]                  rapport créatif : modèles, fonds, placements les plus vus et les plus performants
//   lab:context <runId>                  run + tous les modèles (statut, commentaires) + rapport + prochain code libre
//   lab:run:set <runId> <fichier.json>   statut du run (en_cours, a_valider, erreur), figma_page_url, error…
//   lab:propose <runId> <fichier.json>   enregistre les modèles proposés (tableau) ; code attribué s'il manque
//
// Recommandations (routine « Évolutions ») :
//   evol <id>                            la demande (texte, échanges, branche, statut)
//   evol:set <id> <fichier.json>         status (en_cours|a_preciser|a_valider|erreur), title, summary, test_steps, migration,
//                                        branch, pr_number, pr_url, head_sha, error, started_at, ready_at
//   evol:message <id> <fichier.txt>      ajoute un message de Claude au fil (questions, réponses, explications)

import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

const BASE = (process.env.STUDIO_SUPABASE_URL || '').replace(/\/+$/, '');
if (!/^https:\/\/[^/]+$/.test(BASE)) fail('STUDIO_SUPABASE_URL manquante ou invalide (https://xxxx.supabase.co).');
const KEY = process.env.SUPABASE_SECRET_KEY;

function fail(msg, extra) {
  process.stdout.write(JSON.stringify({ ok: false, error: msg, ...(extra ? { detail: extra } : {}) }, null, 1) + '\n');
  process.exit(1);
}
function out(data) { process.stdout.write(JSON.stringify({ ok: true, ...data }, null, 1) + '\n'); }

async function api(method, path, body, headers = {}) {
  const h = { ...headers };
  if (KEY) h.apikey = KEY;
  if (body !== undefined && !(body instanceof Uint8Array) && !h['Content-Type']) h['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? ' — clé Supabase absente : vérifie le network secret (en-tête apikey) de l’environnement.' : '';
    fail(`${method} ${path} → HTTP ${res.status}${hint}`, json);
  }
  return json;
}
const rest = (method, table, query = '', body, prefer) =>
  api(method, `/rest/v1/${table}${query ? '?' + query : ''}`, body, prefer ? { Prefer: prefer } : {});
const eq = (v) => 'eq.' + encodeURIComponent(v);
const inList = (arr) => 'in.(' + arr.map((v) => `"${String(v).replace(/"/g, '')}"`).join(',') + ')';
async function readJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch (e) { fail(`Fichier JSON illisible : ${file} (${e.message})`); }
}
function checkId(v, re, what) { if (!re.test(v || '')) fail(`${what} invalide : ${v}`); return v; }

const PLAN_FIELDS = ['name', 'status', 'summary', 'objectives', 'pillars', 'rhythm', 'kpis', 'trends', 'moments', 'error', 'brief'];
const PROP_FIELDS = ['network', 'date', 'time', 'type', 'format', 'pillar', 'trend', 'hook', 'objective', 'caption', 'notes', 'topic_id'];
const ITEM_FIELDS = ['status', 'error', 'rubrique', 'decisions', 'figma_url', 'figma_page_url', 'slides', 'videos', 'animated', 'hook', 'revision', 'preset', 'layouts', 'fingerprint', 'missing', 'caption', 'pin_title'];
const LAYOUT_FIELDS = ['code', 'name', 'description', 'format', 'role', 'networks', 'fields', 'spec', 'sample', 'stress', 'preview_url', 'figma_url'];
const EVOL_FIELDS = ['status', 'title', 'summary', 'test_steps', 'migration', 'branch', 'pr_number', 'pr_url', 'head_sha', 'error', 'started_at', 'ready_at'];
const RUN_FIELDS = ['status', 'title', 'figma_page_url', 'error', 'started_at', 'finished_at', 'count'];
const BATCH_FIELDS = ['status', 'started_at', 'finished_at', 'item_count'];
const pick = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => keys.includes(k)));

const [cmd, ...args] = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf('--' + name); const eqv = args.find((a) => a.startsWith(`--${name}=`)); return eqv ? eqv.split('=')[1] : i > -1 ? args[i + 1] : def; };

/** Rapport créatif : ce qui a été produit ces derniers mois (empreintes des slides) et ce qui a marché (Buffer). */
async function creativeReport(months = 3) {
  const since = new Date(Date.now() - months * 31 * 864e5).toISOString();
  const items = await rest('GET', 'items', `created_at=gte.${since}&select=id,network,type,format,month,layouts,fingerprint,rubrique&limit=2000`);
  const posts = await rest('GET', 'buffer_posts', `select=item_id,status,network,metrics&item_id=not.is.null&limit=5000`);
  const sent = new Map();
  for (const p of posts) if (p.status === 'sent') sent.set(p.item_id, [...(sent.get(p.item_id) || []), p.metrics || {}]);
  const rate = (ms) => { const r = ms.map((m) => m.engagementRate).filter((x) => typeof x === 'number'); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null; };
  const allRates = [...sent.values()].flat();
  const avgRate = rate(allRates);
  const tally = (key) => {
    const t = {};
    for (const it of items) for (const f of it.fingerprint || []) { const k = f?.[key] ?? '—'; t[k] = (t[k] || 0) + 1; }
    return Object.fromEntries(Object.entries(t).sort((a, b) => b[1] - a[1]));
  };
  const slides = items.reduce((a, it) => a + (it.fingerprint || []).length, 0);
  // Par modèle (codes L… du labo + recettes R/S/P vues dans les empreintes) : contenus, publiés, engagement moyen.
  const byModel = {};
  for (const it of items) {
    const codes = new Set([...(it.layouts || []), ...(it.fingerprint || []).map((f) => f?.modele).filter(Boolean)]);
    for (const c of codes) {
      const o = byModel[c] || (byModel[c] = { contenus: 0, publies: 0, metrics: [] });
      o.contenus += 1;
      const m = sent.get(it.id);
      if (m) { o.publies += 1; o.metrics.push(...m); }
    }
  }
  const models = Object.entries(byModel).map(([code, o]) => ({ code, contenus: o.contenus, publies: o.publies, engagement: rate(o.metrics) }))
    .sort((a, b) => b.contenus - a.contenus);
  const ranked = models.filter((m) => m.publies >= 2 && m.engagement !== null).sort((a, b) => b.engagement - a.engagement);
  return {
    periode: `${months} derniers mois`, contenus: items.length, slides, engagementMoyen: avgRate,
    modeles: models, meilleurs: ranked.slice(0, 5), moinsBons: ranked.slice(-5).reverse(),
    fonds: tally('fond'), placementTitre: tally('titre'), alignement: tally('alignement'),
    surUtilises: models.filter((m) => items.length >= 10 && m.contenus / items.length > 0.25).map((m) => m.code),
  };
}

switch (cmd) {
  case 'context': {
    const id = checkId(args[0], /^p\d{6}$/, 'Plan');
    const [plan] = await rest('GET', 'plans', `id=${eq(id)}&select=*`);
    if (!plan) fail(`Plan ${id} introuvable.`);
    const proposals = await rest('GET', 'proposals', `plan_id=${eq(id)}&select=*&order=date.asc,time.asc`);
    const [settings] = await rest('GET', 'settings', 'id=eq.1&select=*');
    const prevPlans = await rest('GET', 'plans', `id=lt.${id}&select=id,month,name,summary&order=id.desc&limit=1`);
    const prev = prevPlans[0] ? { ...prevPlans[0], hooks: (await rest('GET', 'proposals', `plan_id=${eq(prevPlans[0].id)}&select=network,type,hook,date`)).map((p) => `${p.network} ${p.type} ${p.date} : ${p.hook}`) } : null;
    out({ plan, proposals, settings, previous: prev });
    break;
  }
  case 'plan:set': {
    const id = checkId(args[0], /^p\d{6}$/, 'Plan');
    const data = pick(await readJson(args[1]), PLAN_FIELDS);
    const r = await rest('PATCH', 'plans', `id=${eq(id)}`, data, 'return=representation');
    out({ plan: r[0] ? { id: r[0].id, status: r[0].status } : null });
    break;
  }
  case 'proposals:write': {
    const id = checkId(args[0], /^p\d{6}$/, 'Plan');
    const list = await readJson(args[1]);
    const mi = args.indexOf('--mode');
    const mode = (args.find((a) => a.startsWith('--mode=')) || '').slice(7) || (mi > -1 ? args[mi + 1] : '') || 'preparer';
    if (!['preparer', 'mettre_a_jour', 'refaire'].includes(mode)) fail('Mode invalide : ' + mode);
    if (!Array.isArray(list)) fail('Le fichier doit contenir un tableau de propositions.');
    const existing = await rest('GET', 'proposals', `plan_id=${eq(id)}&select=id,idx,status,origin,item_id`);
    // Ce qui est gardé : jamais ce qui est déjà en production ; en mise à jour, aussi les retenues et les ajouts manuels.
    const keep = existing.filter((p) => p.item_id || (mode === 'mettre_a_jour' && (p.status === 'retenue' || p.origin === 'manuel')) || (mode === 'preparer' && p.origin === 'manuel'));
    const drop = existing.filter((p) => !keep.includes(p));
    for (let i = 0; i < drop.length; i += 100) await rest('DELETE', 'proposals', `id=${inList(drop.slice(i, i + 100).map((p) => p.id))}`);
    let n = Math.max(0, ...keep.map((p) => p.idx || 0));
    const used = new Set(keep.map((p) => p.id));
    const rows = list.map((p) => {
      n += 1;
      let pid = `${id}-${String(n).padStart(2, '0')}`;
      while (used.has(pid)) { n += 1; pid = `${id}-${String(n).padStart(2, '0')}`; }
      used.add(pid);
      // PostgREST exige les mêmes clés sur chaque ligne d'un envoi groupé : on complète avec null.
      const r = { id: pid, plan_id: id, idx: n, origin: 'claude', status: 'proposee', ...Object.fromEntries(PROP_FIELDS.map((k) => [k, null])), ...pick(p, PROP_FIELDS) };
      if (!r.format) r.format = 'seul';
      if (!['instagram', 'facebook', 'tiktok', 'pinterest'].includes(r.network)) fail(`Réseau invalide pour « ${r.hook} »`);
      if (r.network === 'tiktok') { r.type = 'video'; r.format = 'seul'; }
      if (r.network === 'pinterest') { r.type = 'pin'; r.format = 'seul'; }
      if ((r.network === 'instagram' || r.network === 'facebook') && !['post', 'story', 'reel'].includes(r.type)) fail(`Type ${r.network} invalide pour « ${r.hook} »`);
      if (r.type === 'story') r.format = 'carrousel';
      if (r.type === 'reel') r.format = 'seul';
      return r;
    });
    for (let i = 0; i < rows.length; i += 200) await rest('POST', 'proposals', '', rows.slice(i, i + 200), 'return=minimal');
    out({ mode, kept: keep.length, deleted: drop.length, inserted: rows.length });
    break;
  }
  case 'batch': {
    const id = checkId(args[0], /^[a-z0-9-]{3,40}$/i, 'Batch');
    const [batch] = await rest('GET', 'batches', `id=${eq(id)}&select=*`);
    if (!batch) fail(`Batch ${id} introuvable.`);
    const items = await rest('GET', 'items', `batch_id=${eq(id)}&select=*&order=idx.asc`);
    const [settings] = await rest('GET', 'settings', 'id=eq.1&select=figma_file_key');
    out({ batch, items, figma_file_key: settings?.figma_file_key });
    break;
  }
  case 'batch:set': {
    const id = checkId(args[0], /^[a-z0-9-]{3,40}$/i, 'Batch');
    await rest('PATCH', 'batches', `id=${eq(id)}`, pick(await readJson(args[1]), BATCH_FIELDS), 'return=minimal');
    out({ batch: id });
    break;
  }
  case 'item:claim': {
    const id = checkId(args[0], /^[a-z0-9-]{3,60}$/i, 'Contenu');
    const r = await rest('PATCH', 'items', `id=${eq(id)}&status=in.(en_attente,a_reprendre)`, { status: 'en_cours', error: null }, 'return=representation');
    if (!r.length) fail(`Contenu ${id} déjà pris ou terminé.`);
    out({ item: r[0] });
    break;
  }
  case 'item:set': {
    const id = checkId(args[0], /^[a-z0-9-]{3,60}$/i, 'Contenu');
    const patch = pick(await readJson(args[1]), ITEM_FIELDS);
    const [row] = await rest('PATCH', 'items', `id=${eq(id)}`, patch, 'return=representation');
    // Légende corrigée : même texte sur la proposition de la stratégie.
    const text = pick(patch, ['caption', 'pin_title']);
    if (row?.proposal_id && Object.keys(text).length) await rest('PATCH', 'proposals', `id=${eq(row.proposal_id)}`, text, 'return=minimal');
    out({ item: id });
    break;
  }
  case 'upload': {
    const [file, dest] = args;
    if (!file || !/^[a-zA-Z0-9/_.-]{3,200}$/.test(dest || '') || dest.includes('..')) fail('Usage : upload <fichier> <chemin/dans/media.png>');
    const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.webp': 'image/webp' };
    const bytes = new Uint8Array(await readFile(file));
    await api('POST', `/storage/v1/object/media/${dest}`, bytes, { 'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream', 'x-upsert': 'true' });
    out({ path: dest, bytes: bytes.length });
    break;
  }
  case 'download': {
    const [src, file] = args;
    if (!/^[a-zA-Z0-9/_.-]{3,200}$/.test(src || '') || src.includes('..') || !file) fail('Usage : download <chemin/dans/media.jpg> <fichier local>');
    const res = await fetch(`${BASE}/storage/v1/object/authenticated/media/${src}`, { headers: KEY ? { apikey: KEY } : {} }); // clé ajoutée par l'environnement, comme pour upload
    if (!res.ok) fail(`Téléchargement impossible (${res.status}) : ${src}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    await writeFile(file, bytes);
    out({ path: src, file, bytes: bytes.length, type: res.headers.get('content-type') });
    break;
  }
  case 'layouts': {
    const fmt = flag('format');
    if (fmt && !['post', 'story', 'tiktok', 'pin'].includes(fmt)) fail('Format invalide : ' + fmt);
    const list = await rest('GET', 'layouts', `status=eq.validee${fmt ? '&format=' + eq(fmt) : ''}&select=code,name,description,format,role,networks,fields,spec,sample&order=code.asc`);
    const since = new Date(Date.now() - 62 * 864e5).toISOString();
    const items = await rest('GET', 'items', `created_at=gte.${since}&select=layouts,created_at&limit=2000`);
    const usage = {};
    for (const it of items) for (const c of it.layouts || []) { const u = usage[c] || (usage[c] = { uses: 0, last: null }); u.uses += 1; if (!u.last || it.created_at > u.last) u.last = it.created_at; }
    // Forme attendue par engine.js : { code, name, format, fond, overlayLight?, els } (+ infos pour choisir).
    out({ layouts: list.map((l) => ({ code: l.code, name: l.name, format: l.format, role: l.role, networks: l.networks, description: l.description, fields: l.fields, ...l.spec, usage: usage[l.code] || { uses: 0, last: null } })) });
    break;
  }
  case 'report': {
    out({ report: await creativeReport(Math.min(12, Math.max(1, Number(flag('months', 3)) || 3))) });
    break;
  }
  case 'lab:context': {
    const id = checkId(args[0], /^run-\d{3}$/, 'Run');
    const [run] = await rest('GET', 'lab_runs', `id=${eq(id)}&select=*`);
    if (!run) fail(`Run ${id} introuvable.`);
    const all = await rest('GET', 'layouts', 'select=code,name,description,format,role,networks,status,feedback,run_id&order=code.asc');
    const n = Math.max(0, ...all.map((l) => Number(l.code.slice(1)) || 0));
    out({ run, layouts: all, nextCode: 'L' + String(n + 1).padStart(3, '0'), report: await creativeReport(3) });
    break;
  }
  case 'lab:run:set': {
    const id = checkId(args[0], /^run-\d{3}$/, 'Run');
    const data = pick(await readJson(args[1]), RUN_FIELDS);
    if (data.status && !['en_cours', 'a_valider', 'erreur'].includes(data.status)) fail('Statut de run invalide : ' + data.status);
    await rest('PATCH', 'lab_runs', `id=${eq(id)}`, data, 'return=minimal');
    out({ run: id });
    break;
  }
  case 'lab:propose': {
    const id = checkId(args[0], /^run-\d{3}$/, 'Run');
    const list = await readJson(args[1]);
    if (!Array.isArray(list) || !list.length) fail('Le fichier doit contenir un tableau de modèles.');
    const existing = await rest('GET', 'layouts', 'select=code,status,run_id');
    let n = Math.max(0, ...existing.map((l) => Number(l.code.slice(1)) || 0));
    const rows = list.map((l) => {
      const r = { ...Object.fromEntries(LAYOUT_FIELDS.map((k) => [k, null])), ...pick(l, LAYOUT_FIELDS), run_id: id, status: 'proposee' };
      if (!r.code) { n += 1; r.code = 'L' + String(n).padStart(3, '0'); }
      if (!/^L\d{3}$/.test(r.code)) fail('Code invalide : ' + r.code);
      const old = existing.find((e) => e.code === r.code);
      if (old && (old.run_id !== id || old.status !== 'proposee')) fail(`${r.code} existe déjà (${old.status}, ${old.run_id}) : laisse le code vide pour en attribuer un nouveau.`);
      if (!r.name || !r.spec || !Array.isArray(r.spec.els)) fail(`Modèle ${r.code} : name et spec.els sont obligatoires.`);
      if (!['post', 'story', 'tiktok', 'pin'].includes(r.format)) fail(`Modèle ${r.code} : format invalide.`);
      if (!['couverture', 'interieur', 'fin', 'seul'].includes(r.role)) r.role = 'seul';
      if (!Array.isArray(r.networks) || !r.networks.length) r.networks = r.format === 'pin' ? ['pinterest'] : r.format === 'tiktok' ? ['tiktok'] : ['instagram'];
      for (const k of ['fields', 'sample', 'stress']) if (!r[k]) r[k] = {};
      return r;
    });
    await rest('POST', 'layouts', 'on_conflict=code', rows, 'resolution=merge-duplicates,return=minimal');
    out({ run: id, codes: rows.map((r) => r.code) });
    break;
  }
  case 'evol': {
    const id = checkId(args[0], /^e\d{3,6}$/, 'Demande');
    const [e] = await rest('GET', 'evolutions', `id=${eq(id)}&select=*`);
    if (!e) fail(`Demande ${id} introuvable.`);
    out({ evolution: e });
    break;
  }
  case 'evol:set': {
    const id = checkId(args[0], /^e\d{3,6}$/, 'Demande');
    const data = pick(await readJson(args[1]), EVOL_FIELDS);
    if (data.status && !['en_cours', 'a_preciser', 'a_valider', 'erreur'].includes(data.status)) fail('Statut invalide : ' + data.status + ' (en_cours, a_preciser, a_valider, erreur). La mise en ligne se fait dans le studio.');
    if (data.migration && !/^supabase\/migrations\/[\w.-]+\.sql$/.test(data.migration)) fail('migration = chemin du fichier, ex. supabase/migrations/0010_exemple.sql');
    if (data.branch && !/^claude\/[\w.-]+$/.test(data.branch)) fail('La branche doit commencer par claude/.');
    await rest('PATCH', 'evolutions', `id=${eq(id)}`, data, 'return=minimal');
    out({ evolution: id });
    break;
  }
  case 'evol:message': {
    const id = checkId(args[0], /^e\d{3,6}$/, 'Demande');
    const text = (await readFile(args[1], 'utf8')).trim();
    if (!text) fail('Message vide.');
    const [e] = await rest('GET', 'evolutions', `id=${eq(id)}&select=messages`);
    if (!e) fail(`Demande ${id} introuvable.`);
    const messages = [...(e.messages || []), { by: 'claude', name: 'Claude', text: text.slice(0, 8000), at: new Date().toISOString() }];
    await rest('PATCH', 'evolutions', `id=${eq(id)}`, { messages }, 'return=minimal');
    out({ evolution: id, messages: messages.length });
    break;
  }
  case 'run:done': {
    const [kind, target, status, ...msg] = args;
    if (!['strategie', 'batch', 'labo', 'evolution'].includes(kind) || !['termine', 'erreur'].includes(status)) fail('Usage : run:done <strategie|batch|labo|evolution> <cible> <termine|erreur> [message]');
    const runs = await rest('GET', 'runs', `kind=${eq(kind)}&targets=cs.{${encodeURIComponent(target)}}&status=in.(envoye,en_cours)&select=id&order=created_at.desc&limit=1`);
    if (runs[0]) await rest('PATCH', 'runs', `id=${eq(runs[0].id)}`, { status, error: msg.join(' ') || null, finished_at: new Date().toISOString() }, 'return=minimal');
    out({ run: runs[0]?.id ?? null });
    break;
  }
  default:
    fail('Commande inconnue. Voir l’en-tête de scripts/studio.mjs.');
}
