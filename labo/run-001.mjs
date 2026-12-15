// Labo — run 1 (15/12/2026) : 13 nouvelles mises en page à la charte, tous formats.
// Chaque modèle = données lues par engine.js (recipe:'L0xx'). sample = contenu de démonstration, stress = titre long.
export const RUN = { id: 'run-001', title: 'Run 1 — élargir le vocabulaire avant le lancement', date: '2026-12-15', figmaPage: '7081:9' };
export const FIGMA_NODES = {"L001": "7082:33", "L002": "7082:58", "L003": "7081:62", "L004": "7083:46", "L005": "7083:89", "L006": "7082:154", "L007": "7083:114", "L008": "7083:131", "L009": "7083:152", "L010": "7084:52", "L011": "7084:71", "L012": "7084:133", "L013": "7084:186"};
export const LAYOUTS = [
  { code:'L001', name:'Mythe / Réalité', format:'post', role:'interieur', networks:['instagram','facebook'],
    description:'Slide intérieure qui casse une idée reçue : pastille MYTHE, idée reçue, filet miel, pastille RÉALITÉ et la vérité.',
    fields:{ mythe:'idée reçue (titre L, *italique* possible)', realite:'la réalité (texte L)' }, fond:'Crème',
    els:[
      { x:72, y:120, w:936, gap:28, blocks:[{ type:'pill', text:'MYTHE', color:'abricot' }, { type:'title', text:'{{mythe}}', size:'{{titleSize|L}}' }] },
      { x:72, y:1278, anchor:'bottom', w:936, gap:28, blocks:[{ type:'line', w:160, weight:6, color:'miel' }, { type:'spacer', h:12 }, { type:'pill', text:'RÉALITÉ', color:'espresso' }, { type:'text', style:'texteL', text:'{{realite}}' }] } ],
    sample:{ mythe:'S’il ne répond pas, c’est qu’il est *occupé*.', realite:'Quelqu’un qui tient à toi trouve trente secondes. Le silence est déjà une réponse.' },
    stress:{ mythe:'Si tu attends assez longtemps, il finira forcément par *changer* pour toi.', realite:'On ne change pas quelqu’un en l’attendant. Tu peux par contre décider de ce que tu acceptes, et ça, ça change tout.' } },

  { code:'L002', name:'Couverture bandeau', format:'post', role:'couverture', networks:['instagram','facebook'],
    description:'Couverture photo : un bandeau espresso pleine largeur en bas porte surtitre et titre, la photo respire au-dessus.',
    fields:{ overline:'surtitre (rubrique)', title:'titre L', photoPrompt:'photo' }, fond:'Photo', overlayLight:true,
    els:[
      { x:0, y:1350, anchor:'bottom', w:1080, gap:18, panel:{ color:'espresso', radius:0, padX:72, padY:64 }, tone:'sombre', blocks:[
        { type:'text', style:'surtitre', text:'{{overline}}', if:'overline' }, { type:'title', text:'{{title}}', size:'{{titleSize|L}}' } ] },
      { x:808, before:0, dy:40, anchor:'bottom', decor:true, blocks:[{ type:'arrow', w:200 }] } ],
    sample:{ overline:'RUPTURE', title:'Les 3 jours où *tout* se joue' },
    stress:{ overline:'CONFIANCE EN SOI', title:'Ce que personne ne t’explique sur l’après, quand *tout* le monde est passé à autre chose' } },

  { code:'L003', name:'Manifeste caramel', format:'post', role:'seul', networks:['instagram','facebook'],
    description:'Une phrase forte, alignée à gauche au centre de la slide, sous un filet miel ; logo discret en bas à droite.',
    fields:{ overline:'surtitre', title:'phrase (XL)' }, fond:'Caramel',
    els:[
      { x:72, y:675, anchor:'center', w:900, gap:24, blocks:[{ type:'line', w:120, weight:6, color:'miel' }, { type:'text', style:'surtitre', text:'{{overline}}', if:'overline' }, { type:'title', text:'{{title}}', size:'{{titleSize|XL}}' }] },
      { x:1080 - 72 - 150, y:1278, anchor:'bottom', blocks:[{ type:'logo', w:150 }] } ],
    sample:{ overline:'RAPPEL DU LUNDI', title:'Tu n’as rien à *prouver*.' },
    stress:{ overline:'RAPPEL DU LUNDI', title:'Tu n’as rien à prouver à quelqu’un qui a déjà décidé de ne pas *voir*.' } },

  { code:'L004', name:'Checklist en pastilles', format:'post', role:'interieur', networks:['instagram','facebook'],
    description:'Liste à enregistrer : titre en haut, chaque point dans une pastille abricot empilée, appel à enregistrer en bas.',
    fields:{ title:'titre L', items:'3 à 5 points courts (≤ 30 caractères)', footer:'appel à l’action' }, fond:'Crème',
    els:[
      { x:72, y:96, w:936, blocks:[{ type:'title', text:'{{title}}', size:'{{titleSize|L}}' }] },
      { x:72, after:0, dy:72, gap:22, blocks:[{ type:'each', of:'items', max:5, block:{ type:'pill', text:'{{n}}   {{item}}', style:'texteL', color:'abricot', padX:36, padY:20 } }] },
      { x:72, y:1278, anchor:'bottom', w:936, blocks:[{ type:'footer', text:'{{footer|Enregistre pour plus tard}}' }] } ],
    sample:{ title:'Avant de lui *répondre*', items:['Respire dix secondes','Relis ce qu’il a écrit','Demande-toi ce que tu veux','Réponds, ou pas'] },
    stress:{ title:'Ce que tu peux faire *ce soir* pour aller mieux', items:['Pose ton téléphone ailleurs','Écris sans te relire','Appelle une amie drôle','Couche-toi avant minuit','Coupe ses notifications'] } },

  { code:'L005', name:'Avant / Après', format:'post', role:'interieur', networks:['instagram','facebook'],
    description:'Slide coupée en deux : le haut espresso pour l’avant, le bas crème pour l’après. Idéal pour un déclic ou une évolution.',
    fields:{ before:'avant (titre S, court)', after:'après (titre M)' }, fond:'Crème',
    els:[
      { x:0, y:0, decor:true, blocks:[{ type:'shape', w:1080, h:675, color:'espresso' }] },
      { x:72, y:96, w:936, gap:32, tone:'sombre', blocks:[{ type:'pill', text:'AVANT', color:'abricot' }, { type:'title', text:'{{before}}', size:'{{beforeSize|S}}' }] },
      { x:72, y:771, w:936, gap:32, blocks:[{ type:'pill', text:'APRÈS', color:'espresso' }, { type:'title', text:'{{after}}', size:'{{titleSize|M}}' }] } ],
    sample:{ before:'Je relisais ses messages en boucle.', after:'Je me demande d’abord ce que *moi*, je ressens.' },
    stress:{ before:'Je guettais le petit « en ligne » sous son prénom tous les soirs, sans rien dire.', after:'Je garde mes soirées pour les gens qui me répondent, et pour *moi*.' } },

  { code:'L006', name:'Question communauté', format:'post', role:'seul', networks:['facebook','instagram'],
    description:'Post qui fait commenter : grande question centrée sur Aurore, deux réponses en pastilles, invitation à commenter.',
    fields:{ title:'question (XL)', a:'réponse A', b:'réponse B' }, fond:'Aurore',
    els:[
      { x:72, y:560, anchor:'center', w:936, align:'CENTER', blocks:[{ type:'title', text:'{{title}}', size:'{{titleSize|XL}}' }] },
      { y:930, align:'CENTER', row:true, gap:24, blocks:[{ type:'pill', text:'{{a|Oui}}', color:'creme', style:'texteM', padX:44, padY:20 }, { type:'pill', text:'{{b|Non}}', color:'espresso', style:'texteM', padX:44, padY:20 }] },
      { x:72, y:1278, anchor:'bottom', w:936, align:'CENTER', blocks:[{ type:'text', style:'surtitre', text:'{{footer|RÉPONDS EN COMMENTAIRE}}' }] } ],
    sample:{ title:'Tu pardonnerais un *vu* sans réponse ?', a:'Une fois', b:'Jamais' },
    stress:{ title:'Tu pourrais rester amie avec ton ex si c’était lui qui avait *tout* arrêté ?', a:'Oui, avec le temps', b:'Non, impossible' } },

  { code:'L007', name:'Citation dans un cadre', format:'post', role:'seul', networks:['instagram','facebook','pinterest'],
    description:'Citation posée dans un grand cadre crème sur fond espresso, petite étincelle au-dessus, auteur en surtitre.',
    fields:{ title:'citation (M)', author:'auteur' }, fond:'Espresso',
    els:[
      { y:250, align:'CENTER', blocks:[{ type:'sparkle', kind:'Simple', w:90 }] },
      { x:96, y:700, anchor:'center', w:888, gap:32, align:'CENTER', panel:{ color:'creme', radius:28, padX:64, padY:80 }, tone:'clair', blocks:[
        { type:'title', text:'{{title}}', size:'{{titleSize|M}}' }, { type:'text', style:'surtitre', text:'{{author}}', if:'author' } ] } ],
    sample:{ title:'“On ne rate pas sa vie parce qu’une histoire *s’arrête*.”', author:'ELIA, TA COACH' },
    stress:{ title:'“Tu as le droit de partir d’un endroit où l’on t’aime mal, même si tu ne sais pas encore *où* tu vas.”', author:'ELIA, TA COACH' } },

  { code:'L008', name:'Story choix', format:'story', role:'seul', networks:['instagram','facebook'],
    description:'Story à deux options : question en haut, deux panneaux de réponse empilés ; place libre en bas pour un sondage Instagram.',
    fields:{ overline:'surtitre', title:'question (L)', a:'option A', b:'option B' }, fond:'Crème',
    els:[
      { x:84, y:300, w:912, gap:24, blocks:[{ type:'pill', text:'{{overline|TOI, TU FAIS QUOI ?}}', color:'miel' }, { type:'title', text:'{{title}}', size:'{{titleSize|L}}' }] },
      { x:84, y:900, w:912, panel:{ color:'espresso', radius:24, pad:44 }, tone:'sombre', blocks:[{ type:'text', style:'texteL', text:'A — {{a}}' }] },
      { x:84, after:1, dy:24, w:912, panel:{ color:'abricot', radius:24, pad:44 }, tone:'clair', blocks:[{ type:'text', style:'texteL', text:'B — {{b}}' }] } ],
    sample:{ title:'Il te propose un *verre*, deux mois après.', a:'J’y vais, juste pour voir', b:'Je laisse en vu' },
    stress:{ title:'Ton ex te souhaite ton anniversaire avec un message beaucoup trop *long*.', a:'Je réponds poliment et je passe à autre chose', b:'Je ne réponds pas, ça ne me regarde plus' } },

  { code:'L009', name:'Story médaillon', format:'story', role:'seul', networks:['instagram','facebook'],
    description:'Story portrait : photo ronde au centre-haut, titre centré dessous, flèche ; fond espresso.',
    fields:{ title:'titre M', body:'texte L (optionnel)', imagePrompt:'portrait' }, fond:'Espresso',
    els:[
      { y:300, align:'CENTER', blocks:[{ type:'image', w:620, h:620, radius:999, prompt:'{{imagePrompt}}' }] },
      { x:84, w:912, after:0, dy:90, align:'CENTER', gap:24, blocks:[{ type:'title', text:'{{title}}', size:'{{titleSize|M}}' }, { type:'text', style:'texteL', text:'{{body}}', if:'body' }] } ],
    sample:{ title:'Elle a dit *non*, et tout a changé.', body:'L’histoire de Sarah, 31 ans.' },
    stress:{ title:'Elle a quitté un CDI, une ville et une histoire la même année, et elle *respire* enfin.', body:'L’histoire de Sarah, 31 ans, racontée avec ses mots.' } },

  { code:'L010', name:'Couverture reel POV', format:'tiktok', role:'couverture', networks:['tiktok','instagram','facebook'],
    description:'Couverture de reel / TikTok : pastille POV dans la zone sûre, titre XL à gauche au centre, rien sous y = 1500.',
    fields:{ tag:'pastille (POV par défaut)', title:'titre XL', photoPrompt:'photo' }, fond:'Photo',
    els:[
      { x:84, y:300, blocks:[{ type:'pill', text:'{{tag|POV}}', color:'miel' }] },
      { x:84, y:860, anchor:'center', w:820, blocks:[{ type:'title', text:'{{title}}', size:'{{titleSize|XL}}' }] } ],
    sample:{ title:'Il a liké ta *story*. Pas ton message.' },
    stress:{ tag:'POV', title:'Tu lui as écrit un long message et il répond « mdr » trois jours *après*.' } },

  { code:'L011', name:'Conversation', format:'tiktok', role:'seul', networks:['tiktok','instagram'],
    description:'Fausse conversation en bulles sur espresso, avec une chute en titre : format meme réutilisé, jamais d’image de meme.',
    fields:{ overline:'contexte', messages:'[{kind:Reçue|Envoyée, text}]', title:'chute (M)' }, fond:'Espresso',
    els:[
      { x:84, y:220, w:820, gap:18, blocks:[{ type:'text', style:'surtitre', text:'{{overline}}', if:'overline' }, { type:'each', of:'messages', max:4, block:{ type:'bubble', kind:'{{item.kind}}', text:'{{item.text}}', maxW:720 } }] },
      { x:84, y:1460, anchor:'bottom', w:820, blocks:[{ type:'title', text:'{{title}}', size:'{{titleSize|M}}' }] } ],
    sample:{ overline:'23 H 47', messages:[{ kind:'Reçue', text:'tu dors ?' }, { kind:'Envoyée', text:'non' }, { kind:'Reçue', text:'ok bonne nuit' }], title:'Et toi, tu attends *encore* ?' },
    stress:{ overline:'DIMANCHE, 23 H 47', messages:[{ kind:'Reçue', text:'je pensais à toi en passant devant le café' }, { kind:'Envoyée', text:'ah oui ? et ?' }, { kind:'Reçue', text:'rien, juste ça' }, { kind:'Envoyée', text:'d’accord' }], title:'Le « juste ça » qui te fait *perdre* ta semaine.' } },

  { code:'L012', name:'Épingle étapes', format:'pin', role:'seul', networks:['pinterest'],
    description:'Épingle guide sur caramel : titre en haut, étapes numérotées séparées par des filets miel, logo en bas.',
    fields:{ title:'titre M (mots-clés)', items:'3 à 5 étapes' }, fond:'Caramel',
    els:[
      { x:64, y:96, w:872, blocks:[{ type:'title', text:'{{title}}', size:'{{titleSize|M}}' }] },
      { x:64, after:0, dy:56, w:872, gap:22, blocks:[{ type:'each', of:'items', max:5, blocks:[{ type:'line', w:872, weight:2, color:'miel' }, { type:'text', style:'surtitre', text:'ÉTAPE {{n}}' }, { type:'text', style:'texteL', text:'{{item}}' }] }] },
      { x:64, y:1436, anchor:'bottom', blocks:[{ type:'logo', w:150 }] } ],
    sample:{ title:'Rituel *anti-rumination* du soir', items:['Note trois pensées qui tournent','Range ton téléphone hors de la chambre','Lis dix pages d’un livre papier'] },
    stress:{ title:'Rituel du soir pour arrêter de *ruminer* après une rupture', items:['Note les pensées qui tournent','Téléphone hors de la chambre','Dix pages d’un livre papier','Une tisane sans écran','Lumière éteinte à heure fixe'] } },

  { code:'L013', name:'Épingle titre sur photo', format:'pin', role:'seul', networks:['pinterest'],
    description:'Épingle photo : panneau crème pleine largeur en haut avec surtitre et grand titre, la photo occupe le bas.',
    fields:{ overline:'surtitre', title:'titre L (mots-clés)', photoPrompt:'photo' }, fond:'Photo',
    els:[
      { x:0, y:0, w:1000, gap:16, panel:{ color:'creme', radius:0, padX:64, padY:72 }, tone:'clair', blocks:[{ type:'text', style:'surtitre', text:'{{overline}}', if:'overline' }, { type:'title', text:'{{title}}', size:'{{titleSize|L}}' }] } ],
    sample:{ overline:'CONFIANCE EN SOI', title:'5 phrases pour *t’affirmer*' },
    stress:{ overline:'CONFIANCE EN SOI', title:'5 phrases pour t’affirmer au travail sans passer pour *la méchante*' } },
];
