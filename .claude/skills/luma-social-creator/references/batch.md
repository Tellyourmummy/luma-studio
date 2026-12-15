# Mode batch — Luma Studio (Vercel + Supabase)

Luma Studio est l'application web de l'équipe (dépôt `luma-studio`). Ses données sont dans Supabase ; tu y accèdes **uniquement** avec l'outil du dépôt `node scripts/studio.mjs` (sortie JSON). Il faut la variable `STUDIO_SUPABASE_URL` ; la clé est ajoutée par l'environnement (network secret), n'en cherche pas.
Tu travailles sans personne : décide seul, ne pose aucune question, note tes choix dans le contenu.

## Données
- `batches` : `{ id, name, month, plan_id, status, item_count }` — status : en_attente → demande → en_cours → termine | partiel.
- `items` : `{ id, batch_id, idx, network: instagram|facebook|tiktok|pinterest, type: post|story|reel|video|pin, format: seul|carrousel, caption, hook, month, date_iso, time, notes, revision, status, … }`
  status : `en_attente` | `a_reprendre` (une demande est dans `revision`) | `en_cours` | `pret` | `erreur`.
- `hook` (si présent) = accroche validée dans la stratégie : reprends-la comme titre de couverture, ajuste au besoin. `notes` = consignes prioritaires (sujet imposé, tendance, objectif, pilier). `animated` vrai = contenu destiné à la vidéo.

## Correspondance réseau → format Figma (`post.format` de lumaBuild)
| Réseau | type | Format | Taille | Contenu |
| --- | --- | --- | --- | --- |
| instagram | post seul / carrousel | `post` | 1080×1350 | 1 slide, ou 4 à 6 slides (récit court) |
| instagram | story (carrousel) | `story` | 1080×1920 | 3 écrans (S0x) |
| instagram | reel | `story` | 1080×1920 | 3 à 5 scènes pensées pour l'animation, pas de flèche swipe |
| facebook | post seul / carrousel (multi-photos) | `post` | 1080×1350 | comme Instagram ; texte des visuels un peu plus explicite (public plus large), CTA vers les commentaires |
| facebook | story (carrousel) | `story` | 1080×1920 | 3 écrans, comme Instagram |
| facebook | reel | `story` | 1080×1920 | 3 à 5 scènes, comme Instagram ; garder le bas de l'écran (sous y = 1600) sans texte important |
| tiktok | video | `tiktok` | 1080×1920 | 3 à 5 scènes, accroche en 1re scène, **zones sûres** : rien d'important sous y = 1500 ni à droite de x = 940 ni au-dessus de y = 150 ; format meme bienvenu (POV, attentes/réalité, fausse conversation) ; pas de logo en gros |
| pinterest | pin | `pin` | 1000×1500 | 1 épingle (P01–P04) : titre lisible en petit, mots-clés du sujet dans le titre, logo discret |

## Déroulé
1. Lis l'id dans le message (« Batch à traiter : b… »). `node scripts/studio.mjs batch <id>` → batch, contenus, `figma_file_key`.
2. `batch:set <id>` avec `{"status":"en_cours","started_at":"<ISO>"}`. Garde les contenus `en_attente` / `a_reprendre`, triés par `idx`.
3. Pour chaque contenu, dans l'ordre :
   a. **Réserve-le** : `item:claim <itemId>`. Refus = déjà pris ou terminé : passe au suivant.
   b. **Crée** la créa avec la skill (SKILL.md étapes 2 à 7), au format du tableau. Page Figma = `item.month` ; section `JJ/MM — Réseau — Type — Sujet` (Réseau en clair : Instagram, Facebook, TikTok, Pinterest) (date_iso) sinon `B<idx> — Réseau — Type — Sujet`. `a_reprendre` : applique `revision` sur la créa existante (sa section est dans `figma_url`), modifie plutôt que tout refaire. Lis les `warnings` de lumaBuild (zones sûres TikTok) et corrige avant d'exporter.
   c. **Exporte** les calques (fichiers dans un dossier de travail, ex. `./out/`) :
      1. `use_figma` : `lumaExportPlan(sectionId)` → pour chaque slide `frameId`, `fondId`, `w`, `h`, `blocks`.
      2. Fond : `download_assets(nodeId=fondId, png, échelle 1)` → `curl` → JPEG qualité 90 → `<itemId>-sNN-bg.jpg`.
      3. `lumaExportMode(sectionId,'white')` → `download_assets(frameId)` de chaque slide → `sNN-white.png`.
      4. `lumaExportMode(sectionId,'black')` → `download_assets(frameId)` → `sNN-black.png`.
      5. `lumaExportMode(sectionId,'normal')` — **toujours**, même après une erreur.
      6. `python3 .claude/skills/luma-social-creator/scripts/matte.py sNN-white.png sNN-black.png <itemId>-sNN-fg.png`.
      7. Contrôle : recompose fond + premier plan sur une slide et compare à `get_screenshot` de la frame.
   d. **Envoie** chaque fichier : `upload <fichier> items/<itemId>/sNN-bg.jpg` et `items/<itemId>/sNN-fg.png`.
   e. **Enregistre** : `item:set <itemId> fichier.json` avec
      ```json
      { "status":"pret", "error":null, "revision":null,
        "figma_url":"https://www.figma.com/design/<figma_file_key>/LUMA?node-id=<id de section, - au lieu de :>",
        "figma_page_url":"https://www.figma.com/design/<figma_file_key>/LUMA?node-id=<id de page>",
        "rubrique":"<rubrique>", "decisions":["<choix 1>","<choix 2>"],
        "slides":[{ "bg":"items/<itemId>/s01-bg.jpg", "fg":"items/<itemId>/s01-fg.png", "w":1080, "h":1350, "blocks":[{"x":0,"y":0,"w":0,"h":0}] }] }
      ```
   f. Échec sur un contenu : `lumaExportMode(…,'normal')` si besoin, puis `item:set` `{"status":"erreur","error":"<cause en une phrase>"}` et continue. Crédits Figma AI épuisés : mets la cause exacte (« Crédits Figma AI épuisés ») — pas de secours ChatGPT dans ce mode.
4. Fin : `batch:set` `{"status":"termine"|"partiel","finished_at":"<ISO>"}`, puis `run:done batch <id> termine` (ou `erreur` + message si rien n'a pu être fait).
5. Récap court en texte (prêts, erreurs, crédits Figma AI utilisés). **N'envoie aucune notification ni message** : l'application se met à jour seule.

## Règles
- Un contenu à la fois, de la réservation à l'enregistrement.
- Ne touche qu'aux sections des contenus du batch ; ne supprime rien d'autre dans Figma.
- Les MP4 sont faits par l'équipe dans le studio vidéo de l'app : tu fournis seulement les calques. Des blocs bien séparés (un bloc = un élément qui entre à l'écran) donnent une meilleure animation.
