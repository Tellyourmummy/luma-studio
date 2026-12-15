-- Luma Studio — début du calendrier
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
-- Tout ce qui concerne un mois antérieur au début (stratégies, batchs, contenus) est masqué des listes,
-- du tableau de bord et de la to-do. Rien n'est supprimé.
alter table public.settings add column if not exists start_month text not null default 'p202701';
alter table public.settings drop constraint if exists settings_start_month_check;
alter table public.settings add constraint settings_start_month_check check (start_month ~ '^p[0-9]{4}(0[1-9]|1[0-2])$');
