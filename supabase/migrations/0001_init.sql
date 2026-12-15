-- Luma Studio — schéma initial (lot 1)
-- À coller dans Supabase > SQL Editor, puis « Run ».
-- Pas de rôles : tout utilisateur connecté (invité) a les mêmes droits.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- profils
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- réglages (une seule ligne, id = 1)
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  volumes jsonb not null default '{
    "instagram": {
      "leger":    {"post": 3, "carrousel": 6,  "story": 6,  "reel": 5},
      "standard": {"post": 5, "carrousel": 9,  "story": 8,  "reel": 8},
      "intense":  {"post": 6, "carrousel": 12, "story": 12, "reel": 10}
    },
    "tiktok":    {"leger": 8, "standard": 12, "intense": 20},
    "pinterest": {"leger": 8, "standard": 12, "intense": 20}
  }'::jsonb,
  default_rhythm text not null default 'standard' check (default_rhythm in ('leger','standard','intense')),
  auto_strategy boolean not null default true,
  auto_strategy_day int not null default 15 check (auto_strategy_day between 1 and 28),
  figma_file_key text default 'tfrcIclPM872eW8MS7XWWp',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------- stratégie : un plan par mois (id = pAAAAMM)
create table if not exists public.plans (
  id text primary key check (id ~ '^p[0-9]{6}$'),
  year int not null,
  month_index int not null check (month_index between 0 and 11),
  month text not null,                      -- « Février 2027 »
  name text,
  status text not null default 'brouillon'
    check (status in ('brouillon','en_preparation','proposition','converti','erreur')),
  summary text,
  objectives jsonb not null default '[]',
  pillars jsonb not null default '[]',
  rhythm jsonb not null default '{}',       -- { instagram:[{label,perWeek,slots,why}], tiktok:[…], pinterest:[…] }
  kpis jsonb not null default '[]',
  trends jsonb not null default '[]',
  moments jsonb not null default '[]',
  brief jsonb not null default '{"topics":[],"recos":"","avoid":"","rhythm":"standard","networks":["instagram","tiktok","pinterest"]}',
  error text,
  batch_id text,
  requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists public.proposals (
  id text primary key,
  plan_id text not null references public.plans(id) on delete cascade,
  network text not null check (network in ('instagram','tiktok','pinterest')),
  idx int,
  date date,
  time text,
  type text not null check (type in ('post','story','reel','video','pin')),
  format text not null default 'seul' check (format in ('seul','carrousel')),
  pillar text, trend text, hook text, objective text, caption text, notes text,
  topic_id text,
  origin text not null default 'claude' check (origin in ('claude','manuel')),
  status text not null default 'proposee' check (status in ('proposee','retenue','ecartee')),
  item_id text,
  batch_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists proposals_plan_idx on public.proposals(plan_id);

-- ---------------------------------------------------------------- production
create table if not exists public.batches (
  id text primary key,
  name text not null,
  month text,
  source text,
  plan_id text references public.plans(id) on delete set null,
  status text not null default 'en_attente'
    check (status in ('en_attente','demande','en_cours','termine','partiel','erreur')),
  item_count int not null default 0,
  requested_at timestamptz, started_at timestamptz, finished_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists public.items (
  id text primary key,
  batch_id text not null references public.batches(id) on delete cascade,
  idx int not null,
  network text not null default 'instagram' check (network in ('instagram','tiktok','pinterest')),
  type text not null check (type in ('post','story','reel','video','pin')),
  format text not null default 'seul' check (format in ('seul','carrousel')),
  caption text, hook text, month text,
  date_iso date, time text, notes text,
  proposal_id text,
  animated boolean,
  status text not null default 'en_attente'
    check (status in ('en_attente','a_reprendre','en_cours','pret','erreur')),
  error text, revision text, rubrique text,
  decisions jsonb not null default '[]',
  figma_url text, figma_page_url text,
  slides jsonb not null default '[]',       -- [{ bg:'chemin storage', fg:'chemin storage', w, h, blocks:[{x,y,w,h}] }]
  videos jsonb not null default '[]',       -- [{ path, preset, duration, created_at }]
  preset text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists items_batch_idx on public.items(batch_id);

-- ---------------------------------------------------------------- journal des lancements Claude
create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('strategie','batch','evolution')),
  mode text,                                 -- preparer | mettre_a_jour | refaire | batch
  targets text[] not null default '{}',
  status text not null default 'envoye' check (status in ('envoye','en_cours','termine','erreur','non_configure')),
  session_url text,
  error text,
  requested_by uuid references auth.users(id),
  source text not null default 'app',       -- app | cron
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

-- ---------------------------------------------------------------- updated_at automatique
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['settings','plans','proposals','items'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- sécurité : utilisateurs connectés uniquement
do $$ declare t text; begin
  foreach t in array array['profiles','settings','plans','proposals','batches','items','runs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "membres" on public.%I', t);
    execute format('create policy "membres" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- temps réel (l'interface se met à jour seule)
do $$ declare t text; begin
  foreach t in array array['plans','proposals','batches','items','runs','settings'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;

-- ---------------------------------------------------------------- stockage des visuels et vidéos (privé)
insert into storage.buckets (id, name, public) values ('media', 'media', false)
  on conflict (id) do nothing;
drop policy if exists "media membres lecture" on storage.objects;
drop policy if exists "media membres ecriture" on storage.objects;
drop policy if exists "media membres maj" on storage.objects;
drop policy if exists "media membres suppression" on storage.objects;
create policy "media membres lecture" on storage.objects for select to authenticated using (bucket_id = 'media');
create policy "media membres ecriture" on storage.objects for insert to authenticated with check (bucket_id = 'media');
create policy "media membres maj" on storage.objects for update to authenticated using (bucket_id = 'media');
create policy "media membres suppression" on storage.objects for delete to authenticated using (bucket_id = 'media');
