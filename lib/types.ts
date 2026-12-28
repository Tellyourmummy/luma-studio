import type { Format, ItemType, Network, Rhythm, Volumes } from './constants';

export type Topic = {
  id: string;
  title: string;
  priority: 'incontournable' | 'souhaite';
  date?: string;
  network?: Network | 'tous';
  kind?: string; // genre souhaité ou 'libre'
  details?: string;
};
export type Brief = { topics: Topic[]; recos: string; avoid: string; rhythm: Rhythm; networks: Network[] };
export type RhythmLine = { label: string; perWeek: number; slots?: string; why?: string };

export type Plan = {
  id: string;
  year: number;
  month_index: number;
  month: string;
  name: string | null;
  status: 'brouillon' | 'en_preparation' | 'proposition' | 'converti' | 'erreur';
  summary: string | null;
  objectives: string[];
  pillars: { name: string; share: number; desc?: string }[];
  rhythm: Partial<Record<Network, RhythmLine[]>> | RhythmLine[];
  kpis: string[];
  trends: { title: string; insight: string; use: string; source?: { label: string; url: string } }[];
  moments: { date: string; label: string }[];
  brief: Brief;
  error: string | null;
  batch_id: string | null;
  requested_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Proposal = {
  id: string;
  plan_id: string;
  network: Network;
  idx: number | null;
  date: string | null;
  time: string | null;
  type: ItemType;
  format: Format;
  pillar: string | null;
  trend: string | null;
  hook: string | null;
  objective: string | null;
  caption: string | null;
  /** Pinterest : titre de l'épingle (vide = accroche) — migration 0011 */
  pin_title?: string | null;
  notes: string | null;
  topic_id: string | null;
  origin: 'claude' | 'manuel';
  status: 'proposee' | 'retenue' | 'ecartee';
  item_id: string | null;
  batch_id: string | null;
};

export type Batch = {
  id: string;
  name: string;
  month: string | null;
  source: string | null;
  plan_id: string | null;
  status: 'en_attente' | 'demande' | 'en_cours' | 'termine' | 'partiel' | 'erreur';
  item_count: number;
  created_at: string;
};

export type Slide = { bg: string; fg?: string | null; w?: number; h?: number; blocks?: { x: number; y: number; w: number; h: number }[] };
export type Video = { path: string; preset?: string; duration?: number; created_at?: string };

export type Item = {
  id: string;
  batch_id: string;
  idx: number;
  network: Network;
  type: ItemType;
  format: Format;
  caption: string | null;
  /** Pinterest : titre de l'épingle (vide = accroche) — migration 0011 */
  pin_title?: string | null;
  hook: string | null;
  month: string | null;
  date_iso: string | null;
  time: string | null;
  notes: string | null;
  proposal_id: string | null;
  animated: boolean | null;
  status: 'en_attente' | 'a_reprendre' | 'en_cours' | 'pret' | 'visuel_manquant' | 'erreur';
  missing?: Missing[];
  error: string | null;
  revision: string | null;
  rubrique: string | null;
  decisions: string[];
  figma_url: string | null;
  figma_page_url: string | null;
  slides: Slide[];
  videos: Video[];
  preset: string | null;
  buffer_status?: 'en_cours' | 'planifie' | 'publie' | 'erreur' | null;
  buffer_post_ids?: string[];
  buffer_error?: string | null;
  buffer_due_at?: string | null;
  buffer_scheduled_at?: string | null;
  layouts?: string[];
  fingerprint?: Fingerprint[];
  pin_board?: PinBoard | null;
  /** Validation par l'équipe — migration 0013 (voir lib/review.ts) */
  validated_at?: string | null;
  validated_by?: string | null;
  review_note?: string | null;
  updated_at?: string;
};

export type BufferCfg = {
  organization_id?: string;
  channels?: Partial<Record<Network, string>>;
  pinterest_board?: string;
  /** auto (défaut) : Claude choisit le tableau de chaque épingle ; fixe : toujours pinterest_board */
  pinterest_board_mode?: 'auto' | 'fixe';
  pinterest_link?: string;
  last_sync?: string;
  last_sync_error?: string | null;
};
export type BufferPostRow = {
  id: string; item_id: string | null; channel_id: string | null; network: Network | null; status: string | null;
  due_at: string | null; sent_at: string | null; text: string | null; external_link: string | null;
  metrics: Record<string, number>; metrics_updated_at: string | null;
};
export type BufferStat = { id: string; network: Network; period: 'courante' | 'precedente'; start_at: string; end_at: string; metrics: Record<string, number>; metrics_updated_at: string | null; synced_at: string };

export type Settings = {
  id: 1;
  volumes: Volumes;
  default_rhythm: Rhythm;
  auto_strategy: boolean;
  auto_strategy_day: number;
  figma_file_key: string | null;
  networks?: Network[];
  start_month?: string;
  buffer?: BufferCfg;
  lab_auto?: boolean;
  lab_day?: number;
  lab_count?: number;
  evol_approvers?: string[];
  updated_at: string;
};

export type Run = {
  id: string;
  kind: 'strategie' | 'batch' | 'evolution' | 'labo';
  mode: string | null;
  targets: string[];
  status: string;
  session_url: string | null;
  error: string | null;
  source: string;
  created_at: string;
};

/* ------------------------------------------------------------ labo de modèles */
/** Empreinte d'une slide (moteur Figma) : sert à repérer les répétitions et à mesurer ce qui marche. */
export type Fingerprint = {
  modele?: string; fond?: string; titre?: 'haut' | 'milieu' | 'bas' | null; alignement?: string | null; taille?: string | null;
  photo?: boolean; panneau?: boolean; forme?: boolean; chiffre?: boolean; bulle?: boolean; carte?: boolean;
};
export type LayoutFormat = 'post' | 'story' | 'tiktok' | 'pin';
export type Layout = {
  id: string; // = code (colonne générée, pour le temps réel)
  code: string;
  name: string;
  description: string | null;
  format: LayoutFormat;
  role: 'couverture' | 'interieur' | 'fin' | 'seul';
  networks: Network[];
  fields: Record<string, string>;
  spec: { fond?: string; overlayLight?: boolean; els: unknown[] };
  sample: Record<string, unknown>;
  stress: Record<string, unknown>;
  status: 'proposee' | 'validee' | 'refusee' | 'retiree';
  run_id: string | null;
  preview_url: string | null;
  figma_url: string | null;
  feedback: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
};
export type LabRun = {
  id: string;
  title: string | null;
  status: 'demande' | 'en_cours' | 'a_valider' | 'termine' | 'erreur';
  notes: string | null;
  count: number;
  figma_page_url: string | null;
  error: string | null;
  source: 'app' | 'cron';
  requested_by: string | null;
  requested_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
};

/** Visuel que seule l'équipe peut fournir (couverture de livre, produit, logo partenaire…). */
export type Missing = {
  id: string;
  kind: 'livre' | 'produit' | 'logo' | 'capture' | 'photo' | 'autre';
  label: string;
  slide?: number;
  target?: string;
  infos?: Record<string, string>;
  consignes?: string;
  file?: string | null;
  uploaded_at?: string | null;
  uploaded_by?: string | null;
  integrated_at?: string | null;
};

/* ------------------------------------------------------------ recommandations (évolutions du studio) */
export type EvolMessage = { by: 'equipe' | 'claude'; name: string; text: string; at: string };
export type Evolution = {
  id: string;
  kind: 'fonctionnalite' | 'skill' | 'correction' | 'retour' | 'autre';
  title: string | null;
  request: string;
  status: 'nouvelle' | 'en_cours' | 'a_preciser' | 'a_valider' | 'en_ligne' | 'refusee' | 'erreur';
  messages: EvolMessage[];
  summary: string | null;
  test_steps: string | null;
  migration: string | null;
  branch: string | null;
  pr_number: number | null;
  pr_url: string | null;
  head_sha: string | null;
  preview_url: string | null;
  target_version: number | null;
  version: number | null;
  error: string | null;
  requested_by: string | null;
  decided_by: string | null;
  requested_at: string;
  started_at: string | null;
  ready_at: string | null;
  merged_at: string | null;
  created_at: string;
  updated_at: string;
};
export type Version = { n: number; pr: number; title: string; merged_at: string; sha: string | null; branch: string; author: string | null; url: string };

/** Tableau Pinterest d'une épingle. */
export type PinBoard = { id: string; name: string; by: 'claude' | 'equipe'; reason?: string | null };

/* ------------------------------------------------------------ Notion */
export type NotionReport = {
  created: number; imported: number; linked: number; to_notion: number; to_studio: number; remaining: number;
  /** Lignes à regarder par l'équipe (sans date, modifiées des deux côtés, déjà planifiées…). */
  issues: { title: string; text: string; url: string | null }[];
};
export type NotionConfig = { id: 1; database_url: string | null; auto: boolean; last_sync: string | null; last_error: string | null; report: NotionReport | null };
export type NotionLink = { id: string; proposal_id: string | null; notion_state: string | null; page_url: string | null };
