// Rezepte: Textformat einlesen, Zutaten zerlegen, skalieren, Kategorien
import R1 from './data/r1.js';
import R2 from './data/r2.js';
import R3 from './data/r3.js';
import R4 from './data/r4.js';
import R5 from './data/r5.js';
import R6 from './data/r6.js';
import R7 from './data/r7.js';

/*
 Format je Rezept:
 # Titel
 @ Minuten | Kosten g/m/t | Protein | Geräte (Komma) | Saison (fr,so,he,wi oder ganz) | Tags (Komma)
 + 300 g Reis            Zutat für 4 Portionen (* = Hauptprotein, wird bei Ersatz-Portionen reduziert)
 - Schritt
 v 200 g Halloumi; 1 TL Paprikapulver | Hinweis   Ersatz-Portion (Mengen für 1 Person, vegetarisch)
 ! Tipp
*/

export const PROTEINS = {
  veg: { label: 'Vegetarisch', icon: '🥦' },
  huhn: { label: 'Hähnchen', icon: '🍗' },
  pute: { label: 'Pute', icon: '🦃' },
  rind: { label: 'Rind', icon: '🥩' },
  schwein: { label: 'Schwein', icon: '🐖' },
  hack: { label: 'Hack gemischt', icon: '🍖' },
  wurst: { label: 'Wurst', icon: '🌭' },
  fisch: { label: 'Fisch', icon: '🐟' },
  lamm: { label: 'Lamm', icon: '🐑' },
};

export const DEVICES = {
  herd: 'Herd', ofen: 'Backofen', mikro: 'Mikrowelle', grill: 'Grill (Gas/Kohle)', plancha: 'Plancha',
  wok: 'Grill-Wok', pizza: 'Pizzaplatte', dreh: 'Drehspieß', waffel: 'Waffeleisen', dutch: 'Dutch Oven',
  optigrill: 'Kontaktgrill (Optigrill)', airfryer: 'Heißluftfritteuse (Airfryer)', brot: 'Brotbackmaschine', tm: 'Küchenmaschine mit Kochfunktion (Thermomix, Monsieur Cuisine …)',
};
export const DEVICE_GROUPS = [
  ['In der Küche', ['herd', 'ofen', 'mikro', 'airfryer', 'tm', 'optigrill', 'waffel', 'brot']],
  ['Draußen & Grill', ['grill', 'plancha', 'wok', 'pizza', 'dreh', 'dutch']],
];
// Geräte, die für Abwechslung sorgen (einmal pro Woche ein Bonus)
export const SPECIAL = ['plancha', 'wok', 'pizza', 'dreh', 'waffel', 'dutch', 'optigrill', 'airfryer', 'tm'];

export const SEASONS = { fr: 'Frühling', so: 'Sommer', he: 'Herbst', wi: 'Winter' };
export const COST = { g: 1.8, m: 3.0, t: 4.5 }; // grobe Schätzung € pro Portion
export const COST_LABEL = { g: 'günstig', m: 'mittel', t: 'etwas teurer' };

export const TAGS = {
  schnell: 'schnell', leicht: 'leicht', deftig: 'deftig', grill: 'Grill', suppe: 'Suppe/Eintopf',
  kinder: 'beliebt bei allen', fett: 'eher fett', wochenende: 'Wochenend-Projekt', salat: 'Salat',
  nudeln: 'Nudeln', ofen: 'Ofengericht', resteessen: 'gut für Reste', meal: 'doppelt kochen lohnt', lowcarb: 'Low Carb',
};

const UNITS = ['g', 'kg', 'ml', 'l', 'EL', 'TL', 'Prise', 'Prisen', 'Bund', 'Dose', 'Dosen', 'Pck.', 'Zehe', 'Zehen', 'Scheibe', 'Scheiben',
  'Becher', 'Glas', 'Gläser', 'Stück', 'Kopf', 'Köpfe', 'Stange', 'Stangen', 'Handvoll', 'Msp.', 'Zweig', 'Zweige', 'Rolle', 'Rollen', 'Blatt', 'Knolle', 'Tasse'];
const UNIT_RE = new RegExp(`^(${UNITS.map((u) => u.replace('.', '\\.')).join('|')})(?=\\s)`);

export function parseAmount(s) {
  s = s.replace(',', '.');
  if (/^\d+\/\d+$/.test(s)) { const [a, b] = s.split('/'); return +a / +b; }
  if (/^\d+ \d+\/\d+$/.test(s)) { const [w, f] = s.split(' '); const [a, b] = f.split('/'); return +w + a / b; }
  if (s === '½') return 0.5;
  if (s === '¼') return 0.25;
  if (s === '¾') return 0.75;
  return parseFloat(s);
}

/** "400 g Hähnchenbrust" → {qty:400, unit:'g', name:'Hähnchenbrust'} */
export function parseIng(line) {
  let s = line.trim(), main = false;
  if (s.startsWith('*')) { main = true; s = s.slice(1).trim(); }
  const m = s.match(/^(\d+ \d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|½|¼|¾)\s*(.*)$/);
  let qty = null, unit = '', name = s;
  if (m) {
    qty = parseAmount(m[1]);
    let rest = m[2];
    const u = rest.match(UNIT_RE);
    if (u) { unit = u[1]; rest = rest.slice(u[1].length).trim(); }
    name = rest;
  }
  return { qty, unit, name, main };
}

function parseBlock(block, source) {
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
  const r = { title: lines[0].replace(/^#\s*/, ''), ing: [], steps: [], tips: [], variant: null, source };
  for (const l of lines.slice(1)) {
    const c = l[0], v = l.slice(1).trim();
    if (c === '@') {
      const [z, k, p, d, s, t] = v.split('|').map((x) => x.trim());
      r.time = +z; r.cost = k || 'm'; r.protein = p || 'veg';
      r.devices = (d === '-' ? '' : d || 'herd').split(',').map((x) => x.trim()).filter(Boolean);
      r.seasons = !s || s === 'ganz' ? [] : s.split(',').map((x) => x.trim());
      r.tags = (t || '').split(',').map((x) => x.trim()).filter(Boolean);
    } else if (c === '+') r.ing.push(parseIng(v));
    else if (c === '-') r.steps.push(v);
    else if (c === '!') r.tips.push(v);
    else if (c === 'v') {
      const [ings, note] = v.split('|');
      r.variant = { ing: ings.split(';').map((x) => parseIng(x)).filter((x) => x.name), note: (note || '').trim() };
    }
  }
  if (r.devices.includes('grill') && !r.tags.includes('grill')) r.tags.push('grill');
  if (r.time <= 30 && !r.tags.includes('schnell')) r.tags.push('schnell');
  if (r.time >= 60 && !r.tags.includes('wochenende')) r.tags.push('wochenende');
  if (r.protein === 'hack' && !r.tags.includes('fett')) r.tags.push('fett');
  return r;
}

export function slug(s) {
  return s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function parseText(text, source = 'app') {
  return text.split(/\n(?=#\s)/).map((b) => b.trim()).filter((b) => b.startsWith('#')).map((b) => parseBlock(b, source));
}

let builtIn = null;
export function builtInRecipes() {
  if (builtIn) return builtIn;
  builtIn = [R1, R2, R3, R4, R5, R6, R7].flatMap((t) => parseText(t, 'app'));
  const seen = new Set();
  for (const r of builtIn) {
    let id = slug(r.title), n = 2;
    while (seen.has(id)) id = slug(r.title) + '-' + n++;
    seen.add(id); r.id = id;
  }
  return builtIn;
}

export function emoji(r) {
  const t = r.title.toLowerCase();
  if (r.tags.includes('suppe')) return '🍲';
  if (/pizza|flammkuchen/.test(t)) return '🍕';
  if (/waffel/.test(t)) return '🧇';
  if (/burger/.test(t)) return '🍔';
  if (/wrap|taco|burrito|quesadilla|fajita/.test(t)) return '🌯';
  if (/salat/.test(t)) return '🥗';
  if (/curry/.test(t)) return '🍛';
  if (/spaghetti|nudel|pasta|penne|lasagne|tagliatelle|gnocchi|spätzle|maultasche|tortellini/.test(t)) return '🍝';
  if (/pfannkuchen|pfannekuchen|crêpe|kaiserschmarrn|milchreis|auflauf süß/.test(t)) return '🥞';
  return PROTEINS[r.protein]?.icon || '🍽️';
}

// ---------- Zutaten: Kategorien für die Einkaufsliste ----------
export const CATS = [
  ['gewuerz', 'Gewürze & Vorrat', /salz|pfeffer|pulver|paprikapulver|paprika edelsüß|paprika rosenscharf|curry|kreuzkümmel|kumin|oregano|zimt|muskat|chiliflocken|chilipulver|gewürz(?!gurke)|lorbeer|getrockne|kurkuma|garam|majoran|kümmel|cayenne|vanille|backpulver|natron|piment|nelke|sternanis|za'atar|ras el hanout|thymian getr|rosmarin getr|italienische kräuter|kräuter der provence|räucherpaprika/],
  ['tk', 'Tiefkühl', /\btk[- ]|\(tk\)|tiefgekühlt|tiefkühl/],
  ['vorrat', 'Nudeln, Reis & Konserven', /nudel|spaghetti|penne|fusilli|farfalle|tagliatelle|lasagneplatten|makkaroni|rigatoni|orzo|reis|couscous|bulgur|linsen|kichererbsen|mehl|zucker|haferflocken|quinoa|polenta|paniermehl|semmelbrösel|brühe|fond|passierte|gehackte tomaten|tomaten aus der dose|dosentomaten|kokosmilch|tomatenmark|senf|ketchup|soja|sojasauce|honig|essig|(^|\s)öl($|\s|,)|olivenöl|rapsöl|sesamöl|bohnen|mais|oliven|kapern|ajvar|pesto|sambal|sriracha|worcester|teriyaki|hoisin|erdnussbutter|erdnüsse|cashew|mandeln|walnüsse|pinienkerne|sesam|rosinen|glasnudeln|reisnudeln|mie-nudeln|udon|ramen|kartoffelpüree-pulver|speisestärke|gelatine|sirup|marmelade|nüsse|sonnenblumenkerne|kürbiskerne|chiasamen|tahin|currypaste|gnocchi aus dem regal|bbq-sauce|barbecuesauce|grillsauce|mayonnaise|remoulade|kakao|schokolade|backmischung|trockenhefe|ananas|cornflakes|austernsauce|fischsauce|salsa|misopaste|cannelloni|grieß|balsamico|rub\b|sauce|soße|hollandaise|jackfruit|körnermischung|knödel(?!brot)|sauerkraut|apfelmus|saft|gewürzgurke|chips|silberzwiebel|leinöl/],
  ['kuehl', 'Kühlregal', /milch|sahne|butter|käse|joghurt|quark|schmand|crème fraîche|creme fraiche|frischkäse|mozzarella|feta|halloumi|parmesan|gouda|emmentaler|cheddar|ricotta|mascarpone|\bei\b|eier|tofu|gnocchi|blätterteig|pizzateig|hefe|schupfnudeln|tortellini|maultaschen|spätzle|filoteig|yufka|tempeh|skyr|hirtenkäse|grillkäse|burrata|crème double|kräuterbutter|tzatziki|hummus|bergkäse|raclette|camembert|ziegenkäse|pfannkuchenteig|wan-tan|frische nudeln|gorgonzola|teig|bratling|falafel|gruyère/],
  ['fleisch', 'Fleisch & Fisch', /hähnchen|hühn|huhn|pute|truthahn|rind|schwein|hack|speck|schinken|wurst|lachs|fisch|garnelen|kassler|gyros|lamm|steak|filet|kotelett|schnitzel|keule|salami|chorizo|thunfisch|kabeljau|seelachs|forelle|bacon|leberkäse|frikadelle|ćevapčići|cevapcici|nacken|bauch|rippe|spareribs|brust|oberschenkel|flügel|wings|roulade|gulasch|braten|sucuk|merguez|würstchen|wiener|krakauer|fleischwurst|pastrami|roastbeef|tafelspitz|backfisch|matjes|scampi|muscheln|tintenfisch|calamari|pangasius|zander|dorade|makrele|sardine|sardellen|würste|aufschnitt|rippchen/],
  ['brot', 'Brot & Backwaren', /brot|brötchen|baguette|wrap|tortilla|toast|fladenbrot|pita|bun|ciabatta|naan|laugen|knäcke|croutons|focaccia|bagel|taco/],
  ['obst', 'Obst & Gemüse', /kartoffel|zwiebel|knoblauch|tomate|paprika|zucchini|möhre|karotte|gurke|salat|spinat|brokkoli|blumenkohl|pilz|champignon|lauch|porree|sellerie|kürbis|aubergine|spargel|apfel|äpfel|zitrone|limette|banane|beere|ingwer|chili|petersilie|schnittlauch|basilikum|koriander|dill|frühlingszwiebel|lauchzwiebel|avocado|erbsen|kohl|wirsing|fenchel|rote bete|radieschen|rucola|feldsalat|pastinake|mango|birne|pflaume|rhabarber|erdbeer|kräuter|minze|thymian|rosmarin|schalotte|mangold|zuckerschoten|bohnen grün|grüne bohnen|okra|rettich|kohlrabi|steckrübe|topinambur|petersilienwurzel|chicorée|endivie|romana|eisberg|lollo|pak choi|sprossen|edamame|orange|trauben|kirschen|aprikose|pfirsich|nektarine|melone|kiwi|granatapfel|maronen|esskastanien|süßkartoffel|salbei|estragon|kerbel|liebstöckel|zitronengras|rübe|beete|brunnenkresse|kresse|drillinge|suppengrün|maiskolben/],
];
export const CAT_NAMES = Object.fromEntries(CATS.map(([k, n]) => [k, n]));
CAT_NAMES.sonst = 'Sonstiges';
export const CAT_ORDER = ['obst', 'fleisch', 'kuehl', 'brot', 'vorrat', 'tk', 'sonst', 'gewuerz'];

const PANTRY = /^(salz|pfeffer|salz und pfeffer|salz, pfeffer|öl|olivenöl|rapsöl|sonnenblumenöl|zucker|mehl|essig|paprikapulver|currypulver|wasser|gemüsebrühe|brühe|senf|honig|sojasauce|muskat|zimt|oregano|chiliflocken|backpulver|speisestärke|tomatenmark|kreuzkümmel|italienische kräuter|lorbeerblatt|lorbeerblätter|cayennepfeffer|pfeffer, salz|butter zum braten|öl zum braten|kräuter der provence|majoran|thymian getrocknet|knoblauchpulver|zwiebelpulver|räucherpaprika|kurkuma|garam masala|semmelbrösel|paniermehl|balsamico|weißweinessig|apfelessig|sesamöl|worcestersauce)$/i;

export function category(name) {
  const n = name.toLowerCase();
  if (/wasser$/.test(n) && !/melone/.test(n)) return 'none';
  if (/grüne bohnen|maiskolben|brechbohnen|zuckerschoten/.test(n)) return 'obst';
  if (/schälerbsen|getrocknete/.test(n)) return 'vorrat';
  for (const [k, , re] of CATS) if (re.test(n)) return k;
  return 'sonst';
}
export const isPantry = (name) => PANTRY.test(name.toLowerCase().replace(/\s*\(.*\)$/, '').trim());

// ---------- Mengen ----------
const FRAC = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const PACK = ['Dose', 'Dosen', 'Pck.', 'Becher', 'Glas', 'Gläser', 'Rolle', 'Rollen', 'Bund', 'Kopf', 'Köpfe', 'Knolle'];
/** Menge hübsch anzeigen. shop = für den Einkauf aufrunden (ganze Packungen, halbe Stücke) */
export function fmtQty(q, unit, shop = false) {
  if (q == null) return '';
  if (shop && PACK.includes(unit)) q = Math.ceil(q - 0.05);
  else if (shop && !['g', 'ml', 'kg', 'l', 'EL', 'TL'].includes(unit)) q = Math.ceil(q * 2 - 0.1) / 2;
  if (['g', 'ml'].includes(unit)) {
    q = q >= 100 ? Math.round(q / 10) * 10 : Math.max(5, Math.round(q / 5) * 5);
    if (q >= 1000) return (q / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + (unit === 'g' ? ' kg' : ' l');
    return q + ' ' + unit;
  }
  const r = Math.round(q * 4) / 4;
  const v = r < 0.25 ? 0.25 : r;
  const w = Math.floor(v), f = +(v - w).toFixed(2);
  const txt = (w ? String(w) : '') + (f ? FRAC[f] || '' : '') || '¼';
  return unit ? `${txt} ${unit}` : txt;
}
