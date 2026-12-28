// Référentiels partagés par toute l'application.

export const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
export const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export type Network = 'instagram' | 'facebook' | 'tiktok' | 'pinterest';
export type ItemType = 'post' | 'story' | 'reel' | 'video' | 'pin';
export type Format = 'seul' | 'carrousel';
export type Rhythm = 'leger' | 'standard' | 'intense';

export const NETWORKS: { id: Network; label: string; color: string; hint: string }[] = [
  { id: 'instagram', label: 'Instagram', color: '#C8577A', hint: 'Posts 4:5, carrousels, stories et reels 9:16' },
  { id: 'facebook', label: 'Facebook', color: '#3A63B0', hint: 'Posts 4:5, multi-photos, stories et reels 9:16' },
  { id: 'tiktok', label: 'TikTok', color: '#1F1F1F', hint: 'Vidéos verticales 9:16 uniquement' },
  { id: 'pinterest', label: 'Pinterest', color: '#C8232C', hint: 'Épingles image 2:3 uniquement' },
];
export const NET = Object.fromEntries(NETWORKS.map((n) => [n.id, n])) as Record<Network, (typeof NETWORKS)[number]>;

/** Clé de « genre » de contenu, utilisée pour les couleurs, les compteurs et les volumes. */
export type Kind = 'post' | 'carrousel' | 'story' | 'reel' | 'video' | 'pin';
export const KIND: Record<Kind, { label: string; color: string; network: Network; size: [number, number] }> = {
  post: { label: 'Post', color: '#FBB355', network: 'instagram', size: [1080, 1350] },
  carrousel: { label: 'Carrousel', color: '#A67029', network: 'instagram', size: [1080, 1350] },
  story: { label: 'Story', color: '#E9845B', network: 'instagram', size: [1080, 1920] },
  reel: { label: 'Reel', color: '#6B3A1F', network: 'instagram', size: [1080, 1920] },
  video: { label: 'Vidéo TikTok', color: '#2F2F2F', network: 'tiktok', size: [1080, 1920] },
  pin: { label: 'Épingle', color: '#C8232C', network: 'pinterest', size: [1000, 1500] },
};
export const IG_KINDS: Kind[] = ['post', 'carrousel', 'story', 'reel'];
/** Genres possibles par réseau (Facebook reprend les formats d'Instagram). */
export const NET_KINDS: Record<Network, Kind[]> = { instagram: IG_KINDS, facebook: IG_KINDS, tiktok: ['video'], pinterest: ['pin'] };
/** Réseaux dont le volume se règle par genre (post, carrousel, story, reel). */
export const KINDED: Network[] = ['instagram', 'facebook'];
/** Réseaux actifs par défaut (Facebook s'active dans Réglages quand le compte Buffer le permet). */
export const DEFAULT_NETWORKS: Network[] = ['instagram', 'tiktok', 'pinterest'];

export function kindOf(type: string, format?: string | null): Kind {
  if (type === 'post') return format === 'carrousel' ? 'carrousel' : 'post';
  if (type === 'story' || type === 'reel' || type === 'video' || type === 'pin') return type;
  return 'post';
}
/** Type + format + réseau à partir d'un genre. */
export function fromKind(k: Kind): { type: ItemType; format: Format; network: Network } {
  if (k === 'carrousel') return { type: 'post', format: 'carrousel', network: 'instagram' };
  if (k === 'story') return { type: 'story', format: 'carrousel', network: 'instagram' };
  return { type: k as ItemType, format: 'seul', network: KIND[k].network };
}
export const isVertical = (type: string) => type === 'story' || type === 'reel' || type === 'video';
export const isVideoType = (type: string) => type === 'reel' || type === 'video';

export const RHYTHMS: { id: Rhythm; label: string }[] = [
  { id: 'leger', label: 'Léger' },
  { id: 'standard', label: 'Standard' },
  { id: 'intense', label: 'Intense' },
];

export type KindVolumes = { post: number; carrousel: number; story: number; reel: number };
export type Volumes = {
  instagram: Record<Rhythm, KindVolumes>;
  facebook: Record<Rhythm, KindVolumes>;
  tiktok: Record<Rhythm, number>;
  pinterest: Record<Rhythm, number>;
};
export const DEFAULT_VOLUMES: Volumes = {
  instagram: {
    leger: { post: 3, carrousel: 6, story: 6, reel: 5 },
    standard: { post: 5, carrousel: 9, story: 8, reel: 8 },
    intense: { post: 6, carrousel: 12, story: 12, reel: 10 },
  },
  facebook: {
    leger: { post: 3, carrousel: 2, story: 0, reel: 3 },
    standard: { post: 4, carrousel: 3, story: 2, reel: 4 },
    intense: { post: 6, carrousel: 4, story: 4, reel: 6 },
  },
  tiktok: { leger: 8, standard: 12, intense: 20 },
  pinterest: { leger: 8, standard: 12, intense: 20 },
};

export const ST: Record<string, string> = {
  en_attente: 'En attente', a_reprendre: 'À reprendre', en_cours: 'En cours', pret: 'Prêt', erreur: 'Erreur',
  demande: 'Demandé', termine: 'Terminé', partiel: 'Partiel',
  proposee: 'Proposée', retenue: 'Retenue', ecartee: 'Écartée',
  brouillon: 'Brief prêt', en_preparation: 'En préparation', proposition: 'Proposition', converti: 'En production',
  vide: 'À planifier', envoye: 'Envoyé', non_configure: 'Non configuré',
  visuel_manquant: 'Visuel à fournir',
  a_valider: 'À valider', valide: 'Validé', programme: 'Programmé', publie: 'Publié', nouvelle: 'Envoyée', a_preciser: 'Question de Claude', en_ligne: 'En ligne', validee: 'Validé', refusee: 'Refusé', retiree: 'Retiré',
};

export const PRIO: Record<string, string> = { incontournable: 'Incontournable', souhaite: 'Souhaité' };

export const planId = (y: number, m: number) => `p${y}${String(m + 1).padStart(2, '0')}`;
/** « Février 2027 » → « p202702 » (null si le libellé n'est pas un mois). */
export function monthIdFromLabel(label?: string | null) {
  const m = /^(\S+)\s+(\d{4})$/.exec(String(label ?? '').trim());
  if (!m) return null;
  const i = MOIS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase());
  return i < 0 ? null : planId(+m[2], i);
}
/** Premier mois affiché par le studio (réglage « Début du calendrier », janvier 2027 par défaut). */
export const DEFAULT_START = 'p202701';
export const startOf = (s?: { start_month?: string | null } | null) => (s?.start_month && /^p\d{6}$/.test(s.start_month) ? s.start_month : DEFAULT_START);
/** Mois courant, ou le début du calendrier s'il est plus tard. */
export function firstMonthId(s?: { start_month?: string | null } | null, now = new Date()) {
  const cur = planId(now.getFullYear(), now.getMonth());
  const st = startOf(s);
  return cur > st ? cur : st;
}
/** Vrai si le mois (id « p… » ou libellé « Février 2027 ») est au début du calendrier ou après. Inconnu = affiché. */
export function inCalendar(month: string | null | undefined, s?: { start_month?: string | null } | null) {
  const id = /^p\d{6}$/.test(month ?? '') ? month! : monthIdFromLabel(month);
  return !id || id >= startOf(s);
}
export function monthFromId(id: string) {
  const m = /^p(\d{4})(\d{2})$/.exec(id || '');
  if (!m) return null;
  const year = +m[1], monthIndex = +m[2] - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  return { id, year, monthIndex, month: `${MOIS[monthIndex]} ${year}` };
}
export function monthsAhead(n = 12, from = new Date()) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(from.getFullYear(), from.getMonth() + i, 1);
    out.push(monthFromId(planId(d.getFullYear(), d.getMonth()))!);
  }
  return out;
}
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function fmtDate(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00');
  return isNaN(+d) ? iso : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}
export const plain = (s?: string | null) => String(s ?? '').replace(/\*/g, '');
export const norm = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
export const isHttps = (u: unknown): u is string => typeof u === 'string' && u.startsWith('https://');
/** « 2027-02-14 » + « 18:30 » à l'heure de Madrid → instant UTC (ISO). */
export function madridToUtc(date: string, time?: string | null) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (/^\d{1,2}:\d{2}/.test(time ?? '') ? time! : '18:30').split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = (at: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t).toISOString();
}
