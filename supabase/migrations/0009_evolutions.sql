-- Luma Studio — Recommandations et versions (lot 3)
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
--
-- Une recommandation = une demande d'évolution écrite par l'équipe (nouvelle fonctionnalité, mise à jour
-- de la skill, correction…). La routine « Luma Studio — Évolutions » la code sur une branche et ouvre une
-- pull request avec une version de test Vercel. Rien ne part en ligne sans validation dans le studio.
-- Les versions sont les mises en ligne successives (pull requests fusionnées dans main).

create sequence if not exists public.evolution_seq;

create table if not exists public.evolutions (
  id text primary key default ('e' || lpad(nextval('public.evolution_seq')::text, 3, '0')),
  kind text not null default 'fonctionnalite' check (kind in ('fonctionnalite','skill','correction','retour','autre')),
  title text,                               -- titre court (écrit par Claude si vide)
  request text not null,                    -- la demande, telle qu'écrite par l'équipe
  status text not null default 'nouvelle'
    check (status in ('nouvelle','en_cours','a_preciser','a_valider','en_ligne','refusee','erreur')),
  messages jsonb not null default '[]',     -- échanges : [{ by:'equipe'|'claude', name, text, at }]
  summary text,                             -- ce que Claude a changé (markdown)
  test_steps text,                          -- quoi vérifier dans la version de test
  migration text,                           -- fichier SQL à lancer, s'il y en a un
  branch text,
  pr_number int,
  pr_url text,
  head_sha text,
  preview_url text,
  target_version int,                       -- retour à une version : numéro visé
  version int,                              -- numéro de version une fois en ligne
  error text,
  requested_by uuid references auth.users(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  ready_at timestamptz,
  merged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists evolutions_status_idx on public.evolutions(status);

-- Qui peut mettre en ligne (vide = tous les membres).
alter table public.settings add column if not exists evol_approvers uuid[] not null default '{}';

-- ---------------------------------------------------------------- sécurité, mises à jour auto, temps réel
alter table public.evolutions enable row level security;
drop policy if exists "membres" on public.evolutions;
create policy "membres" on public.evolutions for all to authenticated using (true) with check (true);
do $$ begin alter publication supabase_realtime add table public.evolutions; exception when duplicate_object then null; end $$;
drop trigger if exists touch_evolutions on public.evolutions;
create trigger touch_evolutions before update on public.evolutions for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- alertes Slack « Évolutions »
alter table public.slack_config add column if not exists on_evolution boolean not null default true;

create or replace function public.slack_send(kind text, msg text, link text default null, link_label text default 'Ouvrir dans le studio')
returns void language plpgsql security definer set search_path = public, extensions as $$
declare c public.slack_config; blocks jsonb;
begin
  select * into c from public.slack_config where id = 1;
  if c.webhook_url is null or c.webhook_url !~ '^https://hooks\.slack\.com/' then return; end if;
  if kind = 'strategy' and not c.on_strategy then return; end if;
  if kind = 'design' and not c.on_design then return; end if;
  if kind = 'publication' and not c.on_publication then return; end if;
  if kind = 'evolution' and not c.on_evolution then return; end if;
  blocks := jsonb_build_array(jsonb_build_object('type', 'section', 'text', jsonb_build_object('type', 'mrkdwn', 'text', msg)));
  if link is not null and coalesce(c.app_url, '') ~ '^https://' then
    blocks := blocks || jsonb_build_array(jsonb_build_object('type', 'actions', 'elements', jsonb_build_array(
      jsonb_build_object('type', 'button', 'text', jsonb_build_object('type', 'plain_text', 'text', link_label), 'url', rtrim(c.app_url, '/') || link))));
  end if;
  perform net.http_post(
    url := c.webhook_url,
    body := jsonb_build_object('text', replace(msg, '*', ''), 'blocks', blocks),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  raise warning 'Alerte Slack non envoyée : %', sqlerrm;
end $$;
revoke all on function public.slack_send(text, text, text, text) from public, anon, authenticated;

create or replace function public.slack_on_evolution() returns trigger language plpgsql security definer set search_path = public as $$
declare t text := coalesce(nullif(new.title, ''), left(new.request, 80));
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'a_valider' then
    perform public.slack_send('evolution', format(':hammer_and_wrench: *Évolution prête à tester : %s*%s', t,
      case when coalesce(new.migration, '') <> '' then E'\nUne migration SQL est à lancer avant de tester.' else '' end),
      '/recommandations/' || new.id, 'Tester et valider');
  elsif new.status = 'a_preciser' then
    perform public.slack_send('evolution', format(':speech_balloon: *Claude a une question sur : %s*', t), '/recommandations/' || new.id, 'Répondre');
  elsif new.status = 'en_ligne' then
    perform public.slack_send('evolution', format(':rocket: *Nouvelle version en ligne%s : %s*', case when new.version is not null then ' (v' || new.version || ')' else '' end, t), '/recommandations/' || new.id, 'Voir');
  elsif new.status = 'erreur' then
    perform public.slack_send('evolution', format(':warning: *L’évolution « %s » n’a pas abouti.*%s', t, case when coalesce(new.error, '') <> '' then E'\n' || new.error else '' end), '/recommandations/' || new.id, 'Voir');
  end if;
  return new;
end $$;
drop trigger if exists slack_on_evolution on public.evolutions;
create trigger slack_on_evolution after update of status on public.evolutions for each row execute function public.slack_on_evolution();
