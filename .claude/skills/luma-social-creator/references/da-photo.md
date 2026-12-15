# Direction artistique photo Luma

Planche de référence : page 🧬 Design System — Social, planche « 05 — Direction artistique photo » (8 photos de référence).

## L'image Luma en une phrase
Un magazine lifestyle tourné à l'argentique : des femmes réelles saisies dans un moment intime, une lumière naturelle dorée, une palette terre. Elle doit donner envie de se confier, pas de vendre.

## Piliers
- **Sujets** : femmes de 22 à 45 ans, origines variées (européenne, maghrébine, africaine, asiatique, métisse, latine), beauté naturelle (peau texturée, taches de rousseur, maquillage léger), cheveux au naturel (boucles, carré, chignon flou). Bijoux dorés discrets. Hommes uniquement en second rôle (sujet relationnel) : de dos, tête baissée, visage partiellement hors champ.
- **Émotions** : introspection (regard baissé, yeux fermés, profil, main sur la nuque, regard par la fenêtre) OU joie franche (grand sourire, rire, tête en arrière). Sujets graves → introspection. Sujets d'élan (CTA, réussite, témoignage) → joie.
- **Cadrages** : portrait serré visage/épaules · gros plan de détail (mains, bague, nuque, épaule) · plan mi-corps en situation (métro, café, canapé, lit, laptop) · nature morte (livre ouvert, mug, drap de lin, plante) pour citations et sujets sans visage.
- **Lumière** : naturelle, chaude, fin d'après-midi, rayon de soleil en diagonale, ombres douces, clair-obscur. Jamais de flash, de néon, de lumière froide.
- **Couleurs & matières** : brun, caramel, beige, crème, olive, ocre ; peaux dorées ; maille, lin, coton dans des neutres. Un accent coloré possible (orange, rose) sur un portrait joyeux.
- **Rendu** : argentique 35 mm type Portra 400, grain fin, légère désaturation, faible profondeur de champ.
- **À éviter** : fond studio blanc, sourire publicitaire face caméra, peau lissée, saturation, couleurs froides, poses sexualisées, texte/logo dans l'image, mains déformées, luxe ostentatoire.

## Gabarit de prompt (anglais)

```
Editorial lifestyle photograph of [SUJET], [ÉMOTION / ACTION], [CADRAGE], [DÉCOR]. Warm natural late-afternoon light, soft directional shadows, a beam of sunlight on a textured wall. Earthy palette of espresso brown, caramel, beige, cream and muted olive, golden skin tones, natural fabrics (knit, linen, cotton). Shot on 35mm film, Kodak Portra 400 look, fine grain, slightly desaturated, shallow depth of field, soft bokeh. Authentic, intimate, natural skin texture with visible pores, minimal makeup. Calm, uncluttered negative space [ZONE TEXTE] for typography. No text, no logo, no watermark, no studio background, no cold light. [FORMAT].
```

| Variable | Exemples |
|---|---|
| [SUJET] | "a woman in her early 30s with dark wavy shoulder-length hair and olive skin" · "a Black woman in her late 20s with short natural curls and gold hoop earrings" · "an East Asian woman in her mid 20s with a sleek bob" |
| [ÉMOTION / ACTION] | "looking down at her phone with a pensive, slightly hurt expression" · "eyes closed, gently touching the back of her neck" · "laughing with her head tilted back" |
| [CADRAGE] | "tight portrait from the chest up" · "close-up detail of her hands" · "medium shot" · "still life, no people" |
| [DÉCOR] | "sitting by a window in a minimalist cream apartment" · "on a blurred metro platform" · "in a café by the window" · "on linen sheets in a sunlit bedroom" |
| [ZONE TEXTE] | selon la recette, voir ci-dessous |
| [FORMAT] | "Vertical 4:5 composition" (post) · "Vertical 9:16 composition" (story) |

Ajoute "subject placed in the upper two-thirds of the frame" (ou "on the right side", etc.) pour que le sujet ne passe pas sous le texte.

## Zone texte par recette
| Recette | Zone calme à demander | Placement du sujet |
|---|---|---|
| R01 couverture | "in the lower third" | haut / centre |
| R03 numérotée | "in the lower left" | haut / droite |
| R07 citation | "in the center" | décor seul ou sujet en bord de cadre, nature morte idéale |
| R08 témoignage | "in the upper left and the lower third" | centre-droite |
| R10 carte coach | "in the lower right" | gauche |
| S03 story photo | "in the upper half" | moitié basse |
| R11 image produit | aucune (pas de texte dessus) | centré |

## Règles de variété
- Dans un carrousel, change de femme à chaque slide photo (âge, origine, coiffure) sauf si le récit suit une même personne.
- Alterne les cadrages : pas deux portraits serrés d'affilée ; intercale un détail ou une nature morte.
- Sur un mois, couvre plusieurs origines et âges.

## Variante nuit (attente, insomnie, rumination)
Scène de nuit éclairée par une lampe de chevet ambrée ("warm amber lamp glow, deep soft shadows, intimate late-night mood, no cold blue light"). L'écran du téléphone n'est jamais visible ("the phone screen is not visible to the viewer"). Photo déjà sombre → passer `overlayLight: true` sur la slide (ou appliquer le style « Overlay/Photo légère » au calque Overlay) pour garder le grain et les carnations.

## Cas particuliers
- **Astro** : pas de personne ; "night sky full of stars, deep navy and violet, subtle nebula, faint thin zodiac wheel line art, a few shooting stars".
- **Livre du mois** : la couverture réelle est fournie par Arthur (ou trouvée), jamais générée.
- **Sujet intime/sexualité** : suggestion seulement (mains enlacées, draps, épaule nue cadrée serré), jamais explicite.
- **Hommes** (red flags, relation) : costume ou tenue casual neutre, visage partiellement hors champ, lumière latérale.

## Contrôle après génération
Rejette et régénère si : texte ou lettres dans l'image, mains/doigts déformés, lumière froide, fond studio, sujet sous la zone de texte, rendu plastique. Ajuste le prompt (zone, cadrage) plutôt que de relancer à l'identique.
