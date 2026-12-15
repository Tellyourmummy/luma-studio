-- Luma Studio — alertes Slack (lot 4)
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
--
-- Les alertes partent de la base elle-même (extension pg_net) dès qu'un statut change :
--   • stratégie prête, mise à jour ou en échec ; stratégie lancée automatiquement (ou lancement automatique raté)
--   • design d'un batch terminé (ou partiel, ou en échec)
-- L'adresse du webhook Slack se renseigne dans Réglages → Alertes Slack. Elle est rangée dans
-- public.slack_config, illisible depuis le navigateur (sécurité activée, aucune règle d'accès).

create extension if not exists pg_net with schema extensions;

create table if not exists public.slack_config (
  id int primary key default 1 check (id = 1),
  webhook_url text,
  app_url text,
  on_strategy boolean not null default true,
  on_design boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.slack_config (id) values (1) on conflict (id) do nothing;
alter table public.slack_config enable row level security;
revoke all on public.slack_config from anon, authenticated;

-- ---------------------------------------------------------------- envoi
create or replace function public.slack_send(kind text, msg text, link text default null, link_label text default 'Ouvrir dans le studio')
returns void language plpgsql security definer set search_path = public, extensions as $$
declare c public.slack_config; blocks jsonb;
begin
  select * into c from public.slack_config where id = 1;
  if c.webhook_url is null or c.webhook_url !~ '^https://hooks\.slack\.com/' then return; end if;
  if kind = 'strategy' and not c.on_strategy then return; end if;
  if kind = 'design' and not c.on_design then return; end if;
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
  -- une alerte ratée ne doit jamais bloquer le studio
  raise warning 'Alerte Slack non envoyée : %', sqlerrm;
end $$;
revoke all on function public.slack_send(text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- stratégies
create or replace function public.slack_on_plan() returns trigger language plpgsql security definer set search_path = public as $$
declare r public.runs; verb text; counts text; total int; who text;
begin
  if old.status is distinct from 'en_preparation' or new.status not in ('proposition', 'erreur') then return new; end if;
  select * into r from public.runs where kind = 'strategie' and new.id = any(targets) order by created_at desc limit 1;
  select coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1)) into who from public.profiles p where p.id = r.requested_by;
  if new.status = 'erreur' then
    perform public.slack_send('strategy',
      format(':warning: *La stratégie de %s n’a pas pu être préparée.*%s', new.month,
        case when coalesce(new.error, '') <> '' then E'\n' || new.error else '' end),
      '/strategie/' || new.id, 'Voir le mois');
    return new;
  end if;
  verb := case r.mode when 'mettre_a_jour' then 'mise à jour' when 'refaire' then 'refaite' else 'prête' end;
  select string_agg(format('%s %s', case network when 'instagram' then 'Instagram' when 'tiktok' then 'TikTok' else 'Pinterest' end, n), ' · ' order by array_position(array['instagram','tiktok','pinterest'], network))
    into counts
    from (select network, count(*) n from public.proposals where plan_id = new.id and status <> 'ecartee' group by network) x;
  select coalesce(sum(n), 0) into total from (select count(*) n from public.proposals where plan_id = new.id and status <> 'ecartee') y;
  perform public.slack_send('strategy',
    format(':sparkles: *Stratégie de %s %s* — %s propositions%s%s',
      new.month, verb, total,
      case when counts is not null then ' (' || counts || ')' else '' end,
      case when r.source = 'cron' then E'\nLancée automatiquement.' when who is not null then E'\nLancée par ' || who || '.' else '' end)
      || case when coalesce(new.name, '') <> '' then E'\n' || new.name else '' end
      || E'\nÀ relire et à retenir avant la production.',
    '/strategie/' || new.id, 'Voir les propositions');
  return new;
end $$;
drop trigger if exists slack_plan on public.plans;
create trigger slack_plan after update of status on public.plans for each row execute function public.slack_on_plan();

-- ---------------------------------------------------------------- design des batchs
create or replace function public.slack_on_batch() returns trigger language plpgsql security definer set search_path = public as $$
declare ready int; failed int; total int;
begin
  if old.status not in ('demande', 'en_cours') or new.status not in ('termine', 'partiel', 'erreur') then return new; end if;
  select count(*) filter (where status = 'pret'), count(*) filter (where status = 'erreur'), count(*)
    into ready, failed, total from public.items where batch_id = new.id;
  perform public.slack_send('design',
    case new.status
      when 'termine' then format(':white_check_mark: *Design terminé : %s* — %s contenu%s prêt%s dans Figma.', new.name, ready, case when ready > 1 then 's' else '' end, case when ready > 1 then 's' else '' end)
      when 'partiel' then format(':large_orange_circle: *Design terminé en partie : %s* — %s prêt%s, %s en erreur sur %s.', new.name, ready, case when ready > 1 then 's' else '' end, failed, total)
      else format(':warning: *La génération de %s a échoué.*', new.name)
    end,
    '/batchs/' || new.id, 'Voir le batch');
  return new;
end $$;
drop trigger if exists slack_batch on public.batches;
create trigger slack_batch after update of status on public.batches for each row execute function public.slack_on_batch();

-- ---------------------------------------------------------------- lancements automatiques du mois suivant
create or replace function public.slack_on_run() returns trigger language plpgsql security definer set search_path = public as $$
declare m text;
begin
  if new.source <> 'cron' or new.kind <> 'strategie' then return new; end if;
  select month into m from public.plans where id = new.targets[1];
  if new.status = 'envoye' then
    perform public.slack_send('strategy', format(':calendar: *Stratégie de %s lancée automatiquement.* Claude prépare les propositions ; une alerte suivra quand elles seront prêtes.', coalesce(m, 'du mois suivant')),
      '/strategie/' || new.targets[1], 'Voir le brief');
  else
    perform public.slack_send('strategy', format(':warning: *Le lancement automatique de la stratégie de %s a échoué.*%s', coalesce(m, 'du mois suivant'),
      case when coalesce(new.error, '') <> '' then E'\n' || new.error else '' end), '/strategie/' || new.targets[1], 'Lancer à la main');
  end if;
  return new;
end $$;
drop trigger if exists slack_run on public.runs;
create trigger slack_run after insert on public.runs for each row execute function public.slack_on_run();
