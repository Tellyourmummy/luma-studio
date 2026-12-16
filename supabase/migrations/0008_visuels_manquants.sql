-- Luma Studio — Visuels à fournir (livres recommandés, produits, logos partenaires…)
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
--
-- Quand une créa a besoin d'un visuel que seule l'équipe peut fournir (couverture d'un livre,
-- photo d'un produit, logo d'un partenaire…), Claude ne l'invente pas : il construit la créa avec
-- un emplacement réservé, passe le contenu en « visuel_manquant » et décrit ce qu'il faut dans
-- items.missing. L'équipe dépose le fichier dans le studio, puis Claude l'intègre.
--
-- items.missing = [{ id, kind:'livre'|'produit'|'logo'|'capture'|'photo'|'autre', label, slide,
--                    target (calque Figma), infos:{ titre, auteur, … }, consignes,
--                    file (chemin dans le bucket media), uploaded_at, uploaded_by, integrated_at }]

alter table public.items add column if not exists missing jsonb not null default '[]';

alter table public.items drop constraint if exists items_status_check;
alter table public.items add constraint items_status_check
  check (status in ('en_attente','a_reprendre','en_cours','pret','visuel_manquant','erreur'));

-- Alerte Slack de fin de design : compte aussi les visuels à fournir.
create or replace function public.slack_on_batch() returns trigger language plpgsql security definer set search_path = public as $$
declare ready int; failed int; missing int; total int; extra text := '';
begin
  if old.status not in ('demande', 'en_cours') or new.status not in ('termine', 'partiel', 'erreur') then return new; end if;
  select count(*) filter (where status = 'pret'), count(*) filter (where status = 'erreur'),
         count(*) filter (where status = 'visuel_manquant'), count(*)
    into ready, failed, missing, total from public.items where batch_id = new.id;
  if missing > 0 then
    extra := format(E'\n:frame_with_picture: %s visuel%s à fournir (couverture de livre, produit…) : dépose%s dans le batch.',
      missing, case when missing > 1 then 's' else '' end, case when missing > 1 then '-les' else '-le' end);
  end if;
  perform public.slack_send('design',
    case new.status
      when 'termine' then format(':white_check_mark: *Design terminé : %s* — %s contenu%s prêt%s dans Figma.', new.name, ready, case when ready > 1 then 's' else '' end, case when ready > 1 then 's' else '' end) || extra
      when 'partiel' then format(':large_orange_circle: *Design terminé en partie : %s* — %s prêt%s, %s en erreur sur %s.', new.name, ready, case when ready > 1 then 's' else '' end, failed, total) || extra
      else format(':warning: *La génération de %s a échoué.*', new.name)
    end,
    '/batchs/' || new.id, 'Voir le batch');
  return new;
end $$;
