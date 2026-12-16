# Images : génération, secours ChatGPT, captures de l'app

## A. Voie normale — génération Figma (testée)
1. `lumaBuild` renvoie `photos: [{ slide, targetId, prompt, w, h }]`. `targetId` est le calque « Photo » de l'instance Fond (id du type `I7021:12;7017:49`) ou un bloc image.
2. Pour chaque photo : `generate_image({ fileKey:'tfrcIclPM872eW8MS7XWWp', prompt, width:w, height:h })` **sans nodeId** (les sous-calques d'instance ne sont pas acceptés). L'outil crée une frame image sur la page courante et renvoie son `nodeId`. Regarde la vignette renvoyée : si elle ne respecte pas la DA, régénère avant d'injecter.
3. Un seul `use_figma` avec la fonction `lumaInjectImages` (fin de `scripts/engine.js`) :
   ```js
   return await lumaInjectImages([{ targetId:'I7021:12;7017:49', sourceId:'7021:130' }, ...]);
   ```
   La fonction copie l'`imageHash` dans le calque cible (mode FILL) et supprime la frame source. Garde les `hash` renvoyés (utiles pour reconstruire un post sans regénérer).
4. Modèle par défaut (`gpt-image-2.5-flare`) : bon rendu DA. Chaque image consomme des crédits Figma AI → à signaler dans le récap.

## B. Secours — ChatGPT dans le navigateur (si crédits Figma AI épuisés ou outil indisponible)
Arthur a donné son accord pour ce basculement. Charge la skill du navigateur intégré (built-in browser) avant la première action.
1. Ouvre https://chatgpt.com dans le navigateur intégré (session d'Arthur). S'il n'est pas connecté, demande-lui de se connecter, puis continue.
2. Nouvelle conversation. Envoie : « Génère une image photo réaliste, format vertical [4:5 | 9:16], sans aucun texte : » + le prompt anglais. Une image par message.
3. Attends la fin de génération. Vérifie visuellement l'image (DA, pas de texte, mains).
4. Récupère l'image vers Figma, dans cet ordre de préférence :
   a. **Depuis la page** : `upload_assets({ fileKey, count:1, nodeIds:[<id du calque Photo si c'est un nœud simple>] })` ou sans nodeIds → obtiens `submitUrl`. Puis, dans la page ChatGPT, via l'outil JavaScript du navigateur : récupère l'`src` de la dernière image générée, `fetch` → `blob`, et `POST` en `FormData` (champ `file`) vers `submitUrl`. La réponse JSON contient `imageHash` et `placedOnNodeId`.
   b. **Si le POST est bloqué (CORS)** : clique « Télécharger » sur l'image ; le fichier arrive dans les Téléchargements d'Arthur. Demande l'accès au dossier Téléchargements (`device_request_folder_access`, une fois), `device_stage_files` pour le copier dans l'espace de travail, puis depuis le shell : `curl -s -X POST -F "file=@image.png;type=image/png" "<submitUrl>"` (le domaine Figma est joignable depuis l'espace de travail ; chatgpt.com ne l'est pas).
5. Injecte : si l'upload a créé une frame (`placedOnNodeId`), utilise `lumaInjectImages` avec `sourceId = placedOnNodeId` ; si tu as directement le hash, passe-le en `photoHash` à une reconstruction ou fais `tgt.fills = [{type:'IMAGE', imageHash, scaleMode:'FILL'}]`.
6. Mentionne dans le récap quelles images viennent de ChatGPT.
Les URL d'upload sont à usage unique et expirent après 10 minutes : demande-les juste avant l'envoi.

## C. Captures d'écrans de l'app (R11) — testée
Fichier source : LUMA - Maquettes & Outils (`ofIS3NOaihnf20tmZywJoK`). Écrans mobiles 393 × 852 : page « 📲 Écrans application » (4608:3686 — splash, welcome tour, connexion) et pages « 🛠️ Maquettes - INTERFACE » (FR : 15:105). Repère l'écran pertinent avec `get_metadata` / `get_screenshot`.

1. **Si le contenu doit être adapté au post** (texte d'un message d'Elia, nom d'un module, prénom…) : dans le fichier Maquettes, duplique l'écran sur une page temporaire « 🧪 Captures skill (temp) » (crée-la si absente), modifie uniquement les textes de la copie (police chargée avant édition), exporte la copie, puis **supprime la copie et la page temporaire** une fois l'import fait. Ne modifie jamais l'écran original.
2. Export : `download_assets({ fileKey:'ofIS3NOaihnf20tmZywJoK', nodeId, defaultFormat:'png', defaultScale:3 })` → `curl -f -L -o ecran.png "<export.url>"` dans l'espace de travail.
3. Import : `upload_assets({ fileKey:'tfrcIclPM872eW8MS7XWWp', count:1, currentPageId:<page du mois> })` → `curl -s -X POST -F "file=@ecran.png;type=image/png" "<submitUrl>"` → réponse `{ imageHash, placedOnNodeId }`.
4. Utilise `imageHash` dans la slide : `{ recipe:'R11', title:'…', imageHash:'<hash>', imageW:380, imageH:824 }` puis supprime la frame `placedOnNodeId` (ou utilise `lumaInjectImages` si la slide existe déjà).
5. Pour un écran dans un téléphone, garde le ratio 393:852 et un rayon de 44.

## D. Visuels fournis par l'équipe (livres, produits, logos)
Jamais générés ni cherchés sur le web : la créa garde un emplacement réservé et le contenu passe en `visuel_manquant` (procédure complète dans `references/batch.md`, « Visuels à fournir »). Le fichier déposé se récupère avec `node scripts/studio.mjs download <chemin> <fichier>` puis s'importe comme en C (upload_assets → lumaInjectImages).
