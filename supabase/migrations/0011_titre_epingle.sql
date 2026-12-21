-- Luma Studio — Légende modifiable en production + titre d'épingle Pinterest
-- À coller dans Supabase → SQL Editor → Run. Peut être relancé sans risque.
--
-- pin_title : titre de l'épingle envoyé à Pinterest (via Buffer). Vide = l'accroche du visuel, comme avant.
-- La légende (caption) reste la description de l'épingle. Colonnes ajoutées seulement : la version en ligne les ignore.
alter table public.items add column if not exists pin_title text;
alter table public.proposals add column if not exists pin_title text;
