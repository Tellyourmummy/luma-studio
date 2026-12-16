-- Luma Studio — Tableau Pinterest choisi par Claude, épingle par épingle
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
--
-- items.pin_board = { id, name, by: 'claude' | 'equipe', reason } : tableau de l'épingle.
-- Choisi par Claude d'après le contenu (à la planification, ou en avance depuis Publication),
-- modifiable à la main par l'équipe.
alter table public.items add column if not exists pin_board jsonb;
