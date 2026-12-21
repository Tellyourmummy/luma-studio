# Recettes de slides — format du SPEC

Chaque slide du tableau `slides` est un objet `{ recipe, ...champs }`. Champs communs facultatifs :
- `fond` : force l'ambiance (`Espresso`, `Caramel`, `Crème`, `Photo`, `Aurore`). Sinon fond par défaut de la recette.
- `label` : suffixe ajouté au nom de la frame.
- `titleSize` : `XXL` (150) · `XL` (128) · `L` (104) · `M` (84) · `S` (64).
- `photoPrompt` : prompt de la photo (si fond Photo). `photoHash` : image déjà présente dans le fichier (réutilisation).
- `overlayLight: true` : voile photo léger (photo déjà sombre).
- `sparkleCorner: true` : étincelle à 30 % en haut à droite (décor, avec parcimonie).

Syntaxe des titres : `"Ligne sans\n*ligne italique*"`. Tout ce qui est entre `*…*` passe en GT Super Display Light Italic. `\n` force un retour à la ligne. Toujours au moins un passage en italique.

Pas de compteur de slides (« 02 / 09 ») : demande explicite d'Arthur.

Ton du texte : automatique — blanc sur Espresso/Caramel/Photo/Aurore, encre #565451 sur Crème.

## Posts & carrousels (1080 × 1350)

| Code | Usage | Fond défaut | Champs |
|---|---|---|---|
| R01 | Couverture photo de carrousel (ou post photo + titre) | Photo | `title`, `overline?`, `photoPrompt` — titre centré bas, flèche swipe |
| R02 | Couverture texte (rubrique récurrente, annonce) | Espresso | `overline?`, `title` (XXL), `body?` — flèche bas droite |
| R03 | Slide numérotée d'une liste (red flags, étapes, conseils) | Photo (ou `fond:'Crème'` pour alterner) | `overline?`, `number` ("01"), `title`, `body?` (Texte L), `photoPrompt`, `sparkleCorner?` (sur Crème) |
| R04 | Étape / palier / module | Crème | `overline` ("ÉTAPE 1"), `title` (M), `tags?` [..], `cards?` |
| R05 | Problème → Analyse + Conseil | Crème | `overline` ("PROBLÈME"), `title`, `cards: [{kind:'Analyse',label,text},{kind:'Conseil',label,text}]` |
| R06 | Chiffre clé — avec `value` : grand chiffre | Caramel | `title` (phrase de contexte, S), `value` ("67"), `suffix` ("%") |
| R06 | Chiffre clé — sans `value` : phrase-manifeste + logo | Espresso | `title` (L), `logo?` (true par défaut) |
| R07 | Citation | Photo | `title` (citation entre “ ”), `author`, `photoPrompt` ou `fond:'Espresso'` |
| R08 | Témoignage | Photo | `title` (“Une vraie / *réussite*”), `body`, `author` ("JULIE, 25 ANS") |
| R09 | Question débat | Crème | `title` (XL), `footer?` (défaut "Donne-nous ta réponse en commentaire") |
| R10 | Carte coach / conseil sur photo | Photo | `overline` (prénom, âge), `title` (M) |
| R11 | Feature produit / capture de l'app | Crème | `overline?`, `title`, `imageHash` ou `imagePrompt`, `imageW`/`imageH`, `body?` |
| R12 | CTA final | Espresso | `overline` ("PRÊTE À DÉCOUVRIR LUMA ?"), `title` (S), `button`, `logo?` (true par défaut) |

Pour R11 avec un écran d'app : `imageW: 380, imageH: 824` (ratio téléphone 393×852), le titre au-dessus tient en `L`. Pour une photo produit : 620 × 640 par défaut.

R04 et R05 acceptent 2 cartes max (600 px puis 640 px, la 2e décalée à droite et chevauchant de 28 px). Labels de carte possibles : Analyse, Conseil, Résumé, Objectif du palier, Le saviez-vous, À retenir.

## Stories (1080 × 1920)

| Code | Usage | Fond défaut | Champs |
|---|---|---|---|
| S01 | Ouverture (1re story) | Aurore | `overline`, `title` (XXL), `body?` — étincelles centrées |
| S02 | Story texte | Espresso (ou Caramel/Crème) | `overline?`, `title` (M), `body?`, `arrow?` (true) |
| S03 | Story photo | Photo (voile léger) | `overline?`, `title` (XL), `body?`, `titleY?` (centre du bloc, défaut 760), `photoPrompt` |
| S04 | CTA / clôture | Espresso | `overline`, `title` (M), `button`, `logo?` |
| S05 | Question / sondage (zone sticker libre y 1100–1500) | Crème | `title` (XL), `body?` |

Zones interdites story : 0–250 px en haut, 1580–1920 px en bas (reel : 0–250 en haut, 1600–1920 en bas et 950–1080 à droite). Arthur ajoute les stickers lui-même dans Instagram : laisse la zone 1100–1500 vide sur S05.

## CUSTOM — pour une nouvelle rubrique

`{ recipe:'CUSTOM', fond:'Crème', elements:[ ... ] }`. Chaque élément est un bloc empilé verticalement :

```js
{ x?, y, w?, anchor:'top'|'bottom'|'center', align:'LEFT'|'CENTER'|'RIGHT', gap?, after?, dy?, blocks:[ ... ] }
```
- `x` absent + `align:'CENTER'` → centré sur la largeur. `after: i, dy: n` → placé n px sous l'élément i (dy négatif = chevauchement).
- Blocs disponibles :
  - `{type:'title', text, size}` · `{type:'text', style:'surtitre'|'texteL'|'texteM'|'texteS'|'label', text, opacity?}`
  - `{type:'numero', text}` · `{type:'chiffre', value, suffix?}`
  - `{type:'tags', items:[...]}` · `{type:'card', kind:'Analyse'|'Conseil', label, text, w?}`
  - `{type:'glass', overline, title}` · `{type:'button', label}` · `{type:'footer', text}`
  - `{type:'bubble', kind:'Envoyée'|'Reçue', text, status?, sender?, maxW?}` — bulle de conversation (envoyée = miel à droite, reçue = blanche à gauche, `sender:'Elia'`). Largeur ajustée au texte (max 640). Mettre l'élément en `align:'RIGHT'` pour une bulle envoyée.
  - `{type:'arrow', w}` (256 post / 406 story) · `{type:'sparkle', kind:'Simple'|'Groupe', w?, opacity?}` · `{type:'logo', w}`
  - `{type:'image', w, h, radius?, prompt? | hash?, fit?}` (renvoyé dans `photos` pour injection) ; `missing:'Couverture du livre'` au lieu de `prompt` = emplacement réservé à un visuel fourni par l'équipe (renvoyé dans `missing`) · `{type:'spacer', h}`
- Marges : x ≥ 72 (post), ≥ 84 (story) ; largeur utile 936 (post), 912 (story), 866 (reel), 856 (TikTok).
- Zones de sécurité : post y entre 120 et 1230 ; story y entre 250 et 1580 ; reel y entre 250 et 1600, x ≤ 950 ; TikTok y entre 150 et 1500, x ≤ 940. Lis les `warnings` de lumaBuild. Un élément purement décoratif qui déborde volontairement (chiffre géant en fond, étincelle) prend `decor:true` : il est ignoré par ce contrôle — jamais pour un texte à lire.

## Séquences type

- **Récit émotionnel** (situation vécue, message de lectrice, sujet sensible) — *séquence privilégiée, 5 slides* : accroche-choc (CUSTOM Photo : un mot ou une phrase très courte en Chiffre/Titre, ex. « Vu. ») → recadrage (R05 : « Ce que tu te dis » / « Ce qui est vrai ») → geste concret (CUSTOM Photo, titre + 1 phrase) → ressource en écho à l'accroche (CUSTOM Crème avec bulles Elia) → interaction + partage + logo (CUSTOM Espresso). Exemple complet : `references/exemple-recit.md`.

- **Carrousel liste** (red flags, signes, conseils) : R01 → R03 × n (photos variées, 1 sur 2 peut passer en R05/R06 pour rythmer) → R12.
- **Carrousel pédagogique** (étapes, module) : R02 ou R01 → R04 × n → R05 → R12.
- **Carrousel chiffres** : R06 (valeur) → R06 (manifeste) → R05 → R12.
- **Post simple** : R01, R06, R07, R08 ou R09 seul.
- **Story-carrousel** : S01 → S02/S03 alternés → S05 (si interaction) → S04.
- **Story isolée** : S03, S02 ou S05.

## Exemple complet

Voir `references/exemple-recit.md` (carrousel « Il me laisse en vu », V2 en 5 slides, validée).


## Facebook
Mêmes formats et recettes qu'Instagram : posts et carrousels (multi-photos) en `format:'post'` 1080 × 1350, stories en `format:'story'` et reels en `format:'reel'` 1080 × 1920. Une créa Facebook n'est pas une copie de celle d'Instagram du même jour : reprends la recette mais change l'accroche et l'ordre des slides. Textes des visuels un peu plus explicites (public plus large et plus âgé), dernière slide qui invite à commenter.

## Reels Instagram et Facebook (1080 × 1920, `format:'reel'`)
Mêmes recettes que les stories (S01–S05, CUSTOM) et mêmes modèles `story` du labo, 3 à 5 scènes. **Zones de sécurité** : l'essentiel au centre (≈ 1080 × 1350) — rien d'important au-dessus de y = 250, sous y = 1600 (légende, mentions ; plus haut encore s'il y a des mentions légales), ni à droite de x = 950 (icônes). Le moteur resserre les blocs à largeur fixe et renvoie des `warnings` si un bloc sort : corrige avant d'exporter. Pas de flèche swipe.

## TikTok (1080 × 1920, `format:'tiktok'`)
Mêmes recettes que les stories (S01–S05, CUSTOM), 3 à 5 scènes. **Zones sûres** (interface TikTok) : rien d'important au-dessus de y = 150, sous y = 1500, ni à droite de x = 940. lumaBuild renvoie des `warnings` si un bloc en sort : corrige avant d'exporter. Accroche lisible dès la 1re scène ; formats memes bienvenus en structure (POV, attentes/réalité, fausse conversation avec le bloc `bubble`), jamais d'images de memes. Pas de flèche swipe, logo petit ou absent.

## Pinterest (1000 × 1500, `format:'pin'`)
| Recette | Usage | Fond | Champs |
| --- | --- | --- | --- |
| P01 | Photo + titre en bas | Photo | `overline?`, `title` (L), `body?`, `photoPrompt` |
| P02 | Liste à enregistrer | Crème | `overline?`, `title` (M), `items` (3 à 6 phrases courtes), logo en bas |
| P03 | Citation | Espresso | `title` (M), `author?`, logo centré en bas |
| P04 | Guide illustré | Crème | `overline?`, `title` (M), image (`imagePrompt`, `imageH?` 760), `body?` |
Marges x ≥ 64, largeur utile 872. Le titre doit rester lisible en vignette (≈ 236 px de large dans le fil) : 8 mots maximum, mots-clés du sujet dedans. Une seule épingle par contenu.
