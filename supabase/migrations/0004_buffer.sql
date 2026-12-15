-- Luma Studio — Buffer (planification + statistiques) et tableau de bord
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
-- La clé API Buffer n'est jamais en base : elle est dans Vercel (BUFFER_API_KEY).

-- ---------------------------------------------------------------- réglages Buffer (non secrets)
-- { organization_id, channels: { instagram, tiktok, pinterest }, pinterest_board, pinterest_link, last_sync, last_sync_error }
alter table public.settings add column if not exists buffer jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------- état Buffer de chaque contenu
alter table public.items add column if not exists buffer_status text;
alter table public.items drop constraint if exists items_buffer_status_check;
alter table public.items add constraint items_buffer_status_check check (buffer_status is null or buffer_status in ('en_cours', 'planifie', 'publie', 'erreur'));
alter table public.items add column if not exists buffer_post_ids text[] not null default '{}';
alter table public.items add column if not exists buffer_error text;
alter table public.items add column if not exists buffer_due_at timestamptz;
alter table public.items add column if not exists buffer_scheduled_at timestamptz;

alter table public.plans add column if not exists buffer_notified_at timestamptz;

-- ---------------------------------------------------------------- posts Buffer (copie locale, rafraîchie chaque jour)
create table if not exists public.buffer_posts (
  id text primary key,                 -- identifiant du post dans Buffer
  item_id text references public.items(id) on delete set null,
  channel_id text,
  network text,                         -- instagram | tiktok | pinterest
  status text,                          -- draft | scheduled | sending | sent | error | needs_approval
  due_at timestamptz,
  sent_at timestamptz,
  text text,
  external_link text,
  metrics jsonb not null default '{}'::jsonb,   -- { reach: 120, impressions: 340, engagementRate: 4.2, … }
  metrics_updated_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists buffer_posts_due on public.buffer_posts (due_at);

-- ---------------------------------------------------------------- statistiques agrégées par réseau et par période
create table if not exists public.buffer_stats (
  id text primary key,                  -- <réseau>:<courante|precedente>
  network text not null,
  period text not null,                 -- courante (30 derniers jours) | precedente (les 30 d'avant)
  start_at timestamptz not null,
  end_at timestamptz not null,
  metrics jsonb not null default '{}'::jsonb,
  metrics_updated_at timestamptz,
  synced_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['buffer_posts', 'buffer_stats'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "membres" on public.%I', t);
    execute format('create policy "membres" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- alerte Slack « mois entièrement planifié »
alter table public.slack_config add column if not exists on_publication boolean not null default true;

create or replace function public.slack_send(kind text, msg text, link text default null, link_label text default 'Ouvrir dans le studio')
returns void language plpgsql security definer set search_path = public, extensions as $$
declare c public.slack_config; blocks jsonb;
begin
  select * into c from public.slack_config where id = 1;
  if c.webhook_url is null or c.webhook_url !~ '^https://hooks\.slack\.com/' then return; end if;
  if kind = 'strategy' and not c.on_strategy then return; end if;
  if kind = 'design' and not c.on_design then return; end if;
  if kind = 'publication' and not c.on_publication then return; end if;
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

-- Quand un contenu passe « planifié » : si tous les contenus retenus du mois sont produits et planifiés,
-- une seule alerte par mois (remise à zéro si un contenu du mois sort de Buffer).
create or replace function public.slack_on_buffer() returns trigger language plpgsql security definer set search_path = public as $$
declare pl public.plans; retained int; done int; counts text; d1 date; d2 date;
begin
  if new.buffer_status is not distinct from old.buffer_status then return new; end if;
  select p.* into pl from public.plans p join public.proposals x on x.plan_id = p.id where x.item_id = new.id limit 1;
  if pl.id is null then return new; end if;

  if new.buffer_status is distinct from 'planifie' and new.buffer_status is distinct from 'publie' then
    if old.buffer_status in ('planifie', 'publie') and pl.buffer_notified_at is not null then
      update public.plans set buffer_notified_at = null where id = pl.id;
    end if;
    return new;
  end if;
  if pl.buffer_notified_at is not null then return new; end if;

  select count(*), count(*) filter (where i.buffer_status in ('planifie', 'publie'))
    into retained, done
    from public.proposals x left join public.items i on i.id = x.item_id
    where x.plan_id = pl.id and x.status = 'retenue';
  if retained = 0 or done < retained then return new; end if;

  select string_agg(format('%s %s', case network when 'instagram' then 'Instagram' when 'tiktok' then 'TikTok' else 'Pinterest' end, n), ' · '
           order by array_position(array['instagram','tiktok','pinterest'], network))
    into counts
    from (select x.network, count(*) n from public.proposals x where x.plan_id = pl.id and x.status = 'retenue' group by x.network) y;
  select min(x.date), max(x.date) into d1, d2 from public.proposals x where x.plan_id = pl.id and x.status = 'retenue';

  update public.plans set buffer_notified_at = now() where id = pl.id;
  perform public.slack_send('publication',
    format(':calendar: *%s est entièrement planifié sur Buffer* — %s contenu%s (%s)%s.', pl.month, retained, case when retained > 1 then 's' else '' end, counts,
      case when d1 is not null then format(', du %s au %s', to_char(d1, 'DD/MM'), to_char(d2, 'DD/MM')) else '' end),
    '/publication?mois=' || pl.id, 'Voir la publication');
  return new;
end $$;
drop trigger if exists slack_buffer on public.items;
create trigger slack_buffer after update of buffer_status on public.items for each row execute function public.slack_on_buffer();

-- ---------------------------------------------------------------- temps réel (le tableau de bord se met à jour après une actualisation)
do $$ declare t text; begin
  foreach t in array array['buffer_posts', 'buffer_stats'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
