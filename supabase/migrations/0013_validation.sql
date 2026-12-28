-- Luma Studio — Validation des contenus (à valider → validé → programmé)
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
--
-- validated_at / validated_by : contenu prêt validé par l'équipe (vide = « À valider »).
-- review_note : dernière demande de modification, rappelée quand la nouvelle version revient à valider.
-- « Programmé » vient toujours de Buffer (buffer_status). Colonnes ajoutées seulement : la version en ligne les ignore.
alter table public.items add column if not exists validated_at timestamptz;
alter table public.items add column if not exists validated_by uuid references auth.users(id) on delete set null;
alter table public.items add column if not exists review_note text;
alter table public.items add column if not exists pin_title text; -- déjà ajoutée par 0011, utilisée ci-dessous

-- Une validation porte sur ce qui a été vu : nouvelle génération, légende ou titre d'épingle modifiés = à revalider.
create or replace function public.item_review() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status is distinct from 'pret'
     or new.caption is distinct from old.caption
     or new.pin_title is distinct from old.pin_title then
    new.validated_at := null;
    new.validated_by := null;
  end if;
  if new.status = 'a_reprendre' and coalesce(btrim(new.revision), '') <> '' then
    new.review_note := new.revision;
  elsif new.status = 'en_attente' or (new.validated_at is not null and old.validated_at is null) then
    new.review_note := null;
  end if;
  return new;
end $$;
drop trigger if exists item_review on public.items;
create trigger item_review before update on public.items for each row execute function public.item_review();
