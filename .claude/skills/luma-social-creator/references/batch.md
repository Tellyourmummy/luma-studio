# Mode batch — Luma Studio (Vercel + Supabase)

Luma Studio est l'application web de l'équipe (dépôt `luma-studio`). Ses données sont dans Supabase ; tu y accèdes **uniquement** avec l'outil du dépôt `node scripts/studio.mjs` (sortie JSON). Il faut la variable `STUDIO_SUPABASE_URL` ; la clé est ajoutée par l'environnement (network secret), n'en cherche pas.
Tu travailles sans personne : décide seul, ne pose aucune question, note tes choix dans le contenu.

## Données
- `batches` : `{ id, name, month, plan_id, status, item_count }` — status : en_attente → demande → en_cours → termine | partiel.
- `items` : `{ id, batch_id, idx, network: instagram|facebook|tiktok|pinterest, type: post|story|reel|video|pin, format: seul|carrousel, caption, hook, month, date_iso, time, notes, revision, status, … }`
  status : `en_attente` | `a_reprendre` (une demande est dans `revision`) | `en_cours` | `pret` | `visuel_manquant` (l'équipe doit fournir un visuel, voir plus bas) | `erreur`.
  `missing` : visuels à fournir par l'équipe (tableau, voir « Visuels à fournir »).
- `hook` (si présent) = accroche validée dans la stratégie : reprends-la comme titre de couverture, ajuste au besoin. `notes` = consignes prioritaires (sujet imposé, tendance, objectif, pilier). `animated` vrai = contenu destiné à la vidéo.

## Correspondance réseau → format Figma (`post.format` de lumaBuild)
| Réseau | type | Format | Taille | Contenu |
| --- | --- | --- | --- | --- |
| instagram | post seul / carrousel | `post` | 1080×1350 | 1 slide, ou 4 à 6 slides (récit court) |
| instagram | story (carrousel) | `story` | 1080×1920 | 3 écrans (S0x) |
| instagram | reel | `reel` | 1080×1920 | 3 à 5 scènes pensées pour l'animation, pas de flèche swipe ; **zones sûres** : rien d'important au-dessus de y = 250, sous y = 1600 ni à droite de x = 950 |
| facebook | post seul / carrousel (multi-photos) | `post` | 1080×1350 | comme Instagram ; texte des visuels un peu plus explicite (public plus large), CTA vers les commentaires |
| facebook | story (carrousel) | `story` | 1080×1920 | 3 écrans, comme Instagram |
| facebook | reel | `reel` | 1080×1920 | 3 à 5 scènes, comme Instagram (mêmes zones sûres) |
| tiktok | video | `tiktok` | 1080×1920 | 3 à 5 scènes, accroche en 1re scène, **zones sûres** : rien d'important sous y = 1500 ni à droite de x = 940 ni au-dessus de y = 150 ; format meme bienvenu (POV, attentes/réalité, fausse conversation) ; pas de logo en gros |
| pinterest | pin | `pin` | 1000×1500 | 1 épingle (P01–P04) : titre lisible en petit, mots-clés du sujet dans le titre, logo discret |

## Déroulé
1. Lis l'id dans le message (« Batch à traiter : b… »). `node scripts/studio.mjs batch <id>` → batch, contenus, `figma_file_key`.
   Puis `layouts` (modèles validés du labo + leur utilisation récente) et `report --months 2` (ce qui a déjà été beaucoup vu, ce qui marche). Prépare le **plan de variété** du batch (section suivante) avant de créer quoi que ce soit.
2. `batch:set <id>` avec `{"status":"en_cours","started_at":"<ISO>"}`. Garde les contenus `en_attente` / `a_reprendre`, triés par `idx`.
3. Pour chaque contenu, dans l'ordre :
   a. **Réserve-le** : `item:claim <itemId>`. Refus = déjà pris ou terminé : passe au suivant.
   b. **Crée** la créa avec la skill (SKILL.md étapes 2 à 7), au format du tableau, en suivant le plan de variété. Pour un modèle du labo : passe-le dans `SPEC.layouts` (uniquement ceux utilisés par ce post, tels que renvoyés par `layouts`) et remplis ses `fields` dans la slide : `{ recipe:'L004', title:'…', items:['…'] }`. Lis `check` (contrôle de charte) : corrige tout écart avant d'exporter. Page Figma = `item.month` ; section `JJ/MM — Réseau — Type — Sujet` (Réseau en clair : Instagram, Facebook, TikTok, Pinterest) (date_iso) sinon `B<idx> — Réseau — Type — Sujet`. `a_reprendre` : applique `revision` sur la créa existante (sa section est dans `figma_url`), modifie plutôt que tout refaire. Si `revision` demande de corriger la **légende** (ou le titre d'épingle), écris le nouveau texte dans `caption` (ou `pin_title`) à l'étape e, et mets à jour le bloc « Légende » dans Figma ; si elle ne concerne que la légende, garde les visuels tels quels (pas de c ni d, n'envoie pas `slides`). Sans demande explicite, ne touche jamais à `caption`. Lis les `warnings` de lumaBuild (zones de sécurité de chaque format) et corrige avant d'exporter.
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
        "layouts":["L004"], "fingerprint":[ /* slides[].fingerprint renvoyés par lumaBuild, dans l'ordre */ ],
        "slides":[{ "bg":"items/<itemId>/s01-bg.jpg", "fg":"items/<itemId>/s01-fg.png", "w":1080, "h":1350, "blocks":[{"x":0,"y":0,"w":0,"h":0}] }] }
      ```
      Après `pret`, l'équipe valide ou refuse le contenu dans le « Mode validation » du studio ; un refus revient en `a_reprendre` avec son commentaire dans `revision` (« Slide 2 : … » = la slide concernée).
   f. Échec sur un contenu : `lumaExportMode(…,'normal')` si besoin, puis `item:set` `{"status":"erreur","error":"<cause en une phrase>"}` et continue. Crédits Figma AI épuisés : mets la cause exacte (« Crédits Figma AI épuisés ») — pas de secours ChatGPT dans ce mode.
4. Fin : `batch:set` `{"status":"termine"|"partiel","finished_at":"<ISO>"}` (`partiel` seulement s'il reste des erreurs ; un contenu `visuel_manquant` compte comme fait), puis `run:done batch <id> termine` (ou `erreur` + message si rien n'a pu être fait).
5. Récap court en texte (prêts, erreurs, crédits Figma AI utilisés). **N'envoie aucune notification ni message** : l'application se met à jour seule.

## Visuels à fournir (livres, produits, logos…)
Certains visuels ne s'inventent pas : **couverture d'un livre recommandé**, photo d'un produit ou d'un partenaire précis, logo d'une marque, capture d'une app tierce, photo d'une personne réelle. Ne les génère jamais, ne les cherche pas sur le web (pas d'Amazon, pas de Google Images).
1. Construis la créa normalement avec un **emplacement réservé** : bloc `{ type:'image', missing:'Couverture du livre', w, h, radius:8 }` (ou R11 avec `imageMissing:'Couverture du livre', imageW:420, imageH:630, imageRadius:8, imageFit:true`), aux bonnes proportions (couverture ≈ 2:3). `lumaBuild` renvoie `missing:[{ slide, target, label }]` : `target` est le calque à remplir plus tard. Le reste de la slide (titres, textes, autres photos) est fini.
2. Exporte et envoie les calques comme d'habitude (l'aperçu montre l'emplacement vide).
3. `item:set` avec `"status":"visuel_manquant"`, `"error":null` et :
   ```json
   "missing":[{ "id":"v1", "kind":"livre", "label":"Couverture de « Titre du livre »", "slide":2, "target":"<id du calque image dans Figma>",
                "infos":{ "titre":"…", "auteur":"…", "editeur":"…", "annee":"…" },
                "consignes":"Couverture de face, en bonne définition (au moins 1000 px de haut), sans fond ni mise en scène." }]
   ```
   `kind` : livre | produit | logo | capture | photo | autre. Mets dans `infos` tout ce qui aide l'équipe à trouver le bon visuel (pour un livre : titre exact, auteur·rice, éditeur, année). Un contenu peut avoir plusieurs visuels (`v1`, `v2`…).
4. L'équipe dépose le fichier dans le studio : le contenu revient en `a_reprendre` avec `revision` « Intégrer le visuel fourni… » et `missing[].file` rempli. Alors :
   - `node scripts/studio.mjs download <missing[].file> ./out/v1.jpg` ;
   - `upload_assets({ fileKey, count:1, currentPageId:<page du mois> })` puis `curl -s -X POST -F "file=@out/v1.jpg;type=image/jpeg" "<submitUrl>"` → `{ imageHash, placedOnNodeId }` ;
   - `lumaInjectImages([{ targetId:<missing[].target>, sourceId:<placedOnNodeId> }])` (mode FILL ; pour une couverture, passe le calque en FIT si elle serait rognée) ; vérifie avec `get_screenshot` ;
   - réexporte et renvoie les calques, puis `item:set` `{"status":"pret","revision":null,"missing":[…mêmes entrées avec "integrated_at":"<ISO>"]}`.
5. Si le fichier déposé est inutilisable (flou, mauvais livre, trop petit), ne l'intègre pas : remets `"status":"visuel_manquant"`, vide `file` de l'entrée et explique dans `consignes` ce qu'il faut à la place.

## Plan de variété (modèles du labo)
Objectif : une identité reconnaissable sans répétition visible dans la grille. Les « modèles » sont les recettes de base (R/S/P, CUSTOM) **et** les modèles validés du labo (L…).
- **Mix 70 / 20 / 10** sur les contenus du batch : ~70 % modèles éprouvés (les `meilleurs` du rapport ; sans données publiées, les recettes de base et les modèles validés), ~20 % variations (un modèle éprouvé avec un autre fond ou un autre placement de titre), ~10 % nouveautés (modèles validés récemment, `usage.uses` à 0). Avant le lancement (aucune donnée) : utilise chaque modèle validé au moins une fois dans le mois quand le sujet s'y prête.
- **Jamais deux couvertures de même structure d'affilée** sur un même fil (Instagram, Facebook, TikTok, Pinterest, dans l'ordre des dates) : même modèle, ou même fond + même zone de titre = interdit.
- **Aucun modèle au-delà de 20 %** des slides d'un réseau dans le batch ; les modèles `surUtilises` du rapport sont limités à 10 %.
- Un carrousel mélange au moins deux modèles (couverture ≠ intérieur ≠ fin).
- Le sujet passe avant la variété : un modèle ne doit jamais tordre le message. Si aucun modèle ne colle, CUSTOM.
- Note dans `decisions` le choix de modèle quand il n'est pas évident (« L005 avant/après : le sujet est un déclic »).

## Règles
- Un contenu à la fois, de la réservation à l'enregistrement.
- Ne touche qu'aux sections des contenus du batch ; ne supprime rien d'autre dans Figma.
- Les MP4 sont faits par l'équipe dans le studio vidéo de l'app : tu fournis seulement les calques. Des blocs bien séparés (un bloc = un élément qui entre à l'écran) donnent une meilleure animation.
