# Design system Luma Social — repères techniques

Fichier : LUMA - Réseaux Sociaux (`tfrcIclPM872eW8MS7XWWp`), page **🧬 Design System — Social** (`7015:9`).
Tous ces identifiants sont déjà dans `scripts/engine.js` ; cette fiche sert à comprendre et à dépanner.

## Variables (collection « Luma Social »)
Primitives (cachées) : espresso #301501 · espresso-voile #241A12 · caramel-clair #BB915B · caramel #A67029 · miel #FBB355 · orange #FF9D1E · abricot #FFCC8A · creme #FFF7EC · encre #565451 · blanc #FFFFFF.
Sémantiques : `texte/sur-sombre` (`VariableID:7015:24`), `texte/sur-clair` (`VariableID:7015:25`), `fond/*`, `trait/*`.
Mesures : marge/post 72 · marge/story 84 · zone-sure/story-haut 250 · zone-sure/story-bas 340 · rayon/carte 20 · rayon/pilule 999.

## Zones de sécurité (`LUMA.safe` dans `engine.js`)
Bandes à laisser libres de tout texte, logo, bouton ou info clé : sinon masqués par l'interface (pseudo, légende, boutons, barre de réponse) ou rognés dans la grille. Le fond et la photo peuvent y déborder. Valeurs en px depuis chaque bord.

| Format | Taille | Haut | Bas | Gauche | Droite | Pourquoi |
|---|---|---|---|---|---|---|
| `post` (post, carrousel) | 1080×1350 | 120 | 120 | 40 (texte : 72) | 40 (texte : 72) | grille recadrée en 3:4 (≈ 34 px rognés par côté) |
| `story` | 1080×1920 | 250 | 340 | 84 | 84 | pseudo / en-tête, zone de réponse et CTA |
| `reel` (Instagram, Facebook) | 1080×1920 | 250 | 320 | 84 | 130 | légende, mentions et colonne d'icônes à droite |
| `tiktok` | 1080×1920 | 150 | 420 | 84 | 140 | légende, boutons, avatar |
| `pin` | 1000×1500 | 64 | 64 | 64 | 64 | marges de l'épingle |

`lumaBuild` renvoie un `warning` par bloc qui entre dans une zone (« hors zone de sécurité … — bas (80 px du bord < 120) »). En `reel` et `tiktok`, il resserre tout seul les blocs à largeur fixe pour libérer la droite. Les éléments nommés « Décor » (étincelle de coin) sont ignorés.

Photo de profil (320×320 conseillés) : recadrage en cercle — visage centré, aucun texte ni bordure fine.

## Styles
- Fonds / overlays / cartes : « Luma Social/Fond/Espresso | Caramel | Crème », « Overlay/Photo », « Overlay/Photo légère », « Carte/Neutre | Accent | Verre ».
- Texte : « Luma Social/Titre XXL…S / Sans | Italique » (150 · 128 · 104 · 84 · 64), « Chiffre » (520), « Numéro » (150), « Texte L | M | S » (44 · 38 · 34), « Surtitre » (28), « Label carte » (26), « Bouton » (26), « Tag » (24). Échelle relevée le 09/12/2026 pour la lisibilité mobile.
- Polices : DM Sans (ExtraLight, Regular, SemiBold, Bold) et GT Super Display (Light Italic).

## Composants (section « Composants »)
| Composant | ID | Variantes / propriétés |
|---|---|---|
| Fond | 7017:59 | Format = Post 4:5 / Story 9:16 × Ambiance = Espresso, Caramel, Crème, Photo, Aurore. Photo : calques « Photo » (image) + « Overlay » |
| Flèche swipe | 7016:20 | Fond = Sombre / Clair |
| Étincelle | 7016:37 | Type = Simple / Groupe × Fond = Sombre / Clair |
| Tag | 7016:42 | Fond = Clair / Sombre · texte « Libellé » |
| Bouton CTA | 7016:51 | Style = Verre (sur sombre) / Plein (sur clair) · texte « Libellé » |
| Pied de slide | 7016:64 | Fond = Clair / Sombre · texte « Texte » |
| Titre | 7017:27 | Alignement × Fond · « Surtitre », « Afficher surtitre » (non utilisé par le moteur, pour édition manuelle) |
| Carte note | 7017:34 | Type = Analyse / Conseil · « Label », « Texte » |
| Carte verre | 7017:35 | 580 px · « Surtitre » + calque texte « Titre » (styles mixtes) |
| Bulle message | 7025:39 | Type = Envoyée / Reçue × Fond = Sombre / Clair · « Message », « Statut », « Expéditeur », « Afficher statut », « Afficher expéditeur » |
| Logo (existant) | 186:5558 | « Property 1=Default » (sur fond sombre) / « Property 1=Dark » (sur fond clair) |

## Dépannage
- « Variante introuvable » → un composant a été renommé sur la page DS : relis les noms avec un `use_figma` en lecture et corrige `LUMA.sets` / les noms de variantes dans `engine.js`.
- Police non chargée → vérifie que DM Sans et GT Super Display sont disponibles (`figma.listAvailableFontsAsync`).
- Texte blanc sur Crème → la slide a `fond:'Crème'` mais une recette sombre forcée par un bloc `tone` : retire le `tone`.
