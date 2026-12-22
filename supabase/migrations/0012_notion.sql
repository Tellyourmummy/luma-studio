-- Luma Studio — Notion : contenus du studio et base Notion de l'équipe reliés dans les deux sens
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
-- La clé Notion n'est jamais en base : elle est dans Vercel (NOTION_TOKEN).

-- ---------------------------------------------------------------- réglages (une seule ligne, id = 1)
create table if not exists public.notion_config (
  id int primary key default 1 check (id = 1),
  database_url text,
  auto boolean not null default false,      -- synchronisation automatique (désactivée tant que l'équipe ne l'active pas)
  busy_until timestamptz,                   -- verrou : une seule synchronisation à la fois
  last_sync timestamptz,
  last_error text,
  report jsonb,                             -- résultat de la dernière synchronisation
  updated_at timestamptz not null default now()
);
insert into public.notion_config (id, database_url)
  values (1, 'https://app.notion.com/p/1745c5426c6349b9b2ecff804d5c9faa?v=415da470b0c5811cacff000cb212d4ed')
  on conflict (id) do nothing;

-- ---------------------------------------------------------------- lien ligne Notion ↔ contenu du studio
-- proposal_id devient vide si le contenu est supprimé du studio : la ligne Notion reste, et n'est pas réimportée.
create table if not exists public.notion_links (
  id text primary key,                      -- identifiant de la ligne (page) Notion
  database_id text not null,
  proposal_id text references public.proposals(id) on delete set null,
  base jsonb not null default '{}'::jsonb,  -- dernières valeurs communes aux deux côtés (sert à savoir qui a changé)
  notion_state text,                        -- « État » lu dans Notion, tel qu'écrit
  page_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists notion_links_proposal on public.notion_links (database_id, proposal_id);

-- ---------------------------------------------------------------- updated_at, sécurité, temps réel
do $$ declare t text; begin
  foreach t in array array['notion_config', 'notion_links'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "membres" on public.%I', t);
    execute format('create policy "membres" on public.%I for all to authenticated using (true) with check (true)', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
