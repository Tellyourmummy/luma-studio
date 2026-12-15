-- Luma Studio — Labo de modèles (lot 9)
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque (ne touche pas aux modèles déjà validés).
--
-- Le labo invente régulièrement de nouvelles mises en page à la charte. Chaque modèle est une donnée
-- (lue par le moteur Figma de la skill) : proposé par un run du labo, il n'entre dans les créations
-- qu'une fois validé dans la page « Labo » du studio.
-- Les contenus gardent la trace des modèles utilisés (items.layouts) et l'empreinte de chaque slide
-- (items.fingerprint) : c'est ce qui permet d'éviter les répétitions et de mesurer ce qui marche.

-- ---------------------------------------------------------------- runs du labo
create table if not exists public.lab_runs (
  id text primary key check (id ~ '^run-[0-9]{3}$'),
  title text,
  status text not null default 'demande' check (status in ('demande','en_cours','a_valider','termine','erreur')),
  notes text,                               -- ce que l'équipe veut explorer
  count int not null default 6 check (count between 1 and 20),
  figma_page_url text,
  error text,
  source text not null default 'app' check (source in ('app','cron')),
  requested_by uuid references auth.users(id),
  requested_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- modèles (mises en page)
create table if not exists public.layouts (
  code text primary key check (code ~ '^L[0-9]{3}$'),
  name text not null,
  description text,
  format text not null check (format in ('post','story','tiktok','pin')),
  role text not null default 'seul' check (role in ('couverture','interieur','fin','seul')),
  networks text[] not null default '{instagram}',
  fields jsonb not null default '{}',       -- champs à remplir : { title:'titre L', items:'3 à 5 points' … }
  spec jsonb not null,                      -- { fond, overlayLight?, els:[…] } lu par engine.js
  sample jsonb not null default '{}',       -- contenu de démonstration
  stress jsonb not null default '{}',       -- contenu long (test de résistance)
  status text not null default 'proposee' check (status in ('proposee','validee','refusee','retiree')),
  run_id text references public.lab_runs(id) on delete set null,
  preview_url text,                         -- « /labo/… » (fichier du site) ou chemin du bucket media
  figma_url text,
  feedback text,                            -- commentaire de l'équipe (relu par le labo au run suivant)
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- « id » = code, pour que l'interface suive les mises à jour en temps réel comme les autres tables.
alter table public.layouts add column if not exists id text generated always as (code) stored;
create index if not exists layouts_status_idx on public.layouts(status);

-- ---------------------------------------------------------------- traces dans les contenus
alter table public.items add column if not exists layouts text[] not null default '{}';
alter table public.items add column if not exists fingerprint jsonb not null default '[]';

-- ---------------------------------------------------------------- lancements « labo »
alter table public.runs drop constraint if exists runs_kind_check;
alter table public.runs add constraint runs_kind_check check (kind in ('strategie','batch','evolution','labo'));

-- ---------------------------------------------------------------- run automatique chaque mois
alter table public.settings add column if not exists lab_auto boolean not null default true;
alter table public.settings add column if not exists lab_day int not null default 5;
alter table public.settings add column if not exists lab_count int not null default 6;
alter table public.settings drop constraint if exists settings_lab_day_check;
alter table public.settings add constraint settings_lab_day_check check (lab_day between 1 and 28);
alter table public.settings drop constraint if exists settings_lab_count_check;
alter table public.settings add constraint settings_lab_count_check check (lab_count between 1 and 12);

-- ---------------------------------------------------------------- sécurité, mises à jour auto, temps réel
do $$ declare t text; begin
  foreach t in array array['lab_runs','layouts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "membres" on public.%I', t);
    execute format('create policy "membres" on public.%I for all to authenticated using (true) with check (true)', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
drop trigger if exists touch_layouts on public.layouts;
create trigger touch_layouts before update on public.layouts for each row execute function public.touch_updated_at();

-- Un run est « terminé » quand l'équipe a tranché tous ses modèles.
create or replace function public.lab_run_close() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.run_id is not null and new.status <> 'proposee' and old.status = 'proposee'
     and not exists (select 1 from public.layouts where run_id = new.run_id and status = 'proposee') then
    update public.lab_runs set status = 'termine' where id = new.run_id and status = 'a_valider';
  end if;
  return new;
end $$;
drop trigger if exists lab_run_close on public.layouts;
create trigger lab_run_close after update of status on public.layouts for each row execute function public.lab_run_close();

-- ---------------------------------------------------------------- alerte Slack : modèles à valider
create or replace function public.slack_on_lab() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'a_valider' then
    select count(*) into n from public.layouts where run_id = new.id and status = 'proposee';
    perform public.slack_send('design',
      format(':test_tube: *Labo : %s nouveau%s modèle%s à valider* (%s).', n, case when n > 1 then 'x' else '' end, case when n > 1 then 's' else '' end, coalesce(new.title, new.id)),
      '/labo', 'Ouvrir le labo');
  elsif new.status = 'erreur' then
    perform public.slack_send('design',
      format(':warning: *Le run %s du labo n’a pas abouti.*%s', new.id, case when coalesce(new.error, '') <> '' then E'\n' || new.error else '' end),
      '/labo', 'Ouvrir le labo');
  end if;
  return new;
end $$;
drop trigger if exists slack_on_lab on public.lab_runs;
create trigger slack_on_lab after update of status on public.lab_runs for each row execute function public.slack_on_lab();

-- ---------------------------------------------------------------- run 1 (15/12/2026) : 13 modèles à valider
-- Aperçus : fichiers du site (public/labo/run-001). Pages Figma : « 🧪 Labo — run 1 ».
insert into public.lab_runs (id, title, status, count, figma_page_url, notes, requested_at, finished_at)
values ('run-001', 'Run 1 — élargir le vocabulaire avant le lancement', 'a_valider', 13, 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7081-9', 'Run de départ, avant le lancement de janvier 2027 : élargir le vocabulaire visuel au-delà des recettes R/S/P.', '2026-12-15T10:00:00Z', '2026-12-15T18:00:00Z')
on conflict (id) do nothing;

insert into public.layouts (code, name, description, format, role, networks, fields, spec, sample, stress, status, run_id, preview_url, figma_url) values
  ('L001', 'Mythe / Réalité', 'Slide intérieure qui casse une idée reçue : pastille MYTHE, idée reçue, filet miel, pastille RÉALITÉ et la vérité.', 'post', 'interieur', array['instagram','facebook']::text[], $j${"mythe":"idée reçue (titre L, *italique* possible)","realite":"la réalité (texte L)"}$j$::jsonb, $j${"fond":"Crème","els":[{"x":72,"y":120,"w":936,"gap":28,"blocks":[{"type":"pill","text":"MYTHE","color":"abricot"},{"type":"title","text":"{{mythe}}","size":"{{titleSize|L}}"}]},{"x":72,"y":1278,"anchor":"bottom","w":936,"gap":28,"blocks":[{"type":"line","w":160,"weight":6,"color":"miel"},{"type":"spacer","h":12},{"type":"pill","text":"RÉALITÉ","color":"espresso"},{"type":"text","style":"texteL","text":"{{realite}}"}]}]}$j$::jsonb, $j${"mythe":"S’il ne répond pas, c’est qu’il est *occupé*.","realite":"Quelqu’un qui tient à toi trouve trente secondes. Le silence est déjà une réponse."}$j$::jsonb, $j${"mythe":"Si tu attends assez longtemps, il finira forcément par *changer* pour toi.","realite":"On ne change pas quelqu’un en l’attendant. Tu peux par contre décider de ce que tu acceptes, et ça, ça change tout."}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L001.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7082-33'),
  ('L002', 'Couverture bandeau', 'Couverture photo : un bandeau espresso pleine largeur en bas porte surtitre et titre, la photo respire au-dessus.', 'post', 'couverture', array['instagram','facebook']::text[], $j${"overline":"surtitre (rubrique)","title":"titre L","photoPrompt":"photo"}$j$::jsonb, $j${"fond":"Photo","overlayLight":true,"els":[{"x":0,"y":1350,"anchor":"bottom","w":1080,"gap":18,"panel":{"color":"espresso","radius":0,"padX":72,"padY":64},"tone":"sombre","blocks":[{"type":"text","style":"surtitre","text":"{{overline}}","if":"overline"},{"type":"title","text":"{{title}}","size":"{{titleSize|L}}"}]},{"x":808,"before":0,"dy":40,"anchor":"bottom","decor":true,"blocks":[{"type":"arrow","w":200}]}]}$j$::jsonb, $j${"overline":"RUPTURE","title":"Les 3 jours où *tout* se joue"}$j$::jsonb, $j${"overline":"CONFIANCE EN SOI","title":"Ce que personne ne t’explique sur l’après, quand *tout* le monde est passé à autre chose"}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L002.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7082-58'),
  ('L003', 'Manifeste caramel', 'Une phrase forte, alignée à gauche au centre de la slide, sous un filet miel ; logo discret en bas à droite.', 'post', 'seul', array['instagram','facebook']::text[], $j${"overline":"surtitre","title":"phrase (XL)"}$j$::jsonb, $j${"fond":"Caramel","els":[{"x":72,"y":675,"anchor":"center","w":900,"gap":24,"blocks":[{"type":"line","w":120,"weight":6,"color":"miel"},{"type":"text","style":"surtitre","text":"{{overline}}","if":"overline"},{"type":"title","text":"{{title}}","size":"{{titleSize|XL}}"}]},{"x":858,"y":1278,"anchor":"bottom","blocks":[{"type":"logo","w":150}]}]}$j$::jsonb, $j${"overline":"RAPPEL DU LUNDI","title":"Tu n’as rien à *prouver*."}$j$::jsonb, $j${"overline":"RAPPEL DU LUNDI","title":"Tu n’as rien à prouver à quelqu’un qui a déjà décidé de ne pas *voir*."}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L003.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7081-62'),
  ('L004', 'Checklist en pastilles', 'Liste à enregistrer : titre en haut, chaque point dans une pastille abricot empilée, appel à enregistrer en bas.', 'post', 'interieur', array['instagram','facebook']::text[], $j${"title":"titre L","items":"3 à 5 points courts (≤ 30 caractères)","footer":"appel à l’action"}$j$::jsonb, $j${"fond":"Crème","els":[{"x":72,"y":96,"w":936,"blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|L}}"}]},{"x":72,"after":0,"dy":72,"gap":22,"blocks":[{"type":"each","of":"items","max":5,"block":{"type":"pill","text":"{{n}}   {{item}}","style":"texteL","color":"abricot","padX":36,"padY":20}}]},{"x":72,"y":1278,"anchor":"bottom","w":936,"blocks":[{"type":"footer","text":"{{footer|Enregistre pour plus tard}}"}]}]}$j$::jsonb, $j${"title":"Avant de lui *répondre*","items":["Respire dix secondes","Relis ce qu’il a écrit","Demande-toi ce que tu veux","Réponds, ou pas"]}$j$::jsonb, $j${"title":"Ce que tu peux faire *ce soir* pour aller mieux","items":["Pose ton téléphone ailleurs","Écris sans te relire","Appelle une amie drôle","Couche-toi avant minuit","Coupe ses notifications"]}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L004.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7083-46'),
  ('L005', 'Avant / Après', 'Slide coupée en deux : le haut espresso pour l’avant, le bas crème pour l’après. Idéal pour un déclic ou une évolution.', 'post', 'interieur', array['instagram','facebook']::text[], $j${"before":"avant (titre S, court)","after":"après (titre M)"}$j$::jsonb, $j${"fond":"Crème","els":[{"x":0,"y":0,"decor":true,"blocks":[{"type":"shape","w":1080,"h":675,"color":"espresso"}]},{"x":72,"y":96,"w":936,"gap":32,"tone":"sombre","blocks":[{"type":"pill","text":"AVANT","color":"abricot"},{"type":"title","text":"{{before}}","size":"{{beforeSize|S}}"}]},{"x":72,"y":771,"w":936,"gap":32,"blocks":[{"type":"pill","text":"APRÈS","color":"espresso"},{"type":"title","text":"{{after}}","size":"{{titleSize|M}}"}]}]}$j$::jsonb, $j${"before":"Je relisais ses messages en boucle.","after":"Je me demande d’abord ce que *moi*, je ressens."}$j$::jsonb, $j${"before":"Je guettais le petit « en ligne » sous son prénom tous les soirs, sans rien dire.","after":"Je garde mes soirées pour les gens qui me répondent, et pour *moi*."}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L005.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7083-89'),
  ('L006', 'Question communauté', 'Post qui fait commenter : grande question centrée sur Aurore, deux réponses en pastilles, invitation à commenter.', 'post', 'seul', array['facebook','instagram']::text[], $j${"title":"question (XL)","a":"réponse A","b":"réponse B"}$j$::jsonb, $j${"fond":"Aurore","els":[{"x":72,"y":560,"anchor":"center","w":936,"align":"CENTER","blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|XL}}"}]},{"y":930,"align":"CENTER","row":true,"gap":24,"blocks":[{"type":"pill","text":"{{a|Oui}}","color":"creme","style":"texteM","padX":44,"padY":20},{"type":"pill","text":"{{b|Non}}","color":"espresso","style":"texteM","padX":44,"padY":20}]},{"x":72,"y":1278,"anchor":"bottom","w":936,"align":"CENTER","blocks":[{"type":"text","style":"surtitre","text":"{{footer|RÉPONDS EN COMMENTAIRE}}"}]}]}$j$::jsonb, $j${"title":"Tu pardonnerais un *vu* sans réponse ?","a":"Une fois","b":"Jamais"}$j$::jsonb, $j${"title":"Tu pourrais rester amie avec ton ex si c’était lui qui avait *tout* arrêté ?","a":"Oui, avec le temps","b":"Non, impossible"}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L006.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7082-154'),
  ('L007', 'Citation dans un cadre', 'Citation posée dans un grand cadre crème sur fond espresso, petite étincelle au-dessus, auteur en surtitre.', 'post', 'seul', array['instagram','facebook','pinterest']::text[], $j${"title":"citation (M)","author":"auteur"}$j$::jsonb, $j${"fond":"Espresso","els":[{"y":250,"align":"CENTER","blocks":[{"type":"sparkle","kind":"Simple","w":90}]},{"x":96,"y":700,"anchor":"center","w":888,"gap":32,"align":"CENTER","panel":{"color":"creme","radius":28,"padX":64,"padY":80},"tone":"clair","blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|M}}"},{"type":"text","style":"surtitre","text":"{{author}}","if":"author"}]}]}$j$::jsonb, $j${"title":"“On ne rate pas sa vie parce qu’une histoire *s’arrête*.”","author":"ELIA, TA COACH"}$j$::jsonb, $j${"title":"“Tu as le droit de partir d’un endroit où l’on t’aime mal, même si tu ne sais pas encore *où* tu vas.”","author":"ELIA, TA COACH"}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L007.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7083-114'),
  ('L008', 'Story choix', 'Story à deux options : question en haut, deux panneaux de réponse empilés ; place libre en bas pour un sondage Instagram.', 'story', 'seul', array['instagram','facebook']::text[], $j${"overline":"surtitre","title":"question (L)","a":"option A","b":"option B"}$j$::jsonb, $j${"fond":"Crème","els":[{"x":84,"y":300,"w":912,"gap":24,"blocks":[{"type":"pill","text":"{{overline|TOI, TU FAIS QUOI ?}}","color":"miel"},{"type":"title","text":"{{title}}","size":"{{titleSize|L}}"}]},{"x":84,"y":900,"w":912,"panel":{"color":"espresso","radius":24,"pad":44},"tone":"sombre","blocks":[{"type":"text","style":"texteL","text":"A — {{a}}"}]},{"x":84,"after":1,"dy":24,"w":912,"panel":{"color":"abricot","radius":24,"pad":44},"tone":"clair","blocks":[{"type":"text","style":"texteL","text":"B — {{b}}"}]}]}$j$::jsonb, $j${"title":"Il te propose un *verre*, deux mois après.","a":"J’y vais, juste pour voir","b":"Je laisse en vu"}$j$::jsonb, $j${"title":"Ton ex te souhaite ton anniversaire avec un message beaucoup trop *long*.","a":"Je réponds poliment et je passe à autre chose","b":"Je ne réponds pas, ça ne me regarde plus"}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L008.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7083-131'),
  ('L009', 'Story médaillon', 'Story portrait : photo ronde au centre-haut, titre centré dessous, flèche ; fond espresso.', 'story', 'seul', array['instagram','facebook']::text[], $j${"title":"titre M","body":"texte L (optionnel)","imagePrompt":"portrait"}$j$::jsonb, $j${"fond":"Espresso","els":[{"y":300,"align":"CENTER","blocks":[{"type":"image","w":620,"h":620,"radius":999,"prompt":"{{imagePrompt}}"}]},{"x":84,"w":912,"after":0,"dy":90,"align":"CENTER","gap":24,"blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|M}}"},{"type":"text","style":"texteL","text":"{{body}}","if":"body"}]}]}$j$::jsonb, $j${"title":"Elle a dit *non*, et tout a changé.","body":"L’histoire de Sarah, 31 ans."}$j$::jsonb, $j${"title":"Elle a quitté un CDI, une ville et une histoire la même année, et elle *respire* enfin.","body":"L’histoire de Sarah, 31 ans, racontée avec ses mots."}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L009.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7083-152'),
  ('L010', 'Couverture reel POV', 'Couverture de reel / TikTok : pastille POV dans la zone sûre, titre XL à gauche au centre, rien sous y = 1500.', 'tiktok', 'couverture', array['tiktok','instagram','facebook']::text[], $j${"tag":"pastille (POV par défaut)","title":"titre XL","photoPrompt":"photo"}$j$::jsonb, $j${"fond":"Photo","els":[{"x":84,"y":300,"blocks":[{"type":"pill","text":"{{tag|POV}}","color":"miel"}]},{"x":84,"y":860,"anchor":"center","w":820,"blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|XL}}"}]}]}$j$::jsonb, $j${"title":"Il a liké ta *story*. Pas ton message."}$j$::jsonb, $j${"tag":"POV","title":"Tu lui as écrit un long message et il répond « mdr » trois jours *après*."}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L010.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7084-52'),
  ('L011', 'Conversation', 'Fausse conversation en bulles sur espresso, avec une chute en titre : format meme réutilisé, jamais d’image de meme.', 'tiktok', 'seul', array['tiktok','instagram']::text[], $j${"overline":"contexte","messages":"[{kind:Reçue|Envoyée, text}]","title":"chute (M)"}$j$::jsonb, $j${"fond":"Espresso","els":[{"x":84,"y":220,"w":820,"gap":18,"blocks":[{"type":"text","style":"surtitre","text":"{{overline}}","if":"overline"},{"type":"each","of":"messages","max":4,"block":{"type":"bubble","kind":"{{item.kind}}","text":"{{item.text}}","maxW":720}}]},{"x":84,"y":1460,"anchor":"bottom","w":820,"blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|M}}"}]}]}$j$::jsonb, $j${"overline":"23 H 47","messages":[{"kind":"Reçue","text":"tu dors ?"},{"kind":"Envoyée","text":"non"},{"kind":"Reçue","text":"ok bonne nuit"}],"title":"Et toi, tu attends *encore* ?"}$j$::jsonb, $j${"overline":"DIMANCHE, 23 H 47","messages":[{"kind":"Reçue","text":"je pensais à toi en passant devant le café"},{"kind":"Envoyée","text":"ah oui ? et ?"},{"kind":"Reçue","text":"rien, juste ça"},{"kind":"Envoyée","text":"d’accord"}],"title":"Le « juste ça » qui te fait *perdre* ta semaine."}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L011.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7084-71'),
  ('L012', 'Épingle étapes', 'Épingle guide sur caramel : titre en haut, étapes numérotées séparées par des filets miel, logo en bas.', 'pin', 'seul', array['pinterest']::text[], $j${"title":"titre M (mots-clés)","items":"3 à 5 étapes"}$j$::jsonb, $j${"fond":"Caramel","els":[{"x":64,"y":96,"w":872,"blocks":[{"type":"title","text":"{{title}}","size":"{{titleSize|M}}"}]},{"x":64,"after":0,"dy":56,"w":872,"gap":22,"blocks":[{"type":"each","of":"items","max":5,"blocks":[{"type":"line","w":872,"weight":2,"color":"miel"},{"type":"text","style":"surtitre","text":"ÉTAPE {{n}}"},{"type":"text","style":"texteL","text":"{{item}}"}]}]},{"x":64,"y":1436,"anchor":"bottom","blocks":[{"type":"logo","w":150}]}]}$j$::jsonb, $j${"title":"Rituel *anti-rumination* du soir","items":["Note trois pensées qui tournent","Range ton téléphone hors de la chambre","Lis dix pages d’un livre papier"]}$j$::jsonb, $j${"title":"Rituel du soir pour arrêter de *ruminer* après une rupture","items":["Note les pensées qui tournent","Téléphone hors de la chambre","Dix pages d’un livre papier","Une tisane sans écran","Lumière éteinte à heure fixe"]}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L012.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7084-133'),
  ('L013', 'Épingle titre sur photo', 'Épingle photo : panneau crème pleine largeur en haut avec surtitre et grand titre, la photo occupe le bas.', 'pin', 'seul', array['pinterest']::text[], $j${"overline":"surtitre","title":"titre L (mots-clés)","photoPrompt":"photo"}$j$::jsonb, $j${"fond":"Photo","els":[{"x":0,"y":0,"w":1000,"gap":16,"panel":{"color":"creme","radius":0,"padX":64,"padY":72},"tone":"clair","blocks":[{"type":"text","style":"surtitre","text":"{{overline}}","if":"overline"},{"type":"title","text":"{{title}}","size":"{{titleSize|L}}"}]}]}$j$::jsonb, $j${"overline":"CONFIANCE EN SOI","title":"5 phrases pour *t’affirmer*"}$j$::jsonb, $j${"overline":"CONFIANCE EN SOI","title":"5 phrases pour t’affirmer au travail sans passer pour *la méchante*"}$j$::jsonb, 'proposee', 'run-001', '/labo/run-001/L013.jpg', 'https://www.figma.com/design/tfrcIclPM872eW8MS7XWWp/LUMA?node-id=7084-186')
on conflict (code) do nothing;
