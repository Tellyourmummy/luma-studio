# Routine « Évolutions » — procédure

Déclenchée par le studio (page Recommandations). Le texte reçu dit quoi faire :
- « Évolution à coder : eNNN » — nouvelle demande ;
- « Évolution à reprendre : eNNN » — réponse à tes questions ou retouches demandées après test ;
- « Retour à une version : eNNN » — revenir à une version précédente.

Personne ne surveille : ne pose pas de question dans la conversation. Les questions passent par le studio (étape 3). Lis `CLAUDE.md` avant de coder.

## 1. Lire la demande
```
node scripts/studio.mjs evol eNNN
```
`request` = la demande d'origine ; `messages` = le fil (réponses de l'équipe, retouches demandées, tes messages précédents) ; `branch`, `pr_number` si la demande a déjà été travaillée ; `kind` : fonctionnalite | skill | correction | retour | autre.
Puis `evol:set eNNN f.json` avec `{"status":"en_cours","started_at":"<ISO>","error":null}`.

## 2. Comprendre
Reformule pour toi le besoin réel : qui l'utilise, sur quelle page, ce qui doit changer. Regarde le code concerné. Une demande « skill » touche la skill des créations (`.claude/skills/luma-social-creator` : procédures, moteur, rubriques) ; une demande « fonctionnalité » touche l'application (et parfois la skill ou `scripts/studio.mjs`).

## 3. Si c'est vraiment ambigu ou risqué
Seulement si plusieurs lectures donneraient des résultats très différents, ou si la demande supprimerait des données ou casserait un usage existant : écris 1 à 3 questions courtes (avec ta proposition par défaut) dans un fichier, `evol:message eNNN questions.txt`, puis `evol:set` `{"status":"a_preciser"}` et `run:done evolution eNNN termine`. Arrête-toi là. Sinon, décide toi-même de la solution la plus raisonnable et explique-la dans le résumé.

## 4. Coder
1. Branche : `claude/evol-eNNN` (créée depuis `main`, ou reprise si `branch` existe déjà : `git fetch origin && git checkout claude/evol-eNNN`, puis `git merge origin/main` si `main` a bougé).
2. Fais le changement le plus simple qui répond au besoin, dans le style du code existant (`CLAUDE.md`). Textes de l'interface en français.
3. Base de données : nouveau fichier `supabase/migrations/NNNN_nom.sql` (numéro suivant), idempotent et additif. Le studio en ligne tourne sur la même base pendant le test : la migration ne doit rien casser pour la version en ligne.
4. Vérifie : `npm ci`, `npx tsc --noEmit`, `npx next build` (variables factices de `CLAUDE.md`), `node --check` des scripts modifiés. Corrige jusqu'à ce que tout passe.
5. Commit clair en français, `git push -u origin claude/evol-eNNN`.
6. Pull request (si elle n'existe pas encore) via l'API REST :
   `gh api repos/<owner>/<repo>/pulls -f title='<titre court> (eNNN)' -f head='claude/evol-eNNN' -f base='main' -f body='<résumé>'` (dépôt : `git remote get-url origin`). Garde `number`, `html_url` et `head.sha`.

## 5. Rendre la main
`evol:set eNNN f.json` avec :
```json
{ "status":"a_valider", "title":"<titre court, 3 à 8 mots>", "branch":"claude/evol-eNNN",
  "pr_number":12, "pr_url":"https://github.com/…/pull/12", "head_sha":"<sha>", "ready_at":"<ISO>",
  "summary":"<ce qui change pour l'équipe, en 3 à 8 puces simples, sans jargon ; décisions prises ; limites>",
  "test_steps":"<liste numérotée : où cliquer et quoi vérifier dans la version de test>",
  "migration":"supabase/migrations/NNNN_nom.sql ou null" }
```
Puis `run:done evolution eNNN termine` et un récap court en texte. **Ne fusionne jamais** : la mise en ligne se fait dans le studio après test.

## Retour à une version
La demande (`request`) indique la version visée et les pull requests à annuler.
1. Branche `claude/retour-eNNN` depuis `main`.
2. Pour chaque PR à annuler, de la plus récente à la plus ancienne : retrouve son commit de fusion (`git log --first-parent main --oneline`, message « Merge pull request #N ») et `git revert -m 1 --no-edit <sha>`. Résous les conflits en gardant l'état de la version visée.
3. Base de données : n'écris pas de migration qui supprime des colonnes ou des tables (les données restent, la version visée les ignore). Si la version visée a besoin qu'une contrainte soit rétablie, écris une migration idempotente.
4. Vérifications, push, PR « Retour à la version vN (eNNN) », puis étape 5 (summary = ce qui disparaît pour l'équipe).

## Échec
`evol:set` `{"status":"erreur","error":"<cause en une phrase compréhensible>"}` puis `run:done evolution eNNN erreur <cause>`.
