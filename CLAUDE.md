# Luma Studio — repères pour Claude

Back-office réseaux sociaux de Luma (Next.js 16 App Router + React 19 + Supabase + Vercel). Toute l'interface est en **français** (tutoiement, phrases courtes, pas de jargon technique pour l'équipe).

- Routine « Production » (créations, stratégie, labo) : suis `ROUTINE.md` et la skill `.claude/skills/luma-social-creator`. Ne modifie pas le code.
- Routine « Évolutions » (recommandations de l'équipe) : suis `docs/evolutions.md`.

## Organisation
- `app/(app)/…` pages du studio (composants client, données en temps réel avec `useLive` de `lib/hooks.ts`) ; `app/api/…` routes serveur.
- `lib/server/*` code serveur uniquement (`import 'server-only'`) ; `lib/types.ts` types des tables ; `lib/constants.ts` libellés et constantes.
- `components/ui.tsx` briques d'interface (Bar, Dialog, Kpi, Seg, Status, ConfirmButton, useToast…) ; styles dans `app/globals.css` (variables `--ink`, `--line`, `--warn`…, classes `panel`, `ptitle`, `pbody`, `kpis`, `acts`, `note`, `chip`, `st`). Réutilise-les plutôt que d'ajouter du style.
- `supabase/migrations/NNNN_nom.sql` : migrations collées à la main par l'équipe dans Supabase → SQL Editor. Toujours **idempotentes** (`if not exists`, `drop … if exists` puis `create`), **additives** (pas de suppression ni de renommage de colonne utilisée par la version en ligne), RLS « membres » sur chaque nouvelle table, `touch_updated_at`, ajout à `supabase_realtime` si l'interface l'écoute.
- `scripts/studio.mjs` : CLI sans dépendance utilisée par les routines (données Supabase).
- `.claude/skills/luma-social-creator` : skill des créations (moteur Figma `scripts/engine.js`, références de procédure).

## Règles
- Pas de nouvelle dépendance npm sans nécessité réelle.
- Secrets uniquement côté serveur (variables Vercel) ; jamais dans le code ni dans le navigateur.
- Accessibilité : vrais boutons/labels, textes alternatifs, focus visible.
- Vérifications avant de pousser : `npx tsc --noEmit`, `npx next build` (avec `NEXT_PUBLIC_SUPABASE_URL=https://exemple.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=x`), `node --check scripts/studio.mjs` et `node --check` sur les scripts de la skill modifiés.
- Une pull request par demande ; ne jamais pousser sur `main` ni fusionner soi-même.
