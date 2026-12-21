# Mode labo — inventer de nouveaux modèles à la charte

Déclenché par « Labo à préparer : run-00N » (routine « Production », bouton « Lancer un run » de la page Labo, ou run automatique du mois).
Personne ne surveille : décide seul, ne pose aucune question. **Aucune photo générée** dans ce mode (crédits Figma AI préservés) : les calques Photo gardent l'image de démonstration du composant.

But : élargir le vocabulaire visuel de Luma **sans perdre l'ADN**. Un modèle est une mise en page décrite en données (lue par `scripts/engine.js`), avec des champs à remplir. Il n'entre dans les créations qu'une fois validé par l'équipe dans la page Labo.

## 1. Lire le contexte
```
node scripts/studio.mjs lab:context run-00N
node scripts/studio.mjs lab:run:set run-00N run.json      # {"status":"en_cours","started_at":"<ISO>"}
```
`lab:context` renvoie :
- `run.notes` : ce que l'équipe veut explorer → **prioritaire**. `run.count` : nombre de modèles à livrer.
- `layouts` : tous les modèles existants (validés, proposés, refusés, retirés) avec `feedback`. Relis chaque commentaire : un refus dit ce qu'il ne faut plus faire, un commentaire sur un validé dit comment le décliner.
- `report` : rapport créatif des 3 derniers mois — modèles et recettes les plus utilisés (`modeles`, `surUtilises`), répartition des fonds et des placements de titre, `meilleurs` / `moinsBons` (taux d'engagement des posts publiés, moyenne du compte `engagementMoyen`).
- `nextCode` : premier code libre (L0xx).

Lis aussi `references/design-system.md`, `references/recettes.md` (blocs disponibles) et `references/copywriting.md`.

## 2. Choisir quoi inventer
Répartis `run.count` modèles ainsi (après les notes de l'équipe, qui priment) :
- **~60 % exploiter** : déclinaisons de ce qui marche (les `meilleurs` du rapport, les modèles validés commentés positivement) avec une vraie différence de structure (autre placement du titre, autre fond, autre rythme de lecture).
- **~40 % explorer** : des structures absentes du catalogue — repère dans le rapport ce qui est sur-représenté (fond, titre toujours en haut, alignement gauche…) et prends le contre-pied.
- Couvre les formats des réseaux actifs, en priorité ceux qui ont le moins de modèles (post, story, tiktok, pin) et les rôles qui manquent (couverture, slide intérieure, slide de fin, visuel seul).
- Jamais un modèle qui ressemble à un refusé, ni une copie d'un modèle existant avec seulement une autre couleur.

Sans données publiées (avant le lancement), raisonne sur la variété : chaque modèle doit être reconnaissable au premier coup d'œil dans la grille.

## 3. ADN Luma (non négociable)
- Uniquement les blocs du moteur, les styles de texte « Luma Social/… » (`title` XXL→S, `texteL/M/S`, `surtitre`, `label`, `numero`, `chiffre`) et les couleurs de `LUMA.palette` (`espresso, voile, caramelClair, caramel, miel, orange, abricot, creme, encre, blanc`). Jamais de noir pur, jamais de gras dans les titres.
- Titres avec une partie émotionnelle en `*italique*` ; une idée par slide ; ≤ 12 mots de titre, ≤ 25 mots de texte.
- Marges texte : 72 px (post), 84 px (story/tiktok), 64 px (pin). Texte ≥ 24 px. Zones de sécurité (rien d'important dedans) : post 120 px en haut et en bas ; story 250 en haut, 340 en bas ; TikTok rien au-dessus de y = 150, sous y = 1500, à droite de x = 940. Un modèle `story` sert aussi aux reels : garde sa droite (x > 950) et son bas (y > 1600) sans info clé.
- Fonds de la charte : `Espresso`, `Caramel`, `Crème`, `Photo`, `Aurore` (+ formes et panneaux de la palette par-dessus).
- Lisible à 450 px de large (téléphone). Respiration : un vide doit avoir une intention.

## 4. Écrire chaque modèle (données)
```js
{ code:'L014', name:'Nom court', format:'post'|'story'|'tiktok'|'pin', role:'couverture'|'interieur'|'fin'|'seul',
  networks:['instagram','facebook'], description:'Une phrase : à quoi il sert, ce qui le distingue.',
  fields:{ title:'titre L', items:'3 à 5 points (≤ 30 caractères)' },      // ce que la production devra remplir
  fond:'Crème', overlayLight?:true,
  els:[ /* éléments comme CUSTOM, avec {{champ}} */ ],
  sample:{ … contenu réaliste Luma … }, stress:{ … le même avec un titre ~40 % plus long … } }
```
Syntaxe des `els` (en plus des blocs de `recettes.md`) :
- `{{champ}}` remplacé par le champ de la slide ; `{{titleSize|L}}` = valeur par défaut ; `if:'champ'` sur un bloc ou un élément = masqué si vide.
- `{ type:'each', of:'items', max:5, block:{ … '{{n}}' '{{item}}' '{{item.texte}}' … } }` répète un bloc.
- Blocs v3 : `{type:'shape', w, h, color, radius?, opacity?, ellipse?}` (aplat, mettre l'élément en `decor:true`), `{type:'line', w, weight, color}` (filet), `{type:'pill', text, color, style?, padX?, padY?}` (pastille).
- Élément : `panel:{color, radius, padX, padY}` (fond coloré derrière le bloc), `row:true` (blocs côte à côte), `tone:'sombre'|'clair'` (couleur du texte forcée), `decor:true`, `after:i, dy` (sous l'élément i), `before:i, dy` (au-dessus de l'élément i, avec `anchor:'bottom'`).

## 5. Dessiner dans Figma
1. `create_session` (fileKey de production), charge la skill `figma-use`.
2. Page **« 🧪 Labo — run N »** (N sans zéros) : `lumaBuild` la crée avec `month:'🧪 Labo — run N'`.
3. Pour chaque modèle, un `use_figma` = contenu de `scripts/engine.js` + :
   ```js
   const L = { …le modèle… };
   return await lumaBuild({ month:'🧪 Labo — run N', layouts:[L], post:{ name: L.code + ' — ' + L.name, format: L.format,
     slides:[{ recipe:L.code, label:'démo', ...L.sample }, { recipe:L.code, label:'titre long', ...L.stress }] } });
   ```
4. Lis `check` (contrôle de charte) et `warnings` : **zéro écart** exigé. Sinon corrige le modèle (marges, tailles, superpositions) et relance (même `name` = la section est remplacée).
5. `get_screenshot` de chaque section : texte coupé, chevauchement, vide sans intention, lisibilité à 450 px. Corrige.

## 6. Aperçus et enregistrement
1. Aperçu : `download_assets` de la section (PNG, échelle 0,5), puis JPEG qualité 85, ~1300 px de large → `L014.jpg`, et `node scripts/studio.mjs upload L014.jpg labo/run-00N/L014.jpg`.
2. `lab:propose run-00N modeles.json` — tableau de :
   ```json
   { "code":"L014", "name":"…", "description":"…", "format":"post", "role":"interieur", "networks":["instagram","facebook"],
     "fields":{…}, "spec":{ "fond":"Crème", "els":[…] }, "sample":{…}, "stress":{…},
     "preview_url":"labo/run-00N/L014.jpg",
     "figma_url":"https://www.figma.com/design/<fileKey>/LUMA?node-id=<id de section, - au lieu de :>" }
   ```
   (`overlayLight: true` va dans `spec` si besoin.) Relancer `lab:propose` avec les mêmes codes met à jour les modèles encore « proposés ».
3. `lab:run:set run-00N fin.json` → `{"status":"a_valider","finished_at":"<ISO>","figma_page_url":"https://www.figma.com/design/<fileKey>/LUMA?node-id=<id de page>","title":"Run N — <intention en 4-6 mots>"}`. L'équipe reçoit l'alerte Slack.
4. `run:done labo run-00N termine`.
5. Échec général : `lab:run:set` `{"status":"erreur","error":"<cause en une phrase>"}` puis `run:done labo run-00N erreur <cause>`.

Récap court en texte : modèles livrés (code, nom, format, intention), ce qui a guidé les choix (notes, rapport, commentaires). **N'envoie aucune notification ni message.**

## Règles
- Ne touche à aucune autre page Figma que celle du run ; ne modifie ni la page Design System ni les composants.
- Ne change jamais le statut d'un modèle existant (validé, refusé, retiré) : c'est la décision de l'équipe.
