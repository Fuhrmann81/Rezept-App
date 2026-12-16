// Ernährungsformen, Allergien, Abneigungen und automatische Ersatzprodukte.
// Alles arbeitet über Schlüsselwörter in den Zutatennamen der Rezepte.

export const ALL_PROTEINS = ['veg', 'huhn', 'pute', 'rind', 'schwein', 'hack', 'wurst', 'fisch', 'lamm'];

/** Voreinstellungen für die Ernährungsform. Danach kann man im Detail weiter anpassen. */
export const DIETS = {
  alles: { label: 'Isst alles', icon: '🍽️', allowed: ALL_PROTEINS },
  mager: { label: 'Nur mageres Fleisch', icon: '🥗', allowed: ['veg', 'huhn', 'pute', 'rind', 'schwein', 'wurst', 'fisch', 'lamm'], noFat: true },
  ohneschwein: { label: 'Kein Schweinefleisch', icon: '🚫🐖', allowed: ['veg', 'huhn', 'pute', 'rind', 'fisch', 'lamm'], noPork: true },
  gefluegel: { label: 'Nur Geflügel & Fisch', icon: '🍗', allowed: ['veg', 'huhn', 'pute', 'fisch'], noPork: true },
  pesc: { label: 'Pescetarisch', icon: '🐟', allowed: ['veg', 'fisch'], noPork: true, hidden: true },
  veg: { label: 'Vegetarisch', icon: '🥦', allowed: ['veg'], noPork: true, hidden: true },
  vegan: { label: 'Vegan', icon: '🌱', allowed: ['veg'], noPork: true, hidden: true, vegan: true },
  frei: { label: 'Individuell', icon: '✏️' },
};

export function applyDiet(p, key) {
  const d = DIETS[key];
  p.diet = key;
  if (!d || key === 'frei') return p;
  p.allowed = [...d.allowed];
  p.noFat = !!d.noFat;
  p.noPork = !!d.noPork;
  p.noHidden = !!d.hidden; // keine versteckten tierischen Zutaten (Gelatine, Fischsauce …)
  p.vegan = !!d.vegan;
  return p;
}

// ---------- Zutaten-Erkennung ----------
const NOT_DAIRY = /kokos|hafer|soja|mandel|erdnuss|reismilch|pflanz|vegan|kakaobutter|cashew/;
const DAIRY = /milch|sahne|butter|käse|joghurt|quark|schmand|crème fraîche|creme fraiche|mozzarella|feta|halloumi|parmesan|gouda|emmentaler|cheddar|ricotta|mascarpone|skyr|burrata|crème double|tzatziki|raclette|camembert|gorgonzola|gruyère|kefir|molke|ghee|pecorino|grana padano|labneh|paneer/;
const NOT_GLUTEN = /reisnudel|glasnudel|reismehl|maismehl|kartoffelmehl|kichererbsenmehl|maisstärke|maistortilla|glutenfrei|buchweizen|kartoffelknödel|reiswaffel/;
const GLUTEN = /mehl|weizen|dinkel|roggen|gerste|nudel|spaghetti|penne|fusilli|farfalle|tagliatelle|lasagne|makkaroni|rigatoni|orzo|couscous|bulgur|grieß|paniermehl|semmelbrösel|panko|brot|brötchen|baguette|wrap|tortilla|toast|fladenbrot|pita|\bbuns?\b|ciabatta|naan|laugen|croutons|focaccia|bagel|teig|gnocchi|spätzle|maultasche|tortellini|schupfnudel|sojasauce|seitan|\bbier|knödel|yufka|cannelloni|udon|ramen|cornflakes|haferflocken|frikadelle|wan-tan|bratling|falafel|teriyaki|hoisin|ravioli/;
const EGG = /(^|[\s(])eier?($|[\s,)])|eigelb|eiweiß|eiern|mayonnaise|remoulade|aioli|eiernudel|spätzle|frische nudeln|pfannkuchenteig|maultasche|tortellini|hollandaise|baiser/;
const NOT_PORK = /geflügel|puten|rinder|hähnchen|truthahn|kalbs|lamm|vegan|veggie|vegetarisch|tofu/;
const PORK = /schwein|speck|bacon|schinken|chorizo|salami|kassler|leberkäse|\bmett\b|fleischwurst|lyoner|krakauer|schmalz|gelatine|nacken|spareribs|\bbauch|wiener|bratwurst|würstchen|mortadella|pancetta|guanciale|sucuk|cabanossi|landjäger|leberwurst|blutwurst|weißwurst|rippchen|eisbein|haxe/;
const HIDDEN_ANIMAL = /gelatine|fischsauce|sardelle|worcester|austernsauce|speck|schinken|bacon|brühe vom rind|rinderbrühe|hühnerbrühe|fleischbrühe|fond vom|kalbsfond|rinderfond|geflügelfond|fischfond|schmalz|bratensaft/;
const HONEY = /honig/;

/** Allergien / Unverträglichkeiten. swap = wird durch ein Ersatzprodukt gelöst statt das Rezept auszuschließen. */
export const ALLERGENS = {
  gluten: { label: 'Gluten', re: GLUTEN, not: NOT_GLUTEN, swap: 'gluten' },
  laktose: { label: 'Laktose', re: DAIRY, not: NOT_DAIRY, swap: 'laktose' },
  milch: { label: 'Milcheiweiß', re: DAIRY, not: NOT_DAIRY, swap: 'plant' },
  ei: { label: 'Ei', re: EGG },
  erdnuss: { label: 'Erdnüsse', re: /erdnuss|erdnüsse|satay/ },
  nuesse: { label: 'Nüsse', re: /nuss|nüsse|mandel|cashew|pistazie|pekan|macadamia|pinienkern|marzipan|nougat|pesto/, not: /muskat|kokos|erdnuss|erdnüsse/ },
  fisch: { label: 'Fisch', re: /fisch|lachs|thunfisch|kabeljau|seelachs|forelle|sardelle|sardine|makrele|matjes|hering|pangasius|zander|dorade|scholle|worcester/, protein: 'fisch' },
  krebstiere: { label: 'Krebstiere (Garnelen …)', re: /garnele|scampi|krabbe|shrimp|hummer|languste|krebs|meeresfrüchte/ },
  weichtiere: { label: 'Weichtiere (Muscheln …)', re: /muschel|tintenfisch|calamar|oktopus|austernsauce|meeresfrüchte/ },
  soja: { label: 'Soja', re: /soja|tofu|tempeh|edamame|miso|teriyaki|hoisin/ },
  sellerie: { label: 'Sellerie', re: /sellerie|suppengrün/ },
  senf: { label: 'Senf', re: /senf/ },
  sesam: { label: 'Sesam', re: /sesam|tahin|hummus/ },
};

/** Häufige Abneigungen als schnelle Auswahl */
export const DISLIKE_PICKS = ['Pilze', 'Champignons', 'Zwiebeln', 'Knoblauch', 'Paprika', 'Tomaten', 'Oliven', 'Koriander', 'Rosinen', 'Ananas', 'Rosenkohl', 'Spinat', 'Aubergine', 'Fenchel', 'Rote Bete', 'Kapern', 'Chili', 'Kokos', 'Lachs', 'Feta', 'Linsen', 'Kürbis', 'Sauerkraut', 'Leber'];

export const PORTIONS = [[0.5, 'Kleines Kind'], [0.75, 'Kind'], [1, 'Erwachsen'], [1.5, 'Großer Hunger']];

const lc = (s) => String(s || '').toLowerCase();
const hit = (name, re, not) => re.test(name) && !(not && not.test(name));
export const isDairy = (name) => hit(lc(name), DAIRY, NOT_DAIRY);

/**
 * Prüft, ob Person p diese Zutaten essen kann (Ersatzprodukte werden berücksichtigt).
 * Gibt null zurück, wenn ja, sonst den Grund (Text).
 */
export function blockReason(p, ings) {
  const avoid = (p.avoid || []).map(lc).map((x) => x.trim()).filter(Boolean);
  for (const ing of ings) {
    const n = lc(ing.name);
    for (const a of avoid) if (n.includes(a)) return `mag kein(e) ${a}`;
    for (const key of p.allergies || []) {
      const A = ALLERGENS[key];
      if (A && !A.swap && hit(n, A.re, A.not)) return `Allergie ${A.label}`;
    }
    if (p.vegan) {
      if (EGG.test(n)) return 'vegan (Ei)';
    }
    if (p.noPork && hit(n, PORK, NOT_PORK)) return 'kein Schwein';
    if (p.noHidden && hit(n, HIDDEN_ANIMAL, /vegan|gemüse/)) return 'tierische Zutat';
  }
  return null;
}

/** Welche Ersatzprodukte braucht diese Runde? */
export function swapsFor(persons) {
  const s = { gluten: false, laktose: false, plant: false, honey: false, milk: '' };
  for (const p of persons) {
    for (const k of p.allergies || []) { const A = ALLERGENS[k]; if (A?.swap) s[A.swap] = true; }
    if (p.vegan) { s.plant = true; s.honey = true; }
    if (p.milk && !s.milk) s.milk = p.milk;
  }
  if (s.plant && !s.milk) s.milk = 'Haferdrink';
  return s;
}
export const anySwap = (s) => s.gluten || s.laktose || s.plant || s.honey || !!s.milk;

const PLANT = [
  [/^(\d+\s*)?(h-)?milch\b|^vollmilch|^fettarme milch/, null], // → s.milk
  [/halloumi|grillkäse|hirtenkäse|feta|paneer/, 'Räuchertofu (statt %)'],
  [/kräuterbutter/, 'vegane Kräuterbutter'],
  [/butter/, 'vegane Butter / Margarine'],
  [/sahne|crème double/, 'Hafer-Cuisine (statt %)'],
  [/schmand|crème fraîche|creme fraiche/, 'vegane Crème fraîche'],
  [/frischkäse/, 'veganer Frischkäse'],
  [/joghurt|skyr|quark|labneh/, 'Sojajoghurt (statt %)'],
  [/tzatziki/, 'Tzatziki mit Sojajoghurt'],
  [/.*/, '% (vegane Alternative)'],
];

/** Zutatenname an die Bedürfnisse der Runde anpassen. Gibt {name, swapped} zurück. */
export function swapName(name, s) {
  const n = lc(name);
  if (s.honey && HONEY.test(n)) return { name: 'Agavendicksaft (statt Honig)', swapped: true };
  if (hit(n, DAIRY, NOT_DAIRY)) {
    if (s.milk && /^(h-)?milch\b|^vollmilch|^fettarme milch/.test(n)) return { name: name.replace(/^(h-)?milch|^vollmilch|^fettarme milch/i, s.milk), swapped: true };
    if (s.plant) {
      const [, rep] = PLANT.find(([re, r]) => r && re.test(n));
      return { name: rep.replace('%', name), swapped: true };
    }
    if (s.laktose) return { name: `${name} (laktosefrei)`, swapped: true };
  }
  if (s.gluten && hit(n, GLUTEN, NOT_GLUTEN)) return { name: `${name} (glutenfrei)`, swapped: true };
  return { name, swapped: false };
}

/** Kurzbeschreibung einer Person für Listen */
export function dietLabel(p) {
  const d = DIETS[p.diet];
  return d && p.diet !== 'frei' ? d.label : 'individuell';
}
