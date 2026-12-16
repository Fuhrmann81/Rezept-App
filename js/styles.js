// Küchen-Richtungen: Rezepte werden automatisch über Titel und Zutaten eingeordnet.
// Im Wochenplan kann man pro Tag eine Richtung vorgeben (gilt nur für diese Woche).

const lc = (s) => String(s || '').toLowerCase();

// Low Carb: keine Nudeln, Reis, Kartoffeln, Brot, Mehl, Zucker o. Ä. als nennenswerte Zutat
const CARB = /nudel|spaghetti|penne|fusilli|farfalle|tagliatelle|lasagne|makkaroni|rigatoni|orzo|cannelloni|(^|[\s-])reis\b|reis$|basmati|risotto|couscous|bulgur|kartoffel|drilling|pommes|krokette|gnocchi|spätzle|knödel|klöße|brot|brötchen|baguette|wrap|tortilla|taco|toast|pita|\bbuns?\b|ciabatta|naan|mehl|teig|haferflocken|quinoa|polenta|grieß|maultasche|tortellini|schupfnudel|linsen|kichererbsen|zucker|honig|\bmais|süßkartoffel|reisnudel|glasnudel|mie-nudel|udon|ramen|paniermehl|semmelbrösel|panko|kidney|weiße bohnen|bohnen \(dose\)|baked beans|ananas|mango|banane/;
const SMALL = ['EL', 'TL', 'Prise', 'Prisen', 'Msp.'];
export function isLowCarb(r) {
  if (r.tags.includes('lowcarb')) return true;
  return !r.ing.some((x) => !SMALL.includes(x.unit) && CARB.test(lc(x.name)) && !/grüne bohnen|blumenkohlreis|low.?carb/.test(lc(x.name)));
}

/** key → {label, icon, test(r, title, ings)} */
export const STYLES = {
  asiatisch: {
    label: 'Asiatisch', icon: '🥢',
    test: (r, t, i) => /asia|thai|(?<!grill-)wok|teriyaki|curry(?!wurst)|satay|ramen|fried rice|gebratener reis|süß-sauer|bowl|dal\b|tikka|butter chicken|mie-nudel|bami|nasi|pho\b|sushi|udon|tofu|kokos/.test(t) && !/suppe mit ingwer|möhren-ingwer|currywurst/.test(t)
      || /sojasauce|kokosmilch|currypaste|reisnudel|mie-nudel|sesamöl|fischsauce|hoisin|teriyaki|garam masala/.test(i) && !/currywurst|vom grill|spätzle|kürbissuppe/.test(t),
  },
  italienisch: {
    label: 'Italienisch', icon: '🍝',
    test: (r, t, i) => /pasta|spaghetti|penne|tagliatelle|lasagne|pizza|risotto|gnocchi|tortellini|cannelloni|bolognese|carbonara|parmigiana|saltimbocca|cacciatore|caprese|minestrone|pesto|aglio|primavera|frittata|polenta|panini|focaccia|bruschetta|arrabbiata|ravioli/.test(t),
  },
  deutsch: {
    label: 'Hausmannskost', icon: '🥔',
    test: (r, t, i) => !/gebratener|asia/.test(t) && /schnitzel|gulasch|roulade|klopse|frikadelle|hackbraten|braten|kassler|sauerkraut|spätzle|knödel|klöße|bratkartoffel|kartoffelpuffer|kartoffelsalat|pellkartoffel|salzkartoffel|eintopf|grünkohl|wirsing|currywurst|bratwurst|leberkäse|matjes|maultasche|pfannkuchen|kaiserschmarrn|tafelspitz|senfsoße|frikassee|würstchen|schupfnudel|kohlroulade|stampf|püree|pichelsteiner|steckrübe|rahm|erbsensuppe|kartoffelsuppe|hühnersuppe|kartoffel-lauch|spargel|reibekuchen|brotzeit|geschnetzelt|kotelett|müllerin|hackbällchen|nudelauflauf|zürcher|grießklößchen/.test(t),
  },
  mexikanisch: {
    label: 'Mexikanisch', icon: '🌮',
    test: (r, t, i) => /mexi|taco|burrito|fajita|quesadilla|enchilada|nacho|chili con|chili sin|chili aus|tortilla|pulled/.test(t),
  },
  orientalisch: {
    label: 'Orientalisch & Griechisch', icon: '🧆',
    test: (r, t, i) => /gyros|tzatziki|griech|kebab|döner|falafel|hummus|shakshuka|couscous|bulgur|moussaka|ćevapčići|cevapcici|kofta|tahin|halloumi|feta|\blamm|djuvec|ajvar|merguez/.test(t) || /ras el hanout|za'atar|harissa|tahin/.test(i),
  },
  suppe: { label: 'Suppe & Eintopf', icon: '🍲', test: (r, t) => r.tags.includes('suppe') || /suppe|eintopf|chili/.test(t) },
  salat: { label: 'Salat', icon: '🥗', test: (r, t) => r.tags.includes('salat') || /salat\b|salad/.test(t) && !/mit kartoffelsalat|mit gurkensalat|mit krautsalat|mit salat|bulgursalat/.test(t) },
  auflauf: { label: 'Auflauf & Ofen', icon: '🫕', test: (r, t) => /auflauf|gratin|lasagne|ofen|blech|quiche|tarte|strudel|cannelloni|moussaka|parmigiana/.test(t) },
  pfanne: { label: 'Pfanne & Wok', icon: '🍳', test: (r, t) => /pfanne|wok|geschnetzelt|stroganoff|fried rice|gebratener/.test(t) },
  nudeln: { label: 'Nudeln', icon: '🍜', test: (r, t, i) => r.tags.includes('nudeln') || /nudel|pasta|spaghetti|penne|tagliatelle|lasagne|tortellini|gnocchi|spätzle|mac and cheese|cannelloni/.test(t) },
  kartoffeln: { label: 'Mit Kartoffeln', icon: '🥔', test: (r, t, i) => /kartoffel|pommes|püree|rösti|puffer/.test(t + ' ' + i) },
  reis: { label: 'Mit Reis', icon: '🍚', test: (r, t, i) => /reis|risotto|paella|bowl/.test(t) || /(^|\| )(\w+)?reis\b/.test(i) },
  grill: { label: 'Grillen', icon: '🔥', test: (r) => r.tags.includes('grill') },
  veggie: { label: 'Vegetarisch', icon: '🥦', test: (r) => r.protein === 'veg' },
  fleisch: { label: 'Mit Fleisch', icon: '🥩', test: (r) => !['veg', 'fisch'].includes(r.protein) },
  fisch: { label: 'Fisch', icon: '🐟', test: (r) => r.protein === 'fisch' },
  schnell: { label: 'Ganz schnell (≤ 20 Min)', icon: '⚡', test: (r) => r.time <= 20 },
  leicht: { label: 'Leicht', icon: '🌿', test: (r) => r.tags.includes('leicht') || r.tags.includes('salat') },
  deftig: { label: 'Deftig', icon: '🍖', test: (r) => r.tags.includes('deftig') },
  lowcarb: { label: 'Low Carb', icon: '🥑', test: (r) => isLowCarb(r) },
  kinder: { label: 'Mögen alle (Kinder)', icon: '🧒', test: (r) => r.tags.includes('kinder') },
  reste: { label: 'Resteessen (Vorrat)', icon: '🧺', test: () => true, pantry: true },
};

const cache = new WeakMap();
function texts(r) {
  let c = cache.get(r);
  if (!c) { c = { t: lc(r.title), i: r.ing.map((x) => lc(x.name)).join(' | ') }; cache.set(r, c); }
  return c;
}

/** Passt Rezept r zur Richtung? style = key aus STYLES, 'c:<id>' für eigene Richtungen oder 'z:<Zutat>' */
export function matchStyle(r, style, custom = []) {
  if (!style) return true;
  const { t, i } = texts(r);
  if (style.startsWith('z:')) {
    const words = style.slice(2).split(',').map((x) => lc(x).trim()).filter(Boolean);
    return words.some((w) => t.includes(w) || i.includes(w));
  }
  if (style.startsWith('c:')) {
    const c = custom.find((x) => x.id === style.slice(2));
    if (!c) return true;
    return c.words.some((w) => t.includes(lc(w)) || i.includes(lc(w)));
  }
  const s = STYLES[style];
  return s ? s.test(r, t, i) : true;
}

export function styleLabel(style, custom = []) {
  if (!style) return '';
  if (style.startsWith('z:')) return `mit ${style.slice(2)}`;
  if (style.startsWith('c:')) return custom.find((x) => x.id === style.slice(2))?.name || 'eigene Richtung';
  return STYLES[style]?.label || style;
}
export function styleIcon(style) {
  return STYLES[style]?.icon || (style?.startsWith('z:') ? '🥕' : '🧭');
}
