// ============================================================================
// LUMA SOCIAL ENGINE v3.1 (Instagram, Facebook, TikTok, Pinterest) — à coller EN TÊTE de chaque appel use_figma, suivi de :
//   return await lumaBuild(SPEC);
// v3 : modèles du labo décrits en données (SPEC.layouts, recettes « L001 »…), blocs panneau / forme / filet / pastille,
//      contrôle de charte (lumaCheck) et empreinte de chaque slide (pour la variété et le rapport créatif).
// v3.1 : zones de sécurité par format (LUMA.safe) — format « reel », recettes post recalées, alertes dans warnings.
// Fichier Figma : LUMA - Réseaux Sociaux (fileKey tfrcIclPM872eW8MS7XWWp)
// ============================================================================
const LUMA = {
  fond: {
    post:  { Espresso:'7017:45', Caramel:'7017:46', 'Crème':'7017:47', Photo:'7017:48', Aurore:'7017:51' },
    story: { Espresso:'7017:52', Caramel:'7017:53', 'Crème':'7017:54', Photo:'7017:55', Aurore:'7017:58' },
    pin:   { Espresso:'7068:9',  Caramel:'7068:10', 'Crème':'7068:11', Photo:'7068:12', Aurore:'7068:15' },
  },
  // Taille des formats. reel / tiktok = story 9:16 avec zones sûres plus larges (interface en bas et à droite).
  size: { post:[1080,1350], story:[1080,1920], reel:[1080,1920], tiktok:[1080,1920], pin:[1000,1500] },
  // Zones de sécurité (px depuis chaque bord) : rien d'important (texte, logo, bouton, info clé) dans ces bandes,
  // sinon masqué par l'interface (pseudo, légende, boutons, barre de réponse) ou rogné dans la grille.
  // post : grille Instagram recadrée en 3:4 (≈ 34 px rognés de chaque côté) + 120 px en haut et en bas.
  // story : en-tête et zone de réponse. reel : légende et boutons (colonne d'icônes à droite). tiktok : idem TikTok.
  safe: {
    post:   { top:120, bottom:120, left:40, right:40 },   // côtés : rognage de la grille (marge texte 72 contrôlée par lumaCheck)
    story:  { top:250, bottom:340, left:84, right:84 },
    reel:   { top:250, bottom:320, left:84, right:130 },
    tiktok: { top:150, bottom:420, left:84, right:140 },
    pin:    { top:64,  bottom:64,  left:64, right:64 },
  },
  sets: { fleche:'7016:20', etincelle:'7016:37', tag:'7016:42', bouton:'7016:51', pied:'7016:64', note:'7017:34', verre:'7017:35', logo:'186:5558', bulle:'7025:39' },
  ts: {
    'XXL':'S:55ac5f76ed264ae8f8e4481be67cf004d7942e39,', 'XXL-i':'S:617a4f9d14b2b3b63ed389c2d3b30f24e7587bb9,',
    'XL':'S:348c8ee39ba60e3c4773f55f986cc19a592d9a9d,',  'XL-i':'S:48c668fed5e24ff104d40f56831c6035ea66e9d2,',
    'L':'S:467e483dfd6d75d3822d121f9e7464048c3e868d,',   'L-i':'S:b11b79bf1883941a97043e097f44efe4d32f2604,',
    'M':'S:f7eea398ce82b7eab4a1e64e8389ec15d0338f33,',   'M-i':'S:54ba516c15202681f312cf5b611fd2dfbe944400,',
    'S':'S:86f3a4b7dd576e7835b7bc391ffafb337d9d6c14,',   'S-i':'S:3042c55f9f8c1c97622dea60aaa78d6669d4e08d,',
    chiffre:'S:ecf984938e01b7e48b49e6f4085fef1b8563483d,', numero:'S:23d4a11d6156de9cecb67520a3a599d5a6c8e7b0,',
    texteL:'S:53898fb30b5762d25ad0a3b3a266e45280610c8c,', texteM:'S:874e2b56c29b4994dee2fcac12c2162971ecc0d4,', texteS:'S:31de693b689b1d6463c61244d7bf7977ec7993b7,',
    surtitre:'S:4cfdeec9fdf2345d69d069088d5892ff252756e7,', label:'S:303362beba793aad439dd7c25a2c1fd0c12cc584,',
  },
  vars: { sombre:'VariableID:7015:24', clair:'VariableID:7015:25' },
  overlayLight: 'S:ddd77b71d51f4916a640e5b91d7d1fd71f4c0f93,',
  monthAnchorPageId: '7002:2094',
  // Palette de la charte (primitives « Luma Social ») : seules couleurs autorisées pour les formes et panneaux.
  palette: { espresso:'#301501', voile:'#241A12', caramelClair:'#BB915B', caramel:'#A67029', miel:'#FBB355', orange:'#FF9D1E', abricot:'#FFCC8A', creme:'#FFF7EC', encre:'#565451', blanc:'#FFFFFF' },
  // Marges minimales par format (texte), tailles de texte minimales.
  margin: { post:72, story:84, pin:64 },
  minText: 24,
  layouts: {},
};
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return { r:((n >> 16) & 255) / 255, g:((n >> 8) & 255) / 255, b:(n & 255) / 255 }; }
function paletteFill(name, opacity) {
  const hex = LUMA.palette[name];
  if (!hex) throw new Error(`Couleur « ${name} » hors charte (palette : ${Object.keys(LUMA.palette).join(', ')})`);
  return [{ type:'SOLID', color: hexRgb(hex), opacity: opacity ?? 1 }];
}
const MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

async function lumaFonts() {
  for (const [family, style] of [['DM Sans','Regular'],['DM Sans','Bold'],['DM Sans','SemiBold'],['DM Sans','ExtraLight'],['GT Super Display','Light Italic'],['GT Super Display','Light']])
    await figma.loadFontAsync({ family, style });
}
async function variantOf(setId, name) {
  const set = await figma.getNodeByIdAsync(setId);
  if (!set) throw new Error('Composant introuvable ' + setId);
  if (set.type === 'COMPONENT') return set;
  const v = set.children.find(c => c.name === name);
  if (!v) throw new Error(`Variante "${name}" introuvable dans ${set.name}`);
  return v;
}
async function propKey(setId, label) {
  const set = await figma.getNodeByIdAsync(setId);
  const defs = set.componentPropertyDefinitions;
  return Object.keys(defs).find(k => k.split('#')[0] === label);
}
async function paintFor(tone) {
  const v = await figma.variables.getVariableByIdAsync(LUMA.vars[tone]);
  return figma.variables.setBoundVariableForPaint({ type:'SOLID', color:{ r:1, g:1, b:1 } }, 'color', v);
}
// "Les 5 étapes\n*post-rupture*" → sans + italique
function parseItalic(str) {
  const parts = String(str).split('*'); const segs = []; let pos = 0;
  parts.forEach((p, i) => { if (!p) return; segs.push({ start: pos, end: pos + p.length, it: i % 2 === 1 }); pos += p.length; });
  return { text: parts.join(''), segs };
}
async function makeText(chars, styleKey, tone, opts = {}) {
  const t = figma.createText();
  t.fontName = { family:'DM Sans', style:'Regular' };
  t.characters = String(chars);
  await t.setTextStyleIdAsync(LUMA.ts[styleKey]);
  t.fills = [await paintFor(tone)];
  if (opts.opacity !== undefined) t.opacity = opts.opacity;
  return t;
}
async function makeTitle(str, size, tone) {
  const { text, segs } = parseItalic(str);
  const t = figma.createText(); t.name = 'Titre';
  t.fontName = { family:'DM Sans', style:'Regular' }; t.characters = text;
  for (const s of segs) await t.setRangeTextStyleIdAsync(s.start, s.end, LUMA.ts[s.it ? size + '-i' : size]);
  t.fills = [await paintFor(tone)];
  return t;
}
function fondClair(fond) { return fond === 'Crème'; }

// ---------------------------------------------------------------- blocs
async function makeBlock(b, tone, ctx) {
  const T = b.tone || tone;
  switch (b.type) {
    case 'title':   return makeTitle(b.text, b.size || 'L', T);
    case 'text':    { const t = await makeText(b.text, b.style || 'texteM', T, { opacity: b.opacity ?? (b.style === 'surtitre' ? 0.8 : 1) }); t.name = b.name || b.style || 'Texte'; return t; }
    case 'numero':  { const t = await makeText(b.text, 'numero', T); t.name = 'Numéro'; return t; }
    case 'chiffre': {
      const t = figma.createText(); t.name = 'Chiffre'; t.fontName = { family:'DM Sans', style:'Regular' };
      const v = String(b.value), s = b.suffix ? String(b.suffix) : '';
      t.characters = v + s;
      await t.setRangeTextStyleIdAsync(0, v.length, LUMA.ts.chiffre);
      if (s) await t.setRangeTextStyleIdAsync(v.length, v.length + s.length, LUMA.ts.L);
      t.fills = [await paintFor(T)]; return t;
    }
    case 'arrow': {
      const i = (await variantOf(LUMA.sets.fleche, T === 'clair' ? 'Fond=Clair' : 'Fond=Sombre')).createInstance();
      i.rescale((b.w || 256) / 261); i.name = 'Flèche'; return i;
    }
    case 'sparkle': {
      const i = (await variantOf(LUMA.sets.etincelle, `Type=${b.kind || 'Groupe'}, Fond=${T === 'clair' ? 'Clair' : 'Sombre'}`)).createInstance();
      if (b.w) i.rescale(b.w / i.width); if (b.opacity !== undefined) i.opacity = b.opacity; return i;
    }
    case 'tags': {
      const row = figma.createAutoLayout('HORIZONTAL', { name:'Tags', itemSpacing:12 }); row.fills = [];
      row.counterAxisSpacing = 12;
      const comp = await variantOf(LUMA.sets.tag, T === 'clair' ? 'Fond=Clair' : 'Fond=Sombre');
      const k = await propKey(LUMA.sets.tag, 'Libellé');
      for (const it of b.items) { const i = comp.createInstance(); i.setProperties({ [k]: it }); row.appendChild(i); }
      return row;
    }
    case 'card': {
      const i = (await variantOf(LUMA.sets.note, `Type=${b.kind === 'Conseil' ? 'Conseil' : 'Analyse'}`)).createInstance();
      i.setProperties({ [await propKey(LUMA.sets.note, 'Label')]: b.label || b.kind || 'Analyse', [await propKey(LUMA.sets.note, 'Texte')]: b.text });
      if (b.w) i.resize(b.w, i.height); return i;
    }
    case 'glass': {
      const i = (await figma.getNodeByIdAsync(LUMA.sets.verre)).createInstance();
      i.setProperties({ [await propKey(LUMA.sets.verre, 'Surtitre')]: b.overline || '' });
      const t = i.findOne(n => n.type === 'TEXT' && n.name === 'Titre');
      if (t && b.title) {
        const { text, segs } = parseItalic(b.title); t.characters = text;
        for (const s of segs) await t.setRangeTextStyleIdAsync(s.start, s.end, LUMA.ts[s.it ? 'M-i' : 'M']);
      }
      return i;
    }
    case 'button': {
      const i = (await variantOf(LUMA.sets.bouton, T === 'clair' ? 'Style=Plein (sur clair)' : 'Style=Verre (sur sombre)')).createInstance();
      i.setProperties({ [await propKey(LUMA.sets.bouton, 'Libellé')]: b.label }); return i;
    }
    case 'footer': {
      const i = (await variantOf(LUMA.sets.pied, T === 'clair' ? 'Fond=Clair' : 'Fond=Sombre')).createInstance();
      i.setProperties({ [await propKey(LUMA.sets.pied, 'Texte')]: b.text }); return i;
    }
    case 'bubble': {
      // { type:'bubble', kind:'Envoyée'|'Reçue', text, status?, sender?, maxW? }
      const kind = b.kind === 'Reçue' ? 'Reçue' : 'Envoyée';
      const i = (await variantOf(LUMA.sets.bulle, `Type=${kind}, Fond=${T === 'clair' ? 'Clair' : 'Sombre'}`)).createInstance();
      const props = {};
      props[await propKey(LUMA.sets.bulle, 'Message')] = b.text;
      props[await propKey(LUMA.sets.bulle, 'Afficher statut')] = !!b.status;
      if (b.status) props[await propKey(LUMA.sets.bulle, 'Statut')] = b.status;
      props[await propKey(LUMA.sets.bulle, 'Afficher expéditeur')] = !!b.sender;
      if (b.sender) props[await propKey(LUMA.sets.bulle, 'Expéditeur')] = b.sender;
      i.setProperties(props);
      // largeur ajustée au texte (mesure sur un texte temporaire)
      const probe = figma.createText(); probe.fontName = { family:'DM Sans', style:'Regular' }; probe.characters = String(b.text);
      await probe.setTextStyleIdAsync(LUMA.ts.texteM); probe.textAutoResize = 'WIDTH_AND_HEIGHT';
      let natural = probe.width + 64;
      if (b.status) { probe.characters = String(b.status); await probe.setTextStyleIdAsync(LUMA.ts.texteS); natural = Math.max(natural, probe.width + 8); }
      probe.remove();
      i.resize(Math.round(Math.min(Math.max(natural, 200), b.maxW || 640)), i.height);
      i.name = 'Bulle ' + kind; return i;
    }
    case 'logo': {
      const i = (await variantOf(LUMA.sets.logo, T === 'clair' ? 'Property 1=Dark' : 'Property 1=Default')).createInstance();
      i.rescale((b.w || 160) / i.width); i.name = 'Logo'; return i;
    }
    case 'image': {
      const r = figma.createRectangle(); r.name = 'Photo'; r.resize(b.w || 600, b.h || 600);
      r.cornerRadius = b.radius ?? 20;
      r.fills = b.hash ? [{ type:'IMAGE', imageHash:b.hash, scaleMode: b.fit ? 'FIT' : 'FILL' }] : [{ type:'SOLID', color:{ r:0.64, g:0.58, b:0.51 } }];
      // { type:'image', missing:'Couverture du livre', w, h } : emplacement réservé à un visuel fourni par l'équipe
      if (!b.hash && b.missing) {
        r.name = 'Visuel à fournir — ' + b.missing;
        r.fills = paletteFill('abricot', 0.45); r.strokes = paletteFill('caramelClair'); r.strokeWeight = 3; r.dashPattern = [14, 10];
        ctx.missing.push({ slide: ctx.slideName, node: r, label: b.missing, w: r.width, h: r.height });
      }
      if (!b.hash && !b.missing && b.prompt) ctx.photos.push({ slide: ctx.slideName, targetId: null, node: r, prompt: b.prompt, w: r.width, h: r.height });
      return r;
    }
    case 'spacer': { const f = figma.createFrame(); f.name = 'Espace'; f.fills = []; f.resize(1, b.h || 40); return f; }
    // ---- v3 : vocabulaire du labo (toujours dans la palette)
    case 'shape': {
      // { type:'shape', w, h, color:'miel', radius?, opacity?, ellipse? } — aplat décoratif (derrière le texte si placé avant)
      const r = b.ellipse ? figma.createEllipse() : figma.createRectangle();
      r.name = b.name || 'Forme'; r.resize(b.w || 200, b.h || 200);
      if (!b.ellipse) r.cornerRadius = b.radius ?? 0;
      r.fills = paletteFill(b.color || 'miel', b.opacity); return r;
    }
    case 'line': { const r = figma.createRectangle(); r.name = 'Filet'; r.resize(b.w || 120, b.weight || 4); r.fills = paletteFill(b.color || 'miel', b.opacity); return r; }
    case 'pill': {
      // { type:'pill', text, color:'miel', tone?:'clair'|'sombre' } — étiquette arrondie (surtitre en capitales)
      const f = figma.createAutoLayout('HORIZONTAL', { name:'Pastille' });
      f.paddingLeft = f.paddingRight = b.padX ?? 28; f.paddingTop = f.paddingBottom = b.padY ?? 14; f.cornerRadius = 999;
      f.fills = paletteFill(b.color || 'miel', b.opacity);
      const t = await makeText(b.text, b.style || 'surtitre', b.textTone || (['creme', 'miel', 'abricot', 'blanc'].includes(b.color || 'miel') ? 'clair' : 'sombre'));
      t.opacity = 1; f.appendChild(t); return f;
    }
    default: throw new Error('Bloc inconnu : ' + b.type);
  }
}

// ---------------------------------------------------------------- éléments
async function placeElement(slide, el, tone, W, H, placed, ctx) {
  const f = figma.createAutoLayout(el.row ? 'HORIZONTAL' : 'VERTICAL', { name: el.name || 'Bloc', itemSpacing: el.gap ?? 16 });
  slide.appendChild(f); f.fills = []; f.clipsContent = false;
  if (el.row) f.counterAxisAlignItems = 'CENTER';
  if (el.panel) {
    // { color, radius?, pad?, opacity? } : le bloc devient un panneau coloré de la palette
    const p = el.panel; f.fills = paletteFill(p.color || 'creme', p.opacity);
    f.cornerRadius = p.radius ?? 20; f.paddingLeft = f.paddingRight = p.padX ?? p.pad ?? 48; f.paddingTop = f.paddingBottom = p.padY ?? p.pad ?? 48;
  }
  if (el.tone) tone = el.tone;
  const align = el.align || 'LEFT';
  f.counterAxisAlignItems = align === 'CENTER' ? 'CENTER' : align === 'RIGHT' ? 'MAX' : 'MIN';
  if (el.w) { f.resize(el.w, 10); f.counterAxisSizingMode = 'FIXED'; f.primaryAxisSizingMode = 'AUTO'; }
  for (const b of el.blocks) {
    let n = await makeBlock(b, tone, ctx);
    if (b.type === 'bubble' && el.w) {
      // conversation : bulle reçue à gauche, envoyée à droite
      const row = figma.createAutoLayout('HORIZONTAL', { name:'Ligne bulle' }); row.fills = [];
      f.appendChild(row); row.layoutSizingHorizontal = 'FILL';
      row.primaryAxisAlignItems = b.kind === 'Reçue' ? 'MIN' : 'MAX';
      row.appendChild(n); continue;
    }
    f.appendChild(n);
    if (n.type === 'TEXT') {
      n.textAlignHorizontal = align === 'CENTER' ? 'CENTER' : align === 'RIGHT' ? 'RIGHT' : 'LEFT';
      if (el.w && !el.row) { n.layoutSizingHorizontal = 'FILL'; n.textAutoResize = 'HEIGHT'; }
    }
    if (b.type === 'tags' && el.w) { n.layoutWrap = 'WRAP'; n.layoutSizingHorizontal = 'FILL'; n.primaryAxisAlignItems = align === 'CENTER' ? 'CENTER' : 'MIN'; }
    if (b.type === 'footer' && el.w) n.layoutSizingHorizontal = 'FILL';
  }
  if (el.panel && el.w) { f.counterAxisSizingMode = 'FIXED'; }
  const h = f.height, w = f.width;
  let x = el.x; if (x === undefined) x = align === 'CENTER' ? (W - w) / 2 : align === 'RIGHT' ? W - w - 72 : 72;
  let y = el.y ?? 0;
  if (el.after !== undefined) { const ref = placed[el.after]; y = ref.y + ref.height + (el.dy ?? 40); }
  // « before » : posé juste au-dessus d'un élément déjà placé (ancre bas conseillée)
  if (el.before !== undefined) { const ref = placed[el.before]; y = ref.y - (el.dy ?? 24); }
  const anchor = el.anchor || 'top';
  if (anchor === 'bottom') y -= h; else if (anchor === 'center') y -= h / 2;
  f.x = Math.round(x); f.y = Math.round(y);
  if (el.decor) f.name = 'Décor';
  return f;
}

// ---------------------------------------------------------------- modèles en données (labo)
// Un modèle = { code:'L001', name, format:'post'|'story'|'tiktok'|'pin', fond, overlayLight?, fields:{title:'…', …}, els:[…] }.
// Dans els, « {{champ}} » est remplacé par le champ de la slide (« {{titleSize|L}} » = valeur par défaut) ;
// un bloc ou un élément avec if:'champ' disparaît si le champ est vide ; { type:'each', of:'items', block:{…{{item}}…{{n}}} } répète un bloc.
function bindLayout(els, s) {
  const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
  const look = (scope, name) => name.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);
  const get = (scope, k) => { const [name, def] = k.split('|').map(x => x.trim()); const v = look(scope, name); return empty(v) ? (def ?? '') : v; };
  const sub = (v, scope) => {
    if (typeof v === 'string') {
      const whole = v.match(/^\{\{([^}]+)\}\}$/);
      if (whole) return get(scope, whole[1]);
      return v.replace(/\{\{([^}]+)\}\}/g, (_, k) => String(get(scope, k)));
    }
    if (Array.isArray(v)) {
      const out = [];
      for (const x of v) {
        if (x && typeof x === 'object' && x.if && empty(look(scope, x.if))) continue;
        if (x && typeof x === 'object' && x.type === 'each') {
          (look(scope, x.of) || []).slice(0, x.max || 99).forEach((item, i) => {
            const sc = { ...scope, item, n: String(i + 1).padStart(2, '0'), i };
            if (x.blocks) out.push(...sub(x.blocks, sc)); else out.push(sub(x.block, sc));
          });
          continue;
        }
        out.push(sub(x, scope));
      }
      return out;
    }
    if (v && typeof v === 'object') { const o = {}; for (const [k, val] of Object.entries(v)) if (k !== 'if') o[k] = sub(val, scope); return o; }
    return v;
  };
  return sub(els, s);
}

// ---------------------------------------------------------------- recettes
function recipe(s, fmt) {
  const R = s.recipe, ov = s.overline ? [{ type:'text', style:'surtitre', text:s.overline }] : [];
  const T = (txt, size) => ({ type:'title', text:txt, size });
  if (R === 'CUSTOM') return { fond: s.fond || 'Espresso', els: s.elements };
  const L = s.layout || LUMA.layouts[R];
  if (L) {
    const lf = L.format === 'tiktok' || L.format === 'reel' ? 'story' : L.format;
    if (lf !== fmt) throw new Error(`Modèle ${R} prévu pour le format ${L.format}, pas ${fmt}`);
    return { fond: L.fond || 'Espresso', overlayLight: !!L.overlayLight, els: bindLayout(L.els, s) };
  }
  if (fmt === 'post') switch (R) {
    case 'R01': return { fond:'Photo', els:[
      { x:72, w:936, y:1110, anchor:'bottom', align:'CENTER', gap:16, blocks:[...ov, T(s.title, s.titleSize || 'L')] },
      { y:1230, anchor:'bottom', align:'CENTER', blocks:[{ type:'arrow', w:256 }] } ] };
    case 'R02': return { fond:'Espresso', els:[
      { x:72, y:120, w:936, gap:12, blocks:[...ov, T(s.title, s.titleSize || 'XXL')] },
      ...(s.body ? [{ x:72, y:1230, anchor:'bottom', w:560, blocks:[{ type:'text', style:'texteM', text:s.body }] }] : []),
      { x:1080 - 72 - 256, y:1230, anchor:'bottom', blocks:[{ type:'arrow', w:256 }] } ] };
    case 'R03': return { fond:'Photo', els:[
      { x:72, y:1230, anchor:'bottom', w:880, gap:8, blocks:[...ov, ...(ov.length ? [{ type:'spacer', h:8 }] : []), { type:'numero', text:s.number }, T(s.title, s.titleSize || 'L'),
        ...(s.body ? [{ type:'spacer', h:12 }, { type:'text', style:'texteL', text:s.body }] : [])] } ] };
    case 'R04': case 'R05': {
      const els = [{ x:72, w:936, y:220, align:'CENTER', gap:16, blocks:[...ov, T(s.title, s.titleSize || (R === 'R04' ? 'M' : 'L'))] }];
      if (s.tags) els.push({ x:72, w:936, after:0, dy:70, align:'CENTER', blocks:[{ type:'tags', items:s.tags }] });
      (s.cards || []).forEach((c, i) => els.push(i === 0
        ? { x:96, after:els.length - 1, dy:90, blocks:[{ type:'card', ...c, w:600 }] }
        : { x:368, after:els.length - 1, dy:-28, blocks:[{ type:'card', ...c, w:640 }] }));
      return { fond:'Crème', els };
    }
    case 'R06': return s.value
      ? { fond:'Caramel', els:[
          ...(s.title ? [{ x:72, y:120, w:936, blocks:[T(s.title, s.titleSize || 'S')] }] : []),
          { x:50, y:1230, anchor:'bottom', blocks:[{ type:'chiffre', value:s.value, suffix:s.suffix }] } ] }
      : { fond:'Espresso', els:[
          { x:72, y:675, anchor:'center', w:936, blocks:[T(s.title, s.titleSize || 'L')] },
          ...(s.logo !== false ? [{ x:72, y:1230, anchor:'bottom', blocks:[{ type:'logo', w:193 }] }] : []) ] };
    case 'R07': return { fond:'Photo', els:[
      { x:123, w:834, y:675, anchor:'center', align:'CENTER', blocks:[T(s.title, s.titleSize || 'S')] },
      ...(s.author ? [{ x:72, w:936, y:1120, align:'CENTER', blocks:[{ type:'text', style:'surtitre', text:s.author, opacity:0.75 }] }] : []) ] };
    case 'R08': return { fond:'Photo', els:[
      { x:72, y:120, w:936, blocks:[T(s.title, s.titleSize || 'XXL')] },
      { x:72, y:1230, anchor:'bottom', w:820, gap:24, blocks:[...(s.body ? [{ type:'text', style:'texteL', text:s.body }] : []), { type:'text', style:'surtitre', text:s.author || '', opacity:0.75 }] } ] };
    case 'R09': return { fond:'Crème', els:[
      { x:72, y:120, w:936, blocks:[...ov, T(s.title, s.titleSize || 'XL')] },
      { x:72, y:1230, anchor:'bottom', w:936, blocks:[{ type:'footer', text:s.footer || 'Donne-nous ta réponse en commentaire' }] } ] };
    case 'R10': return { fond:'Photo', els:[ { x:428, y:1230, anchor:'bottom', blocks:[{ type:'glass', overline:s.overline, title:s.title }] } ] };
    case 'R11': return { fond:'Crème', els:[
      { x:72, y:120, w:936, gap:12, blocks:[...ov, T(s.title, s.titleSize || 'L')] },
      { x:72, w:936, after:0, dy:56, align:'CENTER', blocks:[{ type:'image', w:s.imageW || 620, h:s.imageH || 640, radius:s.imageRadius ?? 20, prompt:s.imagePrompt, hash:s.imageHash, missing:s.imageMissing, fit:s.imageFit }] },
      ...(s.body ? [{ x:72, w:936, after:1, dy:40, align:'CENTER', blocks:[{ type:'text', style:'texteM', text:s.body }] }] : []) ] };
    case 'R12': return { fond:'Espresso', els:[
      { x:72, w:936, y:640, anchor:'center', align:'CENTER', gap:30, blocks:[...ov, T(s.title, s.titleSize || 'S'), { type:'spacer', h:80 }, { type:'button', label:s.button || 'Commencer Luma' }] },
      ...(s.logo !== false ? [{ y:1230, anchor:'bottom', align:'CENTER', blocks:[{ type:'logo', w:150 }] }] : []) ] };
  }
  if (fmt === 'story') switch (R) {
    case 'S01': return { fond:'Aurore', els:[
      { x:84, w:912, y:580, align:'CENTER', gap:16, blocks:[...ov, T(s.title, s.titleSize || 'XXL')] },
      { after:0, dy:110, align:'CENTER', blocks:[{ type:'sparkle', kind:'Groupe' }] },
      ...(s.body ? [{ x:188, w:704, after:1, dy:110, align:'CENTER', blocks:[{ type:'text', style:'texteL', text:s.body }] }] : []) ] };
    case 'S02': return { fond:'Espresso', els:[
      { x:84, y:260, w:912, gap:16, blocks:[...ov, T(s.title, s.titleSize || 'M')] },
      ...(s.body ? [{ x:84, w:912, after:0, dy:56, blocks:[{ type:'text', style:'texteL', text:s.body }] }] : []),
      ...(s.arrow !== false ? [{ x:1080 - 84 - 406, y:1560, anchor:'bottom', blocks:[{ type:'arrow', w:406 }] }] : []) ] };
    case 'S03': return { fond:'Photo', overlayLight:true, els:[
      { x:84, w:912, y:s.titleY || 760, anchor:'center', align:'CENTER', gap:16, blocks:[...ov, T(s.title, s.titleSize || 'XL'), ...(s.body ? [{ type:'spacer', h:24 }, { type:'text', style:'texteL', text:s.body }] : [])] } ] };
    case 'S04': return { fond:'Espresso', els:[
      { x:84, w:912, y:900, anchor:'center', align:'CENTER', gap:30, blocks:[...ov, T(s.title, s.titleSize || 'M'), { type:'spacer', h:80 }, { type:'button', label:s.button || 'Commencer Luma' }] },
      ...(s.logo !== false ? [{ y:1560, anchor:'bottom', align:'CENTER', blocks:[{ type:'logo', w:150 }] }] : []) ] };
    case 'S05': return { fond:'Crème', els:[
      { x:84, y:260, w:912, gap:16, blocks:[...ov, T(s.title, s.titleSize || 'XL')] },
      ...(s.body ? [{ x:84, w:912, after:0, dy:48, blocks:[{ type:'text', style:'texteL', text:s.body }] }] : []) ] };
  }
  if (fmt === 'pin') switch (R) {
    // Épingle Pinterest 1000×1500 : titre lisible en vignette (≈ 236 px de large dans le fil), mots-clés dans le titre.
    case 'P01': return { fond:'Photo', els:[
      { x:64, w:872, y:1436, anchor:'bottom', gap:14, blocks:[...ov, T(s.title, s.titleSize || 'L'), ...(s.body ? [{ type:'text', style:'texteL', text:s.body }] : [])] } ] };
    case 'P02': return { fond:'Crème', els:[
      { x:64, y:90, w:872, gap:14, blocks:[...ov, T(s.title, s.titleSize || 'M')] },
      { x:64, w:872, after:0, dy:60, gap:22, blocks:(s.items || []).map((t, i) => ({ type:'text', style:'texteL', text:`${String(i + 1).padStart(2, '0')}  ${t}` })) },
      ...(s.logo !== false ? [{ x:64, y:1436, anchor:'bottom', blocks:[{ type:'logo', w:150 }] }] : []) ] };
    case 'P03': return { fond:'Espresso', els:[
      { x:96, w:808, y:700, anchor:'center', align:'CENTER', gap:24, blocks:[...ov, T(s.title, s.titleSize || 'M'), ...(s.author ? [{ type:'text', style:'surtitre', text:s.author, opacity:0.75 }] : [])] },
      ...(s.logo !== false ? [{ y:1436, anchor:'bottom', align:'CENTER', blocks:[{ type:'logo', w:150 }] }] : []) ] };
    case 'P04': return { fond:'Crème', els:[
      { x:64, y:90, w:872, gap:14, blocks:[...ov, T(s.title, s.titleSize || 'M')] },
      { x:64, w:872, after:0, dy:48, align:'CENTER', blocks:[{ type:'image', w:872, h:s.imageH || 760, radius:24, prompt:s.imagePrompt, hash:s.imageHash }] },
      ...(s.body ? [{ x:64, w:872, after:1, dy:36, blocks:[{ type:'text', style:'texteM', text:s.body }] }] : []) ] };
  }
  throw new Error(`Recette ${R} inconnue pour le format ${fmt}`);
}

// ---------------------------------------------------------------- page du mois
async function monthPage(name) {
  let page = figma.root.children.find(p => p.name === name);
  if (page) return page;
  page = figma.createPage(); page.name = name;
  const re = new RegExp('^(' + MONTHS.join('|') + ') (\\d{4})$');
  const key = n => { const m = n.match(re); return m ? (+m[2]) * 12 + MONTHS.indexOf(m[1]) : null; };
  const mine = key(name);
  const months = figma.root.children.filter(p => key(p.name) !== null && p !== page);
  let idx;
  const before = months.filter(p => key(p.name) < mine);
  if (before.length) idx = figma.root.children.indexOf(before[before.length - 1]) + 1;
  else if (months.length) idx = figma.root.children.indexOf(months[0]);
  else idx = figma.root.children.findIndex(p => p.id === LUMA.monthAnchorPageId) + 1;
  figma.root.insertChild(Math.max(idx, 0), page);
  return page;
}

// ---------------------------------------------------------------- build
// SPEC = { month:'Décembre 2026', post:{ name, format:'post'|'story'|'reel'|'tiktok'|'pin', caption?, slides:[...] } }
async function lumaBuild(SPEC) {
  await lumaFonts();
  if (SPEC.layouts) LUMA.layouts = Object.fromEntries((Array.isArray(SPEC.layouts) ? SPEC.layouts : Object.values(SPEC.layouts)).map(l => [l.code, l]));
  const page = await monthPage(SPEC.month);
  await figma.setCurrentPageAsync(page);
  const P = SPEC.post;
  // format : 'post' (Instagram 4:5), 'story' (Instagram 9:16), 'reel' / 'tiktok' (9:16, recettes S0x + zones sûres), 'pin' (Pinterest 2:3)
  const fmt = baseFormat(P.format);
  const Z = LUMA.safe[P.format] || LUMA.safe[fmt];
  const [W, H] = LUMA.size[P.format] || LUMA.size[fmt];
  const GAP = 60, PAD = 100;
  const old = page.children.find(n => n.type === 'SECTION' && n.name === P.name);
  let y0 = 0;
  if (old) { y0 = old.y; old.remove(); }
  else if (page.children.length) y0 = Math.max(...page.children.map(n => n.y + n.height)) + 300;
  const sec = figma.createSection(); sec.name = P.name; page.appendChild(sec);
  sec.x = 0; sec.y = y0;
  const ctx = { photos: [], missing: [], slideName: '' };
  const slides = [];
  for (let i = 0; i < P.slides.length; i++) {
    const s = P.slides[i];
    const r = recipe(s, fmt);
    const fond = s.fond || r.fond;
    const tone = fondClair(fond) ? 'clair' : 'sombre';
    const fr = figma.createFrame(); sec.appendChild(fr);
    fr.name = `${String(i + 1).padStart(2, '0')} — ${s.recipe}${s.label ? ' — ' + s.label : ''}`;
    fr.resize(W, H); fr.x = PAD + i * (W + GAP); fr.y = PAD; fr.fills = []; fr.clipsContent = true;
    ctx.slideName = fr.name;
    const bg = (await figma.getNodeByIdAsync(LUMA.fond[fmt][fond])).createInstance();
    fr.appendChild(bg); bg.x = 0; bg.y = 0; bg.name = 'Fond';
    if (fond === 'Photo') {
      const ph = bg.findOne(n => n.name === 'Photo');
      if (r.overlayLight || s.overlayLight) { const o = bg.findOne(n => n.name === 'Overlay'); if (o) await o.setFillStyleIdAsync(LUMA.overlayLight); }
      if (s.photoHash) ph.fills = [{ type:'IMAGE', imageHash:s.photoHash, scaleMode:'FILL' }];
      else ctx.photos.push({ slide: fr.name, targetId: ph.id, prompt: s.photoPrompt || '', w: W, h: H });
    }
    const placed = [];
    // reel / tiktok : les blocs à largeur fixe sont resserrés pour laisser libre la colonne d'icônes à droite
    const els = Z.right > LUMA.margin[fmt] ? r.els.map(el => {
      const x = el.x ?? 0;
      return el.w && el.x !== undefined && x + el.w > W - Z.right ? { ...el, w: W - Z.right - x } : el;
    }) : r.els;
    for (const el of els) placed.push(await placeElement(fr, el, tone, W, H, placed, ctx));
    // décor optionnel : étincelle en coin
    if (s.sparkleCorner) {
      const sp = await makeBlock({ type:'sparkle', kind:'Simple', opacity:0.3 }, tone, ctx);
      fr.appendChild(sp); sp.x = W - 72 - sp.width; sp.y = 72; sp.name = 'Décor';
    }
    const out = safeZoneIssues(fr, P.format);
    if (out.length) ctx.warnings = [...(ctx.warnings || []), ...out];
    slides.push({ id: fr.id, name: fr.name, fingerprint: fingerprint(fr, s, fond, r, W, H) });
  }
  // légende du post (texte de la publication) à droite des slides
  let right = PAD + P.slides.length * (W + GAP) - GAP;
  if (P.caption) {
    const c = figma.createAutoLayout('VERTICAL', { name:'Légende', itemSpacing:16 }); sec.appendChild(c);
    c.paddingTop = c.paddingBottom = c.paddingLeft = c.paddingRight = 48; c.cornerRadius = 24;
    c.fills = [{ type:'SOLID', color:{ r:1, g:1, b:1 } }];
    c.resize(720, 10); c.counterAxisSizingMode = 'FIXED'; c.primaryAxisSizingMode = 'AUTO';
    const h = await makeText('Légende du post', 'label', 'clair'); c.appendChild(h);
    const t = await makeText(P.caption, 'texteM', 'clair'); c.appendChild(t);
    t.layoutSizingHorizontal = 'FILL'; t.textAutoResize = 'HEIGHT';
    c.x = right + 100; c.y = PAD; right = c.x + c.width;
  }
  sec.resizeWithoutConstraints(right + PAD, PAD * 2 + H);
  // les photos des blocs "image" n'ont un id qu'après insertion
  const photos = ctx.photos.map(p => ({ slide: p.slide, targetId: p.targetId || (p.node && p.node.id), prompt: p.prompt, w: p.w, h: p.h }));
  const check = SPEC.check === false ? [] : await lumaCheck(slides.map(x => x.id), P.format);
  // emplacements réservés aux visuels fournis par l'équipe (target = calque à remplir plus tard)
  const missing = ctx.missing.map(m => ({ slide: m.slide, target: m.node.id, label: m.label, w: m.w, h: m.h }));
  return { pageId: page.id, sectionId: sec.id, slides, photos, missing, warnings: ctx.warnings || [], check };
}

// ---------------------------------------------------------------- zones de sécurité
function baseFormat(format) { return format === 'story' || format === 'reel' || format === 'tiktok' ? 'story' : format === 'pin' ? 'pin' : 'post'; }
// Liste les blocs (hors Fond et Décor) qui entrent dans une zone de sécurité du format. Vide = conforme.
function safeZoneIssues(fr, format) {
  const Z = LUMA.safe[format] || LUMA.safe[baseFormat(format)];
  const W = fr.width, H = fr.height, T = 2, out = [];
  const nom = { post:'post', story:'story', reel:'reel', tiktok:'TikTok', pin:'épingle' }[format] || format;
  for (const c of fr.children) {
    if (c.name === 'Fond' || c.name === 'Décor' || !c.visible || c.width === 0 || c.height === 0) continue;
    const t = c.findOne ? c.findOne(n => n.type === 'TEXT') : null;
    const label = t ? `« ${t.characters.slice(0, 30)} »` : c.name;
    const cotes = [];
    if (c.y < Z.top - T) cotes.push(`haut (${Math.round(c.y)} < ${Z.top})`);
    if (c.y + c.height > H - Z.bottom + T) cotes.push(`bas (${Math.round(H - c.y - c.height)} px du bord < ${Z.bottom})`);
    if (c.x < Z.left - T) cotes.push(`gauche (${Math.round(c.x)} < ${Z.left})`);
    if (c.x + c.width > W - Z.right + T) cotes.push(`droite (${Math.round(W - c.x - c.width)} px du bord < ${Z.right})`);
    if (cotes.length) out.push(`${fr.name} : ${label} hors zone de sécurité ${nom} — ${cotes.join(', ')}`);
  }
  return out;
}

// ---------------------------------------------------------------- empreinte d'une slide (variété, rapport créatif)
function fingerprint(fr, s, fond, r, W, H) {
  const title = fr.findOne(n => n.type === 'TEXT' && n.name === 'Titre');
  let zone = null, align = null;
  if (title) {
    const box = title.absoluteBoundingBox, frBox = fr.absoluteBoundingBox;
    const cy = (box.y - frBox.y + box.height / 2) / H;
    zone = cy < 0.36 ? 'haut' : cy > 0.64 ? 'bas' : 'milieu';
    align = title.textAlignHorizontal === 'CENTER' ? 'centre' : title.textAlignHorizontal === 'RIGHT' ? 'droite' : 'gauche';
  }
  const has = (t) => !!fr.findOne(n => n.name === t);
  return { modele: s.recipe, fond, titre: zone, alignement: align, taille: s.titleSize || null,
    photo: fond === 'Photo' || has('Photo'), panneau: !!(r.els || []).some(e => e.panel), forme: has('Forme') || has('Filet') || has('Pastille'),
    chiffre: has('Chiffre'), bulle: !!fr.findOne(n => /^Bulle/.test(n.name)), carte: !!fr.findOne(n => n.type === 'INSTANCE' && /Carte/.test(n.name || '')) };
}

// ---------------------------------------------------------------- contrôle de charte
// Vérifie chaque slide : styles de texte de la charte, taille minimale, couleurs de la palette, marges,
// débordements et textes qui se chevauchent. Renvoie la liste des écarts (vide = conforme).
async function lumaCheck(frameIds, format) {
  const styles = new Set(Object.values(LUMA.ts).map(x => x.replace(/,$/, '')));
  const palette = new Set(Object.values(LUMA.palette).map(h => h.toUpperCase()));
  const hex = (c) => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  const issues = [];
  for (const id of frameIds) {
    const fr = await figma.getNodeByIdAsync(id); if (!fr) continue;
    const W = fr.width, H = fr.height, F = fr.absoluteBoundingBox;
    const fmt = baseFormat(format);
    const M = LUMA.margin[fmt] - 2;
    const add = (msg) => issues.push(`${fr.name} : ${msg}`);
    const texts = fr.findAll(n => n.type === 'TEXT' && n.visible);
    const boxes = [];
    for (const t of texts) {
      const inInstance = (() => { let p = t.parent; while (p && p !== fr) { if (p.type === 'INSTANCE') return true; p = p.parent; } return false; })();
      if (!inInstance) {
        const ids = t.getStyledTextSegments(['textStyleId']).map(g => String(g.textStyleId).replace(/,$/, ''));
        if (ids.some(x => !styles.has(x))) add(`texte « ${t.characters.slice(0, 30)} » hors styles de la charte`);
      }
      const sizes = t.getStyledTextSegments(['fontSize']).map(g => g.fontSize);
      if (Math.min(...sizes) < LUMA.minText) add(`texte trop petit (${Math.min(...sizes)} px) « ${t.characters.slice(0, 30)} »`);
      const b = t.absoluteBoundingBox; const x = b.x - F.x, y = b.y - F.y;
      if (x < M || x + b.width > W - M) add(`texte hors marges « ${t.characters.slice(0, 30)} »`);
      if (y < 0 || y + b.height > H) add(`texte coupé « ${t.characters.slice(0, 30)} »`);
      if (!inInstance) boxes.push({ x, y, w: b.width, h: b.height, txt: t.characters.slice(0, 24) });
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], c = boxes[j];
      if (a.x < c.x + c.w - 4 && c.x < a.x + a.w - 4 && a.y < c.y + c.h - 4 && c.y < a.y + a.h - 4) add(`textes qui se chevauchent « ${a.txt} » / « ${c.txt} »`);
    }
    for (const n of fr.findAll(n => (n.type === 'RECTANGLE' || n.type === 'ELLIPSE' || n.type === 'FRAME') && n.name !== 'Photo')) {
      let p = n.parent, inInst = false; while (p && p !== fr) { if (p.type === 'INSTANCE') inInst = true; p = p.parent; }
      if (inInst || !Array.isArray(n.fills)) continue;
      for (const f of n.fills) if (f.type === 'SOLID' && f.visible !== false && !f.boundVariables?.color && !palette.has(hex(f.color))) add(`couleur hors charte ${hex(f.color)} (${n.name})`);
    }
  }
  return issues;
}

// ---------------------------------------------------------------- injection d'images
// PAIRS = [{ targetId:'I7020:1;7017:49', sourceId:'7030:5' }, ...]
// sourceId = nœud créé par generate_image (ou par upload_assets) ; il est supprimé après copie.
async function lumaInjectImages(PAIRS) {
  const done = [];
  for (const p of PAIRS) {
    const src = await figma.getNodeByIdAsync(p.sourceId);
    const tgt = await figma.getNodeByIdAsync(p.targetId);
    if (!src || !tgt) { done.push({ ...p, ok:false, error: !src ? 'source introuvable' : 'cible introuvable' }); continue; }
    const img = Array.isArray(src.fills) && src.fills.find(f => f.type === 'IMAGE');
    if (!img) { done.push({ ...p, ok:false, error:'pas de fill image sur la source' }); continue; }
    tgt.fills = [{ type:'IMAGE', imageHash: img.imageHash, scaleMode:'FILL' }];
    if (p.keepSource !== true) src.remove();
    done.push({ ...p, ok:true, hash: img.imageHash });
  }
  return done;
}

// ---------------------------------------------------------------- export pour Luma Studio (mode batch)
// Renvoie, pour chaque slide d'une section, l'id du calque Fond et les rectangles de tous les autres
// calques (blocs animés séparément par le studio vidéo).
async function lumaExportPlan(sectionId) {
  const sec = await figma.getNodeByIdAsync(sectionId);
  if (!sec || sec.type !== 'SECTION') throw new Error('Section introuvable ' + sectionId);
  let page = sec; while (page && page.type !== 'PAGE') page = page.parent;
  await figma.setCurrentPageAsync(page);
  const slides = sec.children.filter(n => n.type === 'FRAME' && /^\d\d — /.test(n.name)).sort((a, b) => a.x - b.x);
  return { pageId: page.id, slides: slides.map(fr => {
    const fond = fr.children.find(c => c.name === 'Fond');
    const blocks = fr.children.filter(c => c !== fond && c.visible)
      .map(c => ({ x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.width), h: Math.round(c.height) }))
      .filter(b => b.w > 0 && b.h > 0);
    return { frameId: fr.id, name: fr.name, fondId: fond ? fond.id : null, w: Math.round(fr.width), h: Math.round(fr.height), blocks };
  }) };
}
// Prépare l'export du premier plan. Le service d'export de Figma aplatit la transparence sur du blanc :
// on exporte donc chaque slide deux fois, Fond masqué, sur blanc ('white') puis sur noir ('black'),
// et scripts/matte.py reconstruit le PNG transparent. 'normal' remet tout en état (à faire TOUJOURS à la fin).
async function lumaExportMode(sectionId, mode) {
  const sec = await figma.getNodeByIdAsync(sectionId);
  if (!sec || sec.type !== 'SECTION') throw new Error('Section introuvable ' + sectionId);
  let page = sec; while (page && page.type !== 'PAGE') page = page.parent;
  await figma.setCurrentPageAsync(page);
  const frames = sec.children.filter(n => n.type === 'FRAME' && /^\d\d — /.test(n.name));
  for (const fr of frames) {
    const f = fr.children.find(c => c.name === 'Fond');
    if (f) f.visible = mode === 'normal';
    fr.fills = mode === 'black' ? [{ type:'SOLID', color:{ r:0, g:0, b:0 } }] : [];
  }
  return { mode, frames: frames.map(f => f.id) };
}
