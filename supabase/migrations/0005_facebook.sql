-- Luma Studio — Facebook comme quatrième réseau
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
-- Facebook reprend les formats d'Instagram (post, carrousel multi-photos, story, reel).
-- Il reste désactivé par défaut : on l'active dans Réglages → Réseaux actifs quand la page est connectée dans Buffer.

-- ---------------------------------------------------------------- réseaux autorisés
alter table public.proposals drop constraint if exists proposals_network_check;
alter table public.proposals add constraint proposals_network_check check (network in ('instagram', 'facebook', 'tiktok', 'pinterest'));
alter table public.items drop constraint if exists items_network_check;
alter table public.items add constraint items_network_check check (network in ('instagram', 'facebook', 'tiktok', 'pinterest'));

-- ---------------------------------------------------------------- réseaux actifs par défaut (nouveaux briefs, stratégie automatique)
alter table public.settings add column if not exists networks text[] not null default array['instagram', 'tiktok', 'pinterest'];

-- Volumes Facebook par défaut (si pas encore réglés)
update public.settings set volumes = volumes || jsonb_build_object('facebook', jsonb_build_object(
  'leger',    jsonb_build_object('post', 3, 'carrousel', 2, 'story', 0, 'reel', 3),
  'standard', jsonb_build_object('post', 4, 'carrousel', 3, 'story', 2, 'reel', 4),
  'intense',  jsonb_build_object('post', 6, 'carrousel', 4, 'story', 4, 'reel', 6)))
where id = 1 and not (volumes ? 'facebook');

-- ---------------------------------------------------------------- libellés des réseaux dans les alertes Slack
create or replace function public.net_label(n text) returns text language sql immutable as $$
  select case n when 'instagram' then 'Instagram' when 'facebook' then 'Facebook' when 'tiktok' then 'TikTok' when 'pinterest' then 'Pinterest' else n end
$$;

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
  select string_agg(format('%s %s', public.net_label(network), n), ' · ' order by array_position(array['instagram','facebook','tiktok','pinterest'], network))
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

  select string_agg(format('%s %s', public.net_label(network), n), ' · '
           order by array_position(array['instagram','facebook','tiktok','pinterest'], network))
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
