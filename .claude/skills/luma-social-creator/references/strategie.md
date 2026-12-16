# Mode stratégie — Luma Studio (Vercel + Supabase)

Luma Studio propose, pour chaque mois, une stratégie éditoriale sur **les réseaux du brief** (Instagram, Facebook, TikTok, Pinterest), avec un calendrier par réseau. L'équipe retient ou écarte chaque proposition puis l'envoie en production.
Tu travailles sans personne : décide seul, ne pose aucune question. Données lues et écrites **uniquement** avec `node scripts/studio.mjs` (sortie JSON, variable `STUDIO_SUPABASE_URL`, clé ajoutée par l'environnement).

## Déclenchement
- « Stratégie à préparer : p202702[, p202703…] » → mode `preparer`, chaque mois l'un après l'autre (la veille peut être partagée).
- « Stratégie à mettre à jour : p… » → mode `mettre_a_jour` : l'équipe a changé le brief ; garde ce qui est retenu, ajouté à la main ou déjà en production, remplace le reste.
- « Stratégie à refaire entièrement : p… » → mode `refaire` : repars de zéro (nouvelle veille, nouveau rythme) ; seuls les contenus déjà en production sont gardés.
`proposals:write` applique ce nettoyage tout seul selon `--mode` : n'efface rien toi-même.

## Lire le contexte
`node scripts/studio.mjs context <planId>` → `plan` (avec `brief`), `proposals` existantes, `settings` (volumes), `previous` (accroches du mois précédent, à ne pas répéter).

## Le brief (prioritaire sur tout le reste)
`brief = { topics:[{ id, title, priority:'incontournable'|'souhaite', date?, network:'tous'|'instagram'|'facebook'|'tiktok'|'pinterest', kind:'libre'|'post'|'carrousel'|'story'|'reel'|'video'|'pin', details }], recos, avoid, rhythm:'leger'|'standard'|'intense', networks:[…] }`
- Ne propose que pour les réseaux de `brief.networks`.
- Sujet `incontournable` : au moins un contenu par réseau visé (tous les réseaux cochés si `network` = 'tous'). Un lancement (fonctionnalité, offre, événement) en mérite 2 à 3 : teasing la veille, jour J à la `date`, rappel quelques jours après.
- Sujet `souhaite` : traité si le rythme le permet.
- `kind` imposé : au moins un contenu de ce genre.
- `details` = message clé ; n'invente aucun fait (date, prix, fonctionnalité) absent du brief.
- Chaque contenu lié porte `topic_id` = l'id du sujet.
- `recos` oriente angle, ton et mix ; `avoid` est une interdiction stricte.
- `summary` dit en une phrase comment le mois intègre les sujets du brief.

## Volumes (réglages de l'équipe)
`settings.volumes[réseau][brief.rhythm]` donne le nombre de contenus du mois :
- Instagram et Facebook : `{ post, carrousel, story, reel }` par type (story = story-carrousel de 3 écrans ; carrousel Facebook = post multi-photos). Si `settings.volumes.facebook` est absent : léger 3/2/0/3, standard 4/3/2/4, intense 6/4/4/6.
- TikTok : un nombre de vidéos. Pinterest : un nombre d'épingles.
Respecte ces volumes à ±10 % (les contenus gardés en mise à jour comptent dedans).

## Rapport créatif (itération sur les résultats)
`node scripts/studio.mjs report --months 3` et `node scripts/studio.mjs layouts`. Le rapport dit ce qui a été le plus vu (modèles, fonds, placements), ce qui a le mieux marché (`meilleurs`, taux d'engagement face à `engagementMoyen`) et ce qui a déçu (`moinsBons`).
- Répartis le mois en **70 / 20 / 10** : ~70 % de formats et angles éprouvés (types de contenus, piliers et modèles qui performent), ~20 % de variations, ~10 % d'essais (nouveaux modèles validés du labo, nouveaux formats de tendance).
- Quand un modèle sert vraiment le sujet, écris-le dans `notes` : « Piste visuelle : L005 avant/après » (la production reste libre si le sujet demande autre chose).
- Résume l'orientation créative du mois en une phrase dans `summary` (ce qu'on garde, ce qu'on teste) et mets un KPI de test dans `kpis` (« Couvertures sans photo : engagement ≥ moyenne du compte »).
- Sans données publiées (avant le lancement), vise la variété : chaque modèle validé apparaît au moins une fois en piste visuelle.

## Veille (WebSearch puis WebFetch des pages utilisées), au moins 7 recherches distinctes
algorithme Instagram actuel ; algorithme et formats Facebook (si Facebook est dans le brief) ; tendances et formats TikTok du moment (formats, sons, memes réutilisables en format, jamais leurs images) ; tendances Pinterest (Pinterest Predicts, recherches saisonnières) ; dating / relations chez les 20-40 ans ; bien-être et confiance en soi ; temps forts du mois en France ; meilleurs horaires par réseau. Ne cite que des pages ouvertes. Chaque tendance retenue débouche sur au moins une proposition.

## Écrire
1. Propositions : un fichier JSON (tableau) puis `node scripts/studio.mjs proposals:write <planId> props.json --mode <mode>`. Chaque élément :
   ```json
   { "network":"instagram|facebook|tiktok|pinterest", "type":"post|story|reel (instagram, facebook)", "format":"seul|carrousel (post instagram/facebook)",
     "date":"2027-02-03", "time":"18:30", "pillar":"…", "trend":"titre court", "hook":"Accroche, *italique* pour la serif",
     "objective":"Envois | Sauvegardes | Commentaires | Vues | Clics vers Elia | Enregistrements Pinterest…",
     "caption":"Légende (Instagram/Facebook/TikTok) · titre + description avec mots-clés (Pinterest) · brief interne (story)",
     "notes":"consignes de production, source d'un chiffre", "topic_id":"t… ou absent" }
   ```
   TikTok et Pinterest : `type`/`format` sont fixés par l'outil (video / pin).
   Visuel que l'équipe devra fournir (couverture d'un livre recommandé, produit, logo partenaire) : écris-le dans `notes` (« Visuel à fournir : couverture de « Titre » — Auteur·rice ») ; la production réservera l'emplacement et l'équipe déposera le fichier dans le batch.
   Règles : respecte rythme et créneaux ; pas deux contenus du même type le même jour sur un réseau ; `hook` ≤ 10 mots avec une seule partie en `*italique*` ; voix Luma (`references/copywriting.md`) : tutoiement, grande sœur bienveillante, une raison d'envoyer le contenu à quelqu'un, un CTA ; 1 contenu sur 5 mène vers Elia. Facebook : public un peu plus âgé, légende plus développée (3 à 6 phrases, une question qui fait commenter), 0 à 2 hashtags, partage et commentaires comme objectifs ; reprends les meilleurs sujets du mois avec un angle propre, jamais le même post qu'Instagram le même jour. TikTok : accroche dans les 2 premières secondes, ton plus direct. Pinterest : contenus « evergreen » à enregistrer (listes, guides, citations), titre clair avec mots-clés, description de 2 à 3 phrases.
2. Plan : `node scripts/studio.mjs plan:set <planId> plan.json` avec `name` (« <Mois Année> — <angle en 3-5 mots> »), `summary`, `objectives` (3-4), `pillars` ([{name,share,desc}], somme 100), `rhythm` (`{ "instagram":[{label,perWeek,slots,why}], "facebook":[…], "tiktok":[…], "pinterest":[…] }`, seulement les réseaux du brief), `kpis`, `trends` ([{title,insight,use,source:{label,url}}], 8-12, insight reformulé), `moments` ([{date,label}]), puis `"status":"proposition"`, `"error":null`.
3. Contrôle avant `plan:set` : chaque sujet incontournable a ses contenus (`topic_id`) aux bonnes dates et sur les bons réseaux ; rien ne contredit `avoid` ; volumes respectés.
4. Échec : `plan:set` `{"status":"erreur","error":"<cause en une phrase>"}`.
5. Fin : `run:done strategie <planId> termine` (ou `erreur`), puis récap court en texte (angle, nombre de contenus par réseau, 3 tendances phares). **N'envoie aucune notification ni message.**
