# Exemple de référence — carrousel « Il me laisse en vu » (V2 validée, 5 slides)

Brief : carrousel. Légende fournie par Arthur (laissée en vu depuis 4 jours ; on reçoit souvent ce message ; les jours sont longs ; ce qu'on dirait à une petite sœur ; Elia 24h/24 et les Lumies ; commentaire ; partage).

Leçon de la V1 (9 slides, refusée) : elle paraphrasait la légende (chronologie des jours, « petite sœur », 4 conseils) et ajoutait un compteur « 02 / 09 ». Arthur veut des slides qui s'émancipent de la légende, moins nombreuses et plus percutantes, sans compteur.

Décisions de la V2 :
- Accroche-choc d'un mot : « Vu. » en très grand (style Chiffre), photo de nuit, voile léger.
- Une seule slide de valeur : le recadrage « Ce que tu te dis » / « Ce qui est vrai ».
- Un seul geste, formulé en permission : « Tu peux arrêter de l'attendre. »
- Écho : Elia répond « À l'instant » à la même situation → « Ici, on ne te laisse jamais en vu. »
- Fin : question courte + partage complice reformulé + logo (seule slide avec logo).
- Fonds : Photo → Crème → Photo → Crème → Espresso.

```js
return await lumaBuild({ month:'Décembre 2026', post:{ name:'NN — Carrousel — Laissée en vu', format:'post', caption:CAPTION, slides:[
  { recipe:'CUSTOM', fond:'Photo', overlayLight:true, label:'Couverture', photoPrompt:PROMPT_NUIT, elements:[
    { x:58, y:-20, decor:true, blocks:[{ type:'chiffre', value:'Vu.' }] },
    { x:72, w:936, after:0, dy:-70, blocks:[{ type:'title', size:'M', text:'Il y a 4 jours.\n*Et toujours rien.*' }] },
    { y:1230, anchor:'bottom', align:'CENTER', blocks:[{ type:'arrow', w:256 }] } ] },
  { recipe:'R05', label:'Recadrage', title:'Arrête de chercher\n*ce que tu as mal fait.*', cards:[
    { kind:'Analyse', label:'Ce que tu te dis', text:'« J’ai dû dire un truc de travers. Si je lui réécris, ça va s’arranger. »' },
    { kind:'Conseil', label:'Ce qui est vrai', text:'Tu n’as rien cassé. Quatre jours de silence, c’est déjà une réponse. Et elle parle de lui, pas de toi.' } ] },
  { recipe:'CUSTOM', fond:'Photo', label:'Action', photoPrompt:PROMPT_TELEPHONE_RETOURNE, elements:[
    { x:72, y:1230, anchor:'bottom', w:880, gap:8, blocks:[{ type:'title', size:'L', text:'Tu peux arrêter\n*de l’attendre.*' }, { type:'spacer', h:16 }, { type:'text', style:'texteL', text:'Archive la conversation, coupe les notifs. C’est toi qui décides quand l’attente s’arrête.' }] } ] },
  { recipe:'CUSTOM', fond:'Crème', label:'Elia', elements:[
    { x:72, y:200, w:936, blocks:[{ type:'title', size:'L', text:'Ici, on ne te laisse\n*jamais en vu.*' }] },
    { after:0, dy:72, align:'RIGHT', blocks:[{ type:'bubble', kind:'Envoyée', text:'Il ne répond plus depuis 4 jours…' }] },
    { x:72, after:1, dy:28, blocks:[{ type:'bubble', kind:'Reçue', sender:'Elia', text:'Je suis là. Raconte-moi, on va y voir clair ensemble. 🤍', status:'À l’instant' }] },
    { x:72, w:936, after:2, dy:64, gap:36, blocks:[{ type:'text', style:'texteL', text:'Elia, ta coach IA, répond 24h/24. Et les Lumies t’attendent sur la communauté.' }, { type:'button', label:'Parler à Elia · lien en bio' }] } ] },
  { recipe:'CUSTOM', fond:'Espresso', label:'Fin', elements:[
    { x:72, w:936, y:560, anchor:'center', align:'CENTER', blocks:[{ type:'title', size:'L', text:'Et toi, qu’est-ce qui\n*t’a aidée ?*' }] },
    { x:152, w:776, after:0, dy:110, align:'CENTER', gap:28, blocks:[{ type:'sparkle', kind:'Simple', w:40 }, { type:'text', style:'texteL', text:'Une copine vérifie encore s’il est en ligne ? Envoie-lui ce post. 👀', opacity:0.9 }] },
    { y:1230, anchor:'bottom', align:'CENTER', blocks:[{ type:'logo', w:170 }] } ] },
] } });
```
Après construction, la slide R05 a été recentrée verticalement (titre + cartes centrés dans la hauteur) : fais-le aussi quand une composition occupe moins des deux tiers de la slide.

Prompts utilisés (gabarit de `da-photo.md`) :
- Couverture (nuit) : femme noire fin vingtaine, cheveux bouclés, allongée dans son lit, regarde son téléphone, inquiète, lampe de chevet ambrée, sujet dans la moitié basse, moitié haute sombre et calme, écran non visible.
- Action : nature morte, main avec bague fine posée à côté d'un téléphone retourné sur des draps de lin crème, mug, rayon de soleil du matin, zone calme en bas à gauche.
