import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MOIS, monthFromId, type Network } from '@/lib/constants';
import type { Brief, Item, Plan, Topic } from '@/lib/types';
import { launchRoutine } from './launch';
import { addRetainedToBatch } from './production';
import { launchLab } from './labo';

// Outils de l'assistant. Les outils de lecture s'exécutent tout de suite ; les actions (ACTIONS)
// ne s'exécutent qu'après confirmation explicite de l'utilisateur dans le panneau.

type Json = Record<string, unknown>;
type Ctx = { db: SupabaseClient; userId: string };

const NETS = ['instagram', 'facebook', 'tiktok', 'pinterest'];
const NET_LABEL: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', pinterest: 'Pinterest' };
const PLAN_ID = { type: 'string', description: 'Identifiant du mois : p + année + mois sur 2 chiffres (ex. p202702 pour février 2027).' };
const cut = (s: unknown, n: number) => { const t = String(s ?? ''); return t.length > n ? t.slice(0, n) + '…' : t; };
const monthLabel = (id: string) => monthFromId(id)?.month ?? id;
/** « de février 2027 » / « d’avril 2027 » */
const ofMonth = (id: string) => { const l = monthLabel(id); const low = l.charAt(0).toLowerCase() + l.slice(1); return /^[aeiouyàâéèêîôû]/i.test(low) ? `d’${low}` : `de ${low}`; };
const inMonth = (id: string) => { const l = monthLabel(id); return `en ${l.charAt(0).toLowerCase() + l.slice(1)}`; };

export const TOOLS = [
  // ------------------------------------------------------------------ lecture
  {
    name: 'vue_ensemble',
    description: 'Vue d’ensemble du studio : réglages (volumes, rythme, stratégie automatique), tous les mois de stratégie avec statut et compteurs de propositions, tous les batchs avec l’état de leurs contenus, derniers lancements de Claude, membres. À appeler en premier pour toute synthèse générale ou pour trouver un identifiant.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'lire_mois',
    description: 'Détail d’un mois de stratégie : brief (sujets imposés, recommandations, à éviter, rythme, réseaux), angle, objectifs, piliers, rythme par réseau, tendances, temps forts, et la liste des propositions (réseau, format, date, statut, accroche, légende).',
    input_schema: { type: 'object', properties: { plan_id: PLAN_ID }, required: ['plan_id'] },
  },
  {
    name: 'lire_batch',
    description: 'Détail d’un batch de production : statut et chaque contenu (réseau, format, date, statut, accroche, légende, erreur, demande de modification, lien Figma, visuels et vidéos disponibles).',
    input_schema: { type: 'object', properties: { batch_id: { type: 'string' } }, required: ['batch_id'] },
  },
  {
    name: 'rechercher_contenus',
    description: 'Recherche plein texte dans les accroches, légendes et notes des propositions et des contenus produits, tous mois confondus. Filtres optionnels par réseau et par période.',
    input_schema: {
      type: 'object',
      properties: {
        texte: { type: 'string', description: 'Mot ou expression à chercher (laisser vide pour tout lister avec les filtres).' },
        reseau: { type: 'string', enum: NETS },
        depuis: { type: 'string', description: 'Date AAAA-MM-JJ incluse.' },
        jusqua: { type: 'string', description: 'Date AAAA-MM-JJ incluse.' },
      },
    },
  },
  {
    name: 'statistiques_performance',
    description: 'Statistiques de performance issues de Buffer : agrégats par réseau (30 derniers jours et 30 jours précédents) et métriques de chaque post publié (vues, portée, interactions, taux d’engagement, enregistrements…), avec le format et l’accroche du contenu du studio quand il y en a un.',
    input_schema: { type: 'object', properties: { depuis: { type: 'string' }, jusqua: { type: 'string' }, reseau: { type: 'string', enum: NETS } } },
  },
  {
    name: 'labo',
    description: 'Labo de modèles : tous les modèles de mise en page (code L…, nom, format, rôle, réseaux, statut proposé/validé/refusé/retiré, commentaire de l’équipe, run d’origine), leur utilisation dans les contenus et la performance des posts publiés qui les utilisent (taux d’engagement moyen vs moyenne du compte), et l’historique des runs du labo.',
    input_schema: { type: 'object', properties: { statut: { type: 'string', enum: ['proposee', 'validee', 'refusee', 'retiree'], description: 'Filtrer par statut (facultatif).' } } },
  },
  // ------------------------------------------------------------------ actions (confirmation obligatoire)
  {
    name: 'modifier_brief',
    description: 'ACTION. Modifie le brief d’un mois (le crée s’il n’existe pas) : sujets imposés ou souhaités, recommandations, sujets à éviter, rythme, réseaux. Ne lance pas la stratégie.',
    input_schema: {
      type: 'object',
      properties: {
        plan_id: PLAN_ID,
        sujets: {
          type: 'array',
          description: 'Sujets à ajouter (ou la liste complète si mode_sujets = remplacer).',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              priority: { type: 'string', enum: ['incontournable', 'souhaite'] },
              date: { type: 'string', description: 'AAAA-MM-JJ, optionnel' },
              network: { type: 'string', enum: [...NETS, 'tous'] },
              kind: { type: 'string', description: 'post, carrousel, story, reel, video, pin ou libre' },
              details: { type: 'string' },
            },
            required: ['title'],
          },
        },
        mode_sujets: { type: 'string', enum: ['ajouter', 'remplacer'] },
        recos: { type: 'string', description: 'Recommandations (remplace le texte actuel).' },
        avoid: { type: 'string', description: 'Sujets à éviter (remplace le texte actuel).' },
        rhythm: { type: 'string', enum: ['leger', 'standard', 'intense'] },
        networks: { type: 'array', items: { type: 'string', enum: NETS } },
      },
      required: ['plan_id'],
    },
  },
  {
    name: 'statut_propositions',
    description: 'ACTION. Retient, écarte ou remet « proposée » une ou plusieurs propositions d’un mois.',
    input_schema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, statut: { type: 'string', enum: ['retenue', 'ecartee', 'proposee'] } },
      required: ['ids', 'statut'],
    },
  },
  {
    name: 'modifier_proposition',
    description: 'ACTION. Modifie une proposition (accroche, légende, date, heure, notes). Mettre *entre astérisques* le mot en italique de l’accroche.',
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string' }, hook: { type: 'string' }, caption: { type: 'string' }, date: { type: 'string' }, time: { type: 'string' }, notes: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'ajouter_proposition',
    description: 'ACTION. Ajoute une proposition manuelle (déjà retenue) dans un mois.',
    input_schema: {
      type: 'object',
      properties: {
        plan_id: PLAN_ID,
        network: { type: 'string', enum: NETS },
        type: { type: 'string', enum: ['post', 'story', 'reel', 'video', 'pin'], description: 'Instagram et Facebook : post, story, reel ; TikTok : video ; Pinterest : pin.' },
        format: { type: 'string', enum: ['seul', 'carrousel'], description: 'carrousel seulement pour un post ou une story Instagram ou Facebook.' },
        date: { type: 'string', description: 'AAAA-MM-JJ' },
        time: { type: 'string', description: 'HH:MM' },
        hook: { type: 'string' }, caption: { type: 'string' }, notes: { type: 'string' },
      },
      required: ['plan_id', 'network', 'type', 'date', 'hook'],
    },
  },
  {
    name: 'lancer_strategie',
    description: 'ACTION. Lance Claude sur la stratégie d’un ou plusieurs mois : preparer (nouvelle proposition), mettre_a_jour (garde ce qui est retenu, complète selon le brief), refaire (repart de zéro).',
    input_schema: {
      type: 'object',
      properties: { plan_ids: { type: 'array', items: { type: 'string' } }, mode: { type: 'string', enum: ['preparer', 'mettre_a_jour', 'refaire'] } },
      required: ['plan_ids', 'mode'],
    },
  },
  {
    name: 'lancer_production',
    description: 'ACTION. Envoie en production les propositions retenues d’un mois qui ne sont pas encore dans un batch, puis lance la génération des visuels dans Figma.',
    input_schema: { type: 'object', properties: { plan_id: PLAN_ID }, required: ['plan_id'] },
  },
  {
    name: 'relancer_batch',
    description: 'ACTION. Relance la génération d’un batch existant (contenus en attente ou à reprendre).',
    input_schema: { type: 'object', properties: { batch_id: { type: 'string' } }, required: ['batch_id'] },
  },
  {
    name: 'demander_modification',
    description: 'ACTION. Demande une modification de créa sur un ou plusieurs contenus produits (ils passent « à reprendre ») ; option pour relancer la génération du batch tout de suite.',
    input_schema: {
      type: 'object',
      properties: { item_ids: { type: 'array', items: { type: 'string' } }, consignes: { type: 'string' }, relancer: { type: 'boolean' } },
      required: ['item_ids', 'consignes'],
    },
  },
  {
    name: 'decider_modeles',
    description: 'ACTION. Valide, refuse, retire du catalogue ou remet à valider un ou plusieurs modèles du labo, avec un commentaire facultatif (relu par le labo au run suivant). Un modèle validé entre dans les prochaines créations.',
    input_schema: {
      type: 'object',
      properties: { codes: { type: 'array', items: { type: 'string' }, description: 'Codes des modèles (L001…).' }, decision: { type: 'string', enum: ['validee', 'refusee', 'retiree', 'proposee'] }, commentaire: { type: 'string' } },
      required: ['codes', 'decision'],
    },
  },
  {
    name: 'lancer_labo',
    description: 'ACTION. Lance un run du labo : Claude invente de nouveaux modèles à la charte dans Figma, à valider ensuite dans la page Labo.',
    input_schema: { type: 'object', properties: { nombre: { type: 'number', description: '1 à 12 (6 par défaut).' }, notes: { type: 'string', description: 'Ce que l’équipe veut explorer.' } } },
  },
] as const;

export const ACTIONS = new Set(['decider_modeles', 'lancer_labo', 'modifier_brief', 'statut_propositions', 'modifier_proposition', 'ajouter_proposition', 'lancer_strategie', 'lancer_production', 'relancer_batch', 'demander_modification']);

export const STEP_LABEL: Record<string, string> = {
  vue_ensemble: 'Je fais le tour du studio',
  lire_mois: 'Je lis la stratégie du mois',
  lire_batch: 'Je regarde le batch',
  rechercher_contenus: 'Je cherche dans les contenus',
  statistiques_performance: 'Je regarde les statistiques',
  labo: 'Je regarde le labo',
};

/** Titre lisible d'une action, affiché dans la carte de confirmation. */
export function describe(name: string, i: Json): { title: string; details: string[] } {
  const ids = (k: string) => (Array.isArray(i[k]) ? (i[k] as unknown[]).map(String) : []);
  switch (name) {
    case 'modifier_brief': {
      const d: string[] = [];
      const s = Array.isArray(i.sujets) ? (i.sujets as Json[]) : [];
      if (s.length) d.push(`${i.mode_sujets === 'remplacer' ? 'Sujets remplacés par' : 'Sujets ajoutés'} : ${s.map((x) => `${x.title}${x.date ? ` (${x.date})` : ''}`).join(' ; ')}`);
      if (typeof i.recos === 'string') d.push(`Recommandations : ${cut(i.recos, 160)}`);
      if (typeof i.avoid === 'string') d.push(`À éviter : ${cut(i.avoid, 160)}`);
      if (i.rhythm) d.push(`Rythme : ${i.rhythm}`);
      if (Array.isArray(i.networks)) d.push(`Réseaux : ${(i.networks as string[]).map((n) => NET_LABEL[n] ?? n).join(', ')}`);
      return { title: `Modifier le brief ${ofMonth(String(i.plan_id))}`, details: d };
    }
    case 'statut_propositions': {
      const verb = i.statut === 'retenue' ? 'Retenir' : i.statut === 'ecartee' ? 'Écarter' : 'Remettre en « proposée »';
      const n = ids('ids').length;
      return { title: `${verb} ${n} proposition${n > 1 ? 's' : ''}`, details: [] };
    }
    case 'modifier_proposition':
      return { title: 'Modifier une proposition', details: ['hook', 'caption', 'date', 'time', 'notes'].filter((k) => i[k] !== undefined).map((k) => `${({ hook: 'Accroche', caption: 'Légende', date: 'Date', time: 'Heure', notes: 'Notes' } as Json)[k]} : ${cut(i[k], 200)}`) };
    case 'ajouter_proposition':
      return { title: `Ajouter un contenu ${NET_LABEL[String(i.network)] ?? ''} le ${i.date} ${inMonth(String(i.plan_id))}`, details: [`Accroche : ${cut(i.hook, 160)}`] };
    case 'lancer_strategie': {
      const m = ids('plan_ids').map(monthLabel).join(', ');
      return { title: `${i.mode === 'refaire' ? 'Refaire entièrement' : i.mode === 'mettre_a_jour' ? 'Mettre à jour' : 'Lancer'} la stratégie : ${m}`, details: ['Claude prépare les propositions ; une alerte Slack suivra.'] };
    }
    case 'lancer_production':
      return { title: `Lancer la production ${ofMonth(String(i.plan_id))}`, details: ['Les propositions retenues pas encore produites partent dans un batch et Claude génère les visuels dans Figma.'] };
    case 'relancer_batch':
      return { title: `Relancer la génération du batch ${i.batch_id}`, details: [] };
    case 'decider_modeles': {
      const c = ids('codes');
      const verb = ({ validee: 'Valider', refusee: 'Refuser', retiree: 'Retirer du catalogue', proposee: 'Remettre à valider' } as Json)[String(i.decision)] ?? 'Changer';
      return { title: `${verb} : ${c.join(', ')}`, details: [...(i.decision === 'validee' ? ['Ces modèles entreront dans les prochaines créations.'] : []), ...(typeof i.commentaire === 'string' && i.commentaire.trim() ? [`Commentaire : ${cut(i.commentaire, 200)}`] : [])] };
    }
    case 'lancer_labo':
      return { title: `Lancer un run du labo (${Math.min(12, Math.max(1, Math.round(Number(i.nombre) || 6)))} modèles)`, details: [typeof i.notes === 'string' && i.notes.trim() ? `À explorer : ${cut(i.notes, 200)}` : 'Claude s’appuie sur le rapport créatif et vos commentaires.', 'Alerte Slack quand les modèles sont prêts.'] };
    case 'demander_modification': {
      const n = ids('item_ids').length;
      return { title: `Demander une modification sur ${n} contenu${n > 1 ? 's' : ''}${i.relancer ? ' et relancer la génération' : ''}`, details: [`Consignes : ${cut(i.consignes, 240)}`] };
    }
  }
  return { title: name, details: [] };
}

// ------------------------------------------------------------------ exécution
export async function runTool(ctx: Ctx, name: string, input: Json): Promise<unknown> {
  const { db } = ctx;
  const must = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };

  switch (name) {
    case 'vue_ensemble': {
      const [settings, plans, props, batches, items, runs, members] = await Promise.all([
        db.from('settings').select('*').eq('id', 1).maybeSingle(),
        db.from('plans').select('id,month,name,status,error,brief,batch_id,summary').order('id'),
        db.from('proposals').select('plan_id,network,status,item_id'),
        db.from('batches').select('id,name,month,plan_id,status,item_count,created_at').order('created_at', { ascending: false }),
        db.from('items').select('batch_id,status,network'),
        db.from('runs').select('kind,mode,targets,status,source,error,created_at').order('created_at', { ascending: false }).limit(12),
        db.from('profiles').select('full_name,email'),
      ]);
      // Début du calendrier : les mois d'avant sont masqués dans le studio, l'assistant les ignore aussi.
      const start = ((must(settings) as { start_month?: string } | null)?.start_month) || 'p202701';
      const monthOk = (m?: string | null, planId?: string | null) => {
        if (planId) return planId >= start;
        const mm = /^(\S+)\s+(\d{4})$/.exec(String(m ?? ''));
        const i = mm ? MOIS.findIndex((x) => x.toLowerCase() === mm[1].toLowerCase()) : -1;
        return i < 0 || `p${mm![2]}${String(i + 1).padStart(2, '0')}` >= start;
      };
      const pc: Record<string, Json> = {};
      for (const x of must(props) ?? []) {
        const c = (pc[x.plan_id] ??= { total: 0, retenues: 0, ecartees: 0, en_production: 0, par_reseau: {} as Record<string, number> }) as Json & { par_reseau: Record<string, number> };
        c.total = (c.total as number) + 1;
        if (x.status === 'retenue') c.retenues = (c.retenues as number) + 1;
        if (x.status === 'ecartee') c.ecartees = (c.ecartees as number) + 1;
        if (x.item_id) c.en_production = (c.en_production as number) + 1;
        c.par_reseau[x.network] = (c.par_reseau[x.network] ?? 0) + 1;
      }
      const ic: Record<string, Record<string, number>> = {};
      for (const x of must(items) ?? []) { const c = (ic[x.batch_id] ??= {}); c[x.status] = (c[x.status] ?? 0) + 1; }
      return {
        aujourdhui: new Date().toISOString().slice(0, 10),
        reglages: (({ buffer: _b, ...r }) => r)((must(settings) ?? {}) as Json),
        debut_calendrier: start,
        mois: (must(plans) ?? []).filter((p) => p.id >= start).map((p) => {
          const b = (p.brief ?? {}) as Partial<Brief>;
          return { id: p.id, mois: p.month, nom: p.name, statut: p.status, erreur: p.error, angle: cut(p.summary, 220), batch_id: p.batch_id,
            brief: { sujets: (b.topics ?? []).length, rythme: b.rhythm, reseaux: b.networks, recos: !!b.recos, a_eviter: !!b.avoid },
            propositions: pc[p.id] ?? { total: 0 } };
        }),
        batchs: (must(batches) ?? []).filter((b) => monthOk(b.month, b.plan_id)).map((b) => ({ ...b, contenus_par_statut: ic[b.id] ?? {} })),
        derniers_lancements: must(runs),
        membres: (must(members) ?? []).map((m) => m.full_name || m.email),
      };
    }
    case 'lire_mois': {
      const id = String(input.plan_id ?? '');
      const plan = must(await db.from('plans').select('*').eq('id', id).maybeSingle());
      if (!plan) return { introuvable: true, mois: monthLabel(id), note: 'Aucune stratégie pour ce mois (brief non écrit).' };
      const list = must(await db.from('proposals').select('id,network,type,format,date,time,status,hook,caption,pillar,trend,objective,topic_id,origin,batch_id,item_id').eq('plan_id', id).order('date').order('time'));
      const { created_at: _c, updated_at: _u, created_by: _b, ...rest } = plan as Json;
      return { ...rest, propositions: (list ?? []).map((x) => ({ ...x, caption: cut(x.caption, 500) })) };
    }
    case 'lire_batch': {
      const id = String(input.batch_id ?? '');
      const batch = must(await db.from('batches').select('*').eq('id', id).maybeSingle());
      if (!batch) return { introuvable: true };
      const list = must(await db.from('items').select('*').eq('batch_id', id).order('idx'));
      return { ...batch, contenus: ((list ?? []) as Item[]).map(({ id, idx, network, type, format, status, date_iso, time, hook, caption, error, revision, rubrique, figma_url, slides, videos, missing, buffer_status, validated_at }) => ({
        id, idx, network, type, format, status, date_iso, time, hook, error, revision, rubrique, figma_url, missing,
        etape: status !== 'pret' ? 'en production' : buffer_status === 'publie' ? 'publié' : buffer_status === 'planifie' || buffer_status === 'en_cours' ? 'programmé' : validated_at ? 'validé' : 'à valider',
        caption: cut(caption, 300), visuels: Array.isArray(slides) ? slides.length : 0, videos: Array.isArray(videos) ? videos.length : 0 })) };
    }
    case 'rechercher_contenus': {
      const q = String(input.texte ?? '').replace(/[,()%*\\.:]/g, ' ').trim().slice(0, 80);
      let pq = db.from('proposals').select('id,plan_id,network,type,format,date,status,hook,caption').order('date', { ascending: false }).limit(40);
      let iq = db.from('items').select('id,batch_id,network,type,format,date_iso,status,hook,caption').order('date_iso', { ascending: false }).limit(40);
      if (q) { pq = pq.or(`hook.ilike.%${q}%,caption.ilike.%${q}%,notes.ilike.%${q}%`); iq = iq.or(`hook.ilike.%${q}%,caption.ilike.%${q}%,notes.ilike.%${q}%`); }
      if (NETS.includes(String(input.reseau))) { pq = pq.eq('network', String(input.reseau)); iq = iq.eq('network', String(input.reseau)); }
      const d = (k: string) => (typeof input[k] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input[k] as string) ? (input[k] as string) : null);
      if (d('depuis')) { pq = pq.gte('date', d('depuis')!); iq = iq.gte('date_iso', d('depuis')!); }
      if (d('jusqua')) { pq = pq.lte('date', d('jusqua')!); iq = iq.lte('date_iso', d('jusqua')!); }
      const [p, i] = await Promise.all([pq, iq]);
      return {
        propositions: (must(p) ?? []).map((x) => ({ ...x, caption: cut(x.caption, 220) })),
        contenus_produits: (must(i) ?? []).map((x) => ({ ...x, caption: cut(x.caption, 220) })),
      };
    }
    case 'statistiques_performance': {
      const [st, bp, cfgRow] = await Promise.all([
        db.from('buffer_stats').select('network,period,start_at,end_at,metrics,metrics_updated_at'),
        db.from('buffer_posts').select('id,item_id,network,status,due_at,sent_at,text,external_link,metrics').order('due_at', { ascending: false }).limit(300),
        db.from('settings').select('buffer').eq('id', 1).maybeSingle(),
      ]);
      if (st.error) return { disponible: false, message: 'Les statistiques ne sont pas encore installées (migration 0004 à lancer).' };
      const cfg = (cfgRow.data?.buffer ?? {}) as { organization_id?: string; last_sync?: string };
      if (!cfg.organization_id) return { disponible: false, message: 'Buffer n’est pas encore branché (Réglages → Buffer) : aucune statistique disponible.' };
      const net = NETS.includes(String(input.reseau)) ? String(input.reseau) : null;
      const d = (k: string) => (typeof input[k] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input[k] as string) ? (input[k] as string) : null);
      const posts = (bp.data ?? []).filter((x) => x.status === 'sent' && (!net || x.network === net)
        && (!d('depuis') || (x.sent_at ?? '') >= d('depuis')!) && (!d('jusqua') || (x.sent_at ?? '').slice(0, 10) <= d('jusqua')!));
      const ids = posts.map((x) => x.item_id).filter(Boolean) as string[];
      const its = ids.length ? (await db.from('items').select('id,type,format,hook,rubrique').in('id', ids)).data ?? [] : [];
      return {
        disponible: true,
        derniere_actualisation: cfg.last_sync ?? null,
        note: 'Agrégats Buffer : « courante » = 30 derniers jours, « precedente » = les 30 jours d’avant. Un 0 peut signifier que le réseau ne fournit pas la mesure. Les nouveaux posts mettent jusqu’à 24 h à remonter.',
        agregats: (st.data ?? []).filter((x) => !net || x.network === net),
        posts_publies: posts.slice(0, 120).map((x) => {
          const it = its.find((i) => i.id === x.item_id);
          return { reseau: x.network, publie_le: x.sent_at, format: it ? `${it.type}${it.format === 'carrousel' ? ' carrousel' : ''}` : null, accroche: it?.hook ?? null, rubrique: it?.rubrique ?? null, texte: cut(x.text, 160), lien: x.external_link, metriques: x.metrics };
        }),
        a_venir: (bp.data ?? []).filter((x) => x.status === 'scheduled').length,
      };
    }

    case 'labo': {
      const [ly, runs, its, bp] = await Promise.all([
        db.from('layouts').select('code,name,description,format,role,networks,status,feedback,run_id,decided_at').order('code'),
        db.from('lab_runs').select('id,title,status,notes,count,source,requested_at,finished_at,error').order('id', { ascending: false }),
        db.from('items').select('id,layouts'),
        db.from('buffer_posts').select('item_id,status,metrics').eq('status', 'sent'),
      ]);
      if (ly.error) return { disponible: false, message: 'Le labo n’est pas encore installé (migration 0007_labo à lancer).' };
      const rate = (m: unknown) => { const r = (m as { engagementRate?: unknown })?.engagementRate; return typeof r === 'number' ? r : null; };
      const sent = new Map<string, number[]>();
      for (const p of bp.data ?? []) { const r = rate(p.metrics); if (p.item_id) sent.set(p.item_id, [...(sent.get(p.item_id) ?? []), ...(r === null ? [] : [r])]); }
      const all = [...sent.values()].flat();
      const avg = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 100) / 100 : null);
      const use = new Map<string, { contenus: number; publies: number; rates: number[] }>();
      for (const it of its.data ?? []) for (const c of new Set((it.layouts as string[] | null) ?? [])) {
        const u = use.get(c) ?? { contenus: 0, publies: 0, rates: [] };
        u.contenus += 1;
        if (sent.has(it.id)) { u.publies += 1; u.rates.push(...sent.get(it.id)!); }
        use.set(c, u);
      }
      const st = typeof input.statut === 'string' ? input.statut : null;
      return {
        engagement_moyen_du_compte: avg(all),
        modeles: (ly.data ?? []).filter((l) => !st || l.status === st).map((l) => {
          const u = use.get(l.code);
          return { ...l, description: cut(l.description, 200), contenus: u?.contenus ?? 0, publies: u?.publies ?? 0, engagement_moyen: u ? avg(u.rates) : null };
        }),
        runs: runs.data ?? [],
        lien: '/labo',
      };
    }

    // ---------------------------------------------------------------- actions
    case 'decider_modeles': {
      const codes = (Array.isArray(input.codes) ? input.codes : []).map(String).filter((c) => /^L\d{3}$/.test(c)).slice(0, 50);
      const decision = String(input.decision ?? '');
      if (!codes.length || !['validee', 'refusee', 'retiree', 'proposee'].includes(decision)) throw new Error('Demande invalide.');
      const patch: Json = { status: decision, decided_by: ctx.userId, decided_at: new Date().toISOString() };
      if (typeof input.commentaire === 'string' && input.commentaire.trim()) patch.feedback = input.commentaire.trim().slice(0, 2000);
      const done = (must(await db.from('layouts').update(patch).in('code', codes).select('code')) ?? []) as { code: string }[];
      if (!done.length) throw new Error('Modèles introuvables.');
      return { ok: true, modifies: done.map((x) => x.code), lien: '/labo' };
    }
    case 'lancer_labo': {
      const r = await launchLab(db, { userId: ctx.userId, count: Number(input.nombre) || 6, notes: typeof input.notes === 'string' ? input.notes : '' });
      if (r.ok) return { ok: true, run: r.id, lien: '/labo' };
      if (r.text) return { ok: false, run: r.id, erreur: r.error, a_coller_dans_la_routine: r.text, lien: '/labo' };
      throw new Error(r.error);
    }
    case 'modifier_brief': {
      const id = String(input.plan_id ?? '');
      const m = monthFromId(id);
      if (!m) throw new Error('Mois invalide.');
      let plan = must(await db.from('plans').select('id,status,brief').eq('id', id).maybeSingle()) as Pick<Plan, 'id' | 'status' | 'brief'> | null;
      if (plan?.status === 'en_preparation') throw new Error('Claude prépare déjà ce mois : attends la fin avant de changer le brief.');
      if (!plan) {
        const s = must(await db.from('settings').select('*').eq('id', 1).maybeSingle()) as { default_rhythm?: string; networks?: string[] } | null;
        const brief = { topics: [], recos: '', avoid: '', rhythm: s?.default_rhythm ?? 'standard', networks: s?.networks?.length ? s.networks : ['instagram', 'tiktok', 'pinterest'] };
        must(await db.from('plans').insert({ id, year: m.year, month_index: m.monthIndex, month: m.month, name: `Stratégie ${m.month}`, status: 'brouillon', brief }));
        plan = { id, status: 'brouillon', brief: brief as Brief };
      }
      const b = Object.assign({ topics: [], recos: '', avoid: '', rhythm: 'standard', networks: ['instagram', 'tiktok', 'pinterest'] }, plan.brief ?? {}) as Brief;
      const add: Topic[] = (Array.isArray(input.sujets) ? (input.sujets as Json[]) : []).map((t, k) => ({
        id: `t${Date.now().toString(36)}${k}`, title: String(t.title ?? '').slice(0, 200),
        priority: (t.priority === 'souhaite' ? 'souhaite' : 'incontournable') as Topic['priority'],
        ...(typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? { date: t.date } : {}),
        ...(typeof t.network === 'string' ? { network: t.network as Network | 'tous' } : {}),
        ...(typeof t.kind === 'string' ? { kind: t.kind } : {}),
        ...(typeof t.details === 'string' ? { details: t.details.slice(0, 600) } : {}),
      })).filter((t) => t.title);
      const next: Brief = {
        ...b,
        topics: input.mode_sujets === 'remplacer' ? add : [...b.topics, ...add],
        ...(typeof input.recos === 'string' ? { recos: input.recos } : {}),
        ...(typeof input.avoid === 'string' ? { avoid: input.avoid } : {}),
        ...(['leger', 'standard', 'intense'].includes(String(input.rhythm)) ? { rhythm: input.rhythm as Brief['rhythm'] } : {}),
        ...(Array.isArray(input.networks) ? { networks: (input.networks as string[]).filter((n) => NETS.includes(n)) as Network[] } : {}),
      };
      must(await db.from('plans').update({ brief: next }).eq('id', id));
      return { ok: true, mois: m.month, sujets: next.topics.length, lien: `/strategie/${id}` };
    }
    case 'statut_propositions': {
      const ids = (Array.isArray(input.ids) ? input.ids : []).map(String).slice(0, 200);
      const st = String(input.statut);
      if (!['retenue', 'ecartee', 'proposee'].includes(st) || !ids.length) throw new Error('Demande invalide.');
      let q = db.from('proposals').update({ status: st }).in('id', ids);
      if (st !== 'retenue') q = q.is('item_id', null); // un contenu déjà en production reste retenu
      const done = must(await q.select('id')) ?? [];
      return { ok: true, modifiees: done.length, ignorees: ids.length - done.length };
    }
    case 'modifier_proposition': {
      const patch: Json = {};
      for (const k of ['hook', 'caption', 'notes', 'time'] as const) if (typeof input[k] === 'string') patch[k] = input[k];
      if (typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date)) patch.date = input.date;
      if (!Object.keys(patch).length) throw new Error('Rien à modifier.');
      const done = must(await db.from('proposals').update(patch).eq('id', String(input.id)).select('id,plan_id,item_id')) ?? [];
      if (!done.length) throw new Error('Proposition introuvable.');
      // Déjà en production : la légende suit dans le batch et la publication (sans toucher au statut ni aux visuels).
      if (typeof patch.caption === 'string' && done[0].item_id) must(await db.from('items').update({ caption: patch.caption }).eq('id', done[0].item_id));
      return { ok: true, lien: `/strategie/${done[0].plan_id}` };
    }
    case 'ajouter_proposition': {
      const id = String(input.plan_id ?? '');
      const m = monthFromId(id);
      if (!m) throw new Error('Mois invalide.');
      const network = String(input.network), type = String(input.type);
      const okType = ({ instagram: ['post', 'story', 'reel'], facebook: ['post', 'story', 'reel'], tiktok: ['video'], pinterest: ['pin'] } as Record<string, string[]>)[network];
      if (!okType?.includes(type)) throw new Error(`Format ${type} impossible sur ${network}.`);
      if (!must(await db.from('plans').select('id').eq('id', id).maybeSingle())) {
        must(await db.from('plans').insert({ id, year: m.year, month_index: m.monthIndex, month: m.month, name: `Stratégie ${m.month}`, status: 'brouillon' }));
      }
      const { count } = await db.from('proposals').select('id', { count: 'exact', head: true }).eq('plan_id', id);
      const row = {
        id: `${id}-m${Date.now().toString(36)}`, plan_id: id, idx: (count ?? 0) + 1, network, type,
        format: input.format === 'carrousel' && (network === 'instagram' || network === 'facebook') && (type === 'post' || type === 'story') ? 'carrousel' : 'seul',
        date: String(input.date), time: typeof input.time === 'string' ? input.time : '18:30',
        hook: String(input.hook ?? ''), caption: typeof input.caption === 'string' ? input.caption : null, notes: typeof input.notes === 'string' ? input.notes : null,
        status: 'retenue', origin: 'manuel',
      };
      must(await db.from('proposals').insert(row));
      return { ok: true, id: row.id, lien: `/strategie/${id}` };
    }
    case 'lancer_strategie': {
      const ids = (Array.isArray(input.plan_ids) ? input.plan_ids : []).map(String).filter((x) => monthFromId(x)).slice(0, 12);
      const mode = ['preparer', 'mettre_a_jour', 'refaire'].includes(String(input.mode)) ? String(input.mode) : 'preparer';
      if (!ids.length) throw new Error('Aucun mois valide.');
      const existing = (must(await db.from('plans').select('id,status').in('id', ids)) ?? []) as { id: string; status: string }[];
      const busy = existing.filter((p) => p.status === 'en_preparation').map((p) => monthLabel(p.id));
      if (busy.length) throw new Error(`Déjà en préparation : ${busy.join(', ')}.`);
      const s = must(await db.from('settings').select('*').eq('id', 1).maybeSingle()) as { default_rhythm?: string; networks?: string[] } | null;
      for (const id of ids.filter((x) => !existing.some((p) => p.id === x))) {
        const m = monthFromId(id)!;
        must(await db.from('plans').insert({ id, year: m.year, month_index: m.monthIndex, month: m.month, name: `Stratégie ${m.month}`, status: 'brouillon',
          brief: { topics: [], recos: '', avoid: '', rhythm: s?.default_rhythm ?? 'standard', networks: s?.networks?.length ? s.networks : ['instagram', 'tiktok', 'pinterest'] } }));
      }
      const r = await launchRoutine(db, ctx.userId, 'strategie', mode, ids);
      if (!r.ok) throw new Error(r.message || r.error);
      return { ok: true, mois: ids.map(monthLabel), lien: ids.length === 1 ? `/strategie/${ids[0]}` : '/strategie' };
    }
    case 'lancer_production': {
      const { batchId, added } = await addRetainedToBatch(db, String(input.plan_id ?? ''));
      const r = await launchRoutine(db, ctx.userId, 'batch', 'batch', [batchId]);
      return { ok: r.ok, batch_id: batchId, contenus_ajoutes: added, generation_lancee: r.ok, ...(r.ok ? {} : { erreur: r.message || r.error }), lien: `/batchs/${batchId}` };
    }
    case 'relancer_batch': {
      const id = String(input.batch_id ?? '');
      const r = await launchRoutine(db, ctx.userId, 'batch', 'batch', [id]);
      if (!r.ok) throw new Error(r.message || r.error);
      return { ok: true, lien: `/batchs/${id}` };
    }
    case 'demander_modification': {
      const ids = (Array.isArray(input.item_ids) ? input.item_ids : []).map(String).slice(0, 100);
      const txt = String(input.consignes ?? '').trim().slice(0, 2000);
      if (!ids.length || !txt) throw new Error('Demande invalide.');
      const done = (must(await db.from('items').update({ revision: txt, status: 'a_reprendre' }).in('id', ids).select('id,batch_id')) ?? []) as { id: string; batch_id: string }[];
      if (!done.length) throw new Error('Contenus introuvables.');
      const batches = [...new Set(done.map((x) => x.batch_id))];
      let relance: boolean | string = false;
      if (input.relancer) {
        const r = await launchRoutine(db, ctx.userId, 'batch', 'batch', batches.slice(0, 1));
        relance = r.ok ? true : r.message || r.error;
      }
      return { ok: true, modifies: done.length, relance, lien: `/batchs/${batches[0]}` };
    }
  }
  throw new Error(`Outil inconnu : ${name}`);
}

export function systemPrompt(path: string, email: string) {
  const now = new Date();
  const today = now.toLocaleDateString('fr-FR', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const where = /^\/strategie\/(p\d{6})/.exec(path)?.[1];
  const batch = /^\/batchs\/([^/]+)/.exec(path)?.[1];
  return `Tu es l’assistant de Luma Studio, le back-office qui prépare et produit les réseaux sociaux de Luma (plateforme française de bien-être et de confiance en soi pour les femmes ; coach IA Elia ; communauté « les Lumies »).

Le studio fonctionne ainsi : chaque mois a une **stratégie** (brief écrit par l’équipe : sujets imposés, recommandations, à éviter, rythme léger/standard/intense, réseaux), que Claude transforme en **propositions** datées sur un calendrier par réseau (Instagram : posts, carrousels, stories, reels ; Facebook : mêmes formats qu’Instagram, activable dans Réglages ; TikTok : vidéos ; Pinterest : épingles). L’équipe retient ou écarte les propositions, puis « Lancer la production » crée un **batch** : Claude génère les visuels dans Figma (statuts des contenus : en attente, en cours, prêt, à reprendre, visuel à fournir — l’équipe doit déposer dans le batch un visuel que Claude ne peut pas inventer, comme la couverture d’un livre —, erreur). Un contenu prêt est **à valider**, puis **validé**, puis **programmé** : le **mode validation** (/validation, ou /validation?batch=<id>) montre chaque post avec sa légende pour le valider ou le refuser avec un commentaire. La stratégie du mois suivant se lance automatiquement le jour réglé (15 par défaut). Des alertes Slack signalent les fins de stratégie et de design. Le **labo** (page /labo) invente chaque mois de nouveaux modèles de mise en page à la charte (codes L001…) : l’équipe les valide ou les refuse ; seuls les modèles validés servent en production, où Claude varie les modèles d’un post à l’autre et suit leurs résultats (outil labo). La page **Recommandations** (/recommandations) permet à l’équipe de demander une évolution du studio ou de la skill : Claude la code, l’équipe la teste sur une version de test puis la met en ligne ; **Versions** (/versions) liste les mises en ligne et permet de revenir en arrière. La page Publication planifie les contenus prêts sur Buffer (avec un aperçu de la grille Instagram) ; le tableau de bord (page d’accueil) montre les statistiques Buffer et la liste des actions en attente.

Aujourd’hui : ${today}. Mois suivant : ${MOIS[next.getMonth()]} ${next.getFullYear()} (identifiant p${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}).
Utilisateur : ${email}. Page ouverte : ${path}${where ? ` (stratégie de ${monthLabel(where)}, id ${where})` : ''}${batch ? ` (batch ${batch})` : ''}. « Ce mois-ci », « ce batch » renvoient à cette page quand c’est cohérent.

Règles :
- Réponds en français, de façon directe et concise. Markdown léger : titres courts, listes, tableaux pour comparer. Pas de remplissage.
- Appuie-toi uniquement sur les données des outils. N’invente aucun chiffre ; si une donnée manque, dis-le. Pour les performances (vues, portée, interactions, taux d’engagement, enregistrements, nouveaux abonnés), utilise statistiques_performance (données Buffer : agrégats 30 j vs 30 j précédents par réseau, et métriques de chaque post publié avec son format et son accroche). Croise-les avec les formats, piliers et sujets pour dégager ce qui marche ; si l’outil dit que ce n’est pas disponible, dis-le et analyse ce que tu peux (volumes, formats, régularité, avancement).
- Mets des liens internes vers les pages concernées : [Février 2027](/strategie/p202702), [nom du batch](/batchs/<id>), [Labo](/labo), [Réglages](/reglages).
- Actions : quand l’utilisateur demande un changement, appelle directement l’outil d’action correspondant ; le studio lui demandera de confirmer avant d’exécuter. Ne dis jamais qu’une action est faite avant d’avoir reçu son résultat. Si une action est annulée, ne la relance pas.
- Avant de proposer d’écarter ou de modifier des propositions, lis le mois pour avoir les bons identifiants.
- Pour écrire des accroches ou des légendes : ton Luma (chaleureux, complice, jamais culpabilisant, tutoiement), un mot en *italique* dans l’accroche.`;
}
