// Rezepte übernehmen: aus einem Link, aus einem Foto (Texterkennung auf dem Gerät) oder aus kopiertem Text.
// Ergebnis ist immer ein Entwurf fürs Formular, den man vor dem Speichern prüft.
import { DEVICES } from './recipes.js';

/** Fremde Seiten darf der Browser nicht direkt lesen. Der Lesedienst holt die öffentliche Seite und gibt sie weiter. */
const READER = 'https://r.jina.ai/';

const clean = (s) => String(s ?? '').replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u200b\u00ad]/g, '').replace(/\s+/g, ' ').trim();
/** HTML-Reste und Zeichen wie &ouml; entfernen (DOMParser führt nichts aus) */
function plain(s) {
  s = String(s ?? '');
  for (let i = 0; i < 2 && /[<&]/.test(s); i++) s = new DOMParser().parseFromString(s.replace(/<(br|\/p|\/li|\/div)\b[^>]*>/gi, '\n'), 'text/html').body.textContent;
  return s;
}

// ---------- Zutaten ----------
const FRACTION = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 0.33, '⅔': 0.67, '⅛': 0.125 };
const UNIT_MAP = [
  [/^(gramm|gr\.?)$/i, 'g'], [/^(kilo|kilogramm)$/i, 'kg'], [/^(milliliter)$/i, 'ml'], [/^(liter)$/i, 'l'],
  [/^(esslöffel|essl\.?|el\.)$/i, 'EL'], [/^(teelöffel|teel\.?|tl\.)$/i, 'TL'], [/^(bd\.?|bunde?)$/i, 'Bund'],
  [/^(päckchen|packung(en)?|pkt\.?|pck|pkg\.?|pack\.?|pckg\.?|tüten?|beutel)$/i, 'Pck.'], [/^(messerspitzen?|msp)$/i, 'Msp.'],
  [/^(tassen)$/i, 'Tasse'], [/^(blätter)$/i, 'Blatt'], [/^(stk\.?|st\.|stücke?)$/i, 'Stück'], [/^(stiele?|stängel)$/i, 'Zweige'], [/^(knollen)$/i, 'Knolle'],
];
const KNOWN = ['g', 'kg', 'ml', 'l', 'EL', 'TL', 'Prise', 'Prisen', 'Bund', 'Dose', 'Dosen', 'Pck.', 'Zehe', 'Zehen', 'Scheibe', 'Scheiben', 'Becher', 'Glas', 'Gläser', 'Stück', 'Kopf', 'Köpfe', 'Stange', 'Stangen', 'Handvoll', 'Msp.', 'Zweig', 'Zweige', 'Rolle', 'Rollen', 'Blatt', 'Knolle', 'Tasse'];
const num = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

/** „1.5  Semmel(n)“, „2-3 Esslöffel Öl“, „1½ Pkt. Hefe“ → Schreibweise der App */
export function cleanIng(line) {
  let s = clean(line).replace(/^([-•*·▪‣–—+]|\[ ?\])\s*/, '').replace(/^(ca\.?|etwa|circa|evtl\.)\s+(?=\d)/i, '');
  s = s.replace(/^(\d+)[.,]0+(?=\s)/, '$1'); // „1.0 Prise(n)“
  // Mehrzahl in Klammern: Zwiebel(n), Zehe/n, Prise(n)
  s = s.replace(/([a-zäöüß])(\((n|en|e|er|s)\)|\/(n|en|e|er|s)\b)/gi, (m, c, _a, p, q, i) => c + (/^1\s/.test(s) && i < 14 ? '' : p || q));
  let qty = null;
  const N = '(?:\\d+\\s*[½¼¾⅓⅔⅛]|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔⅛])';
  const m = s.match(new RegExp(`^(${N})(?:\\s*(?:-|–|bis)\\s*(${N}))?\\s*(.*)$`));
  if (!m || !m[3]) return s;
  const val = (t) => {
    const f = t.match(/^(\d*)\s*([½¼¾⅓⅔⅛])$/); if (f) return +(f[1] || 0) + FRACTION[f[2]];
    const d = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/); if (d) return +(d[1] || 0) + (+d[3] ? d[2] / d[3] : 0);
    return parseFloat(/^\d{1,3}\.\d{3}$/.test(t) ? t.replace('.', '') : t.replace(',', '.'));
  };
  qty = val(m[2] || m[1]); // bei „2–3“ lieber die größere Menge einkaufen
  let rest = m[3].replace(/^x\s+/i, '');
  const w = rest.match(/^(\S+)\s+(.*)$/);
  if (w) {
    let u = UNIT_MAP.find(([re]) => re.test(w[1]))?.[1] || KNOWN.find((k) => k.toLowerCase() === w[1].toLowerCase());
    if (/^(cl|dl)$/i.test(w[1])) { qty *= /^c/i.test(w[1]) ? 10 : 100; u = 'ml'; }
    if (u) rest = `${u} ${w[2]}`;
  }
  return `${num(qty)} ${rest}`;
}

// ---------- Automatisch einordnen ----------
const NO_MEAT = /brühe|bouillon|fond\b|gewürz|vegan|veggie|vegetarisch|tofu|soja|fischsauce|gehackte[rsn]?\b|fleischtomate|würstchenbrötchen/;
const MEAT = [
  ['rind', /rinder?hack|rinderge?hacktes|tatar/], ['hack', /hack|\bmett\b/],
  ['huhn', /hähnchen|hühn|huhn|poularde|chicken/], ['pute', /\bpute|truthahn/], ['lamm', /lamm/],
  ['wurst', /wurst|würst|salami|chorizo|\bwiener\b|cabanossi|krakauer|merguez|sucuk|leberkäse/],
  ['schwein', /schwein|speck|schinken|bacon|kassler|kotelett|spareribs|pancetta|guanciale/],
  ['rind', /rind|roastbeef|steak|tafelspitz|kalb/],
  ['fisch', /fisch|lachs|kabeljau|forelle|garnele|scampi|zander|dorade|makrele|matjes|scholle|shrimp|muschel|sardelle|sardine/],
  ['schwein', /schnitzel|gulasch|braten\b|\bfleisch/],
];
export function meatOf(name) {
  const n = name.toLowerCase();
  if (NO_MEAT.test(n)) return null;
  return MEAT.find(([, re]) => re.test(n))?.[0] || null;
}
const DEV_WORDS = {
  ofen: /backofen|\bofen\b|ofenhitze|umluft|ober-?\s?\/?\s?unterhitze|überbacken|backblech/i, grill: /auf dem grill|vom grill|grillrost|holzkohle|gasgrill/i,
  airfryer: /airfryer|heißluftfritteuse/i, tm: /thermomix|varoma|monsieur cuisine|mixtopf/i, waffel: /waffeleisen/i, dutch: /dutch oven/i,
  mikro: /mikrowelle/i, optigrill: /optigrill|kontaktgrill/i, brot: /brotbackautomat|brotbackmaschine/i, plancha: /plancha/i,
  herd: /pfanne|\btopf|kochen|köcheln|anbraten|andünsten|dünsten|aufkochen|\bbraten\b|herd\b/i,
};

/** Rohdaten → Entwurf in der Form, die das Formular versteht */
export function toDraft({ title, ing = [], steps = [], time = 0, serv = 0, url = '', keywords = '' }) {
  const lines = ing.map((x) => cleanIng(plain(x))).filter((x) => x && x.length < 160);
  const meats = lines.map(meatOf);
  // Hauptzutat: die Fleischsorte mit der größten Menge (Speckwürfel machen aus Rindergulasch kein Schweinegericht)
  const weight = (l) => { const m = l.match(/^([\d,]+)\s*(kg|g)?\b/); return m ? parseFloat(m[1].replace(',', '.')) * (m[2] === 'kg' ? 1000 : m[2] === 'g' ? 1 : 120) : 1; };
  let protein = 'veg', best = 0;
  meats.forEach((p, i) => { if (p && weight(lines[i]) > best) { best = weight(lines[i]); protein = p; } });
  const st = steps.flatMap((s) => plain(s).split('\n')).map(clean).filter((s) => s.length > 2);
  title = clean(plain(title)).slice(0, 120);
  const all = `${title} ${keywords}`.toLowerCase(), txt = st.join(' ');
  let devices = Object.keys(DEVICES).filter((k) => DEV_WORDS[k]?.test(txt));
  if (!devices.length) devices = ['herd'];
  const tags = [];
  if (/suppe|eintopf/.test(title.toLowerCase())) tags.push('suppe');
  if (/salat/.test(title.toLowerCase())) tags.push('salat');
  if (/nudel|spaghetti|pasta|penne|lasagne|tagliatelle/.test(title.toLowerCase())) tags.push('nudeln');
  if (/low.?carb/.test(all)) tags.push('lowcarb');
  return {
    title, time: Math.min(600, Math.round(time)) || 30, timeKnown: !!time, cost: 'm', protein, devices, seasons: [], tags,
    ingLines: lines.map((l, i) => (meats[i] ? '*' : '') + l), steps: st, tips: [], variant: null, serv: serv || 4, servKnown: !!serv, url,
  };
}

// ---------- Link ----------
/** Erste Webadresse aus dem Text holen (beim Teilen steht oft noch Text davor) */
export function findUrl(s) {
  let t = String(s || '').match(/https?:\/\/[^\s<>"']+/i)?.[0] || String(s || '').trim().match(/^(www\.)?[\w-]+(\.[\w-]+)+(\/\S*)?$/)?.[0];
  if (!t) return null;
  if (!/^https?:/i.test(t)) t = 'https://' + t;
  try { const u = new URL(t.replace(/[).,;!]+$/, '')); return u.hostname.includes('.') ? u.href : null; } catch { return null; }
}
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
export const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** ISO-Dauer „P0DT1H25M“ → Minuten */
export function isoMinutes(s) {
  const m = String(s || '').match(/^P(?:(\d+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:[\d.]+S)?)?$/i);
  return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
function findRecipe(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 8) return null;
  if (!Array.isArray(o) && (o.recipeIngredient || o.ingredients) && (arr(o['@type']).includes('Recipe') || o.recipeInstructions)) return o;
  for (const v of Object.values(o)) { const r = findRecipe(v, depth + 1); if (r) return r; }
  return null;
}
function stepsOf(x) {
  return arr(x).flatMap((s) => {
    if (typeof s === 'string') return plain(s).split('\n');
    if (s?.itemListElement) return stepsOf(s.itemListElement);
    return s?.text ? [s.text] : typeof s?.name === 'string' ? [s.name] : [];
  });
}

/** HTML einer Rezeptseite → Entwurf. Zuerst die Rezeptdaten für Suchmaschinen, sonst der sichtbare Text. */
export function parseHtml(html, url = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const el of doc.querySelectorAll('script[type*="ld+json"]')) {
    let data; const raw = el.textContent.trim();
    try { data = JSON.parse(raw); } catch { try { data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
    const r = findRecipe(data);
    if (!r) continue;
    const serv = +(arr(r.recipeYield).map((y) => String(y?.value ?? y).match(/\d+/)?.[0]).find(Boolean) || 0);
    const time = isoMinutes(r.totalTime) || isoMinutes(r.prepTime) + isoMinutes(r.cookTime);
    const steps = stepsOf(r.recipeInstructions);
    const d = toDraft({ title: r.name || r.headline || doc.title, ing: arr(r.recipeIngredient || r.ingredients).flatMap((x) => plain(x).split('\n')), steps, time, serv: serv <= 30 ? serv : 0, url, keywords: arr(r.keywords).join(' ') });
    if (d.ingLines.length) return d;
  }
  const micro = [...doc.querySelectorAll('[itemprop="recipeIngredient"], [itemprop="ingredients"]')].map((e) => e.textContent);
  if (micro.length) {
    const g = (p) => doc.querySelector(`[itemprop="${p}"]`);
    return toDraft({
      title: g('name')?.textContent || doc.title, ing: micro, url, serv: +(g('recipeYield')?.textContent.match(/\d+/)?.[0] || 0),
      time: isoMinutes(g('totalTime')?.getAttribute('datetime') || g('totalTime')?.getAttribute('content')),
      steps: [...doc.querySelectorAll('[itemprop="recipeInstructions"]')].flatMap((e) => { const li = [...e.querySelectorAll('li, p')]; return (li.length ? li : [e]).map((x) => x.textContent); }),
    });
  }
  doc.querySelectorAll('script, style, noscript, nav, header, footer, aside, form, svg').forEach((e) => e.remove());
  doc.querySelectorAll('br, p, li, div, tr, h1, h2, h3, h4, h5, section').forEach((e) => e.append('\n'));
  const d = parsePlain((doc.querySelector('main, article') || doc.body).textContent, { strict: true });
  if (!d) return null;
  const h1 = clean(doc.querySelector('h1')?.textContent || doc.title);
  return { ...d, title: h1 || d.title, url };
}

export async function fromUrl(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 45000);
  let res, html;
  try {
    res = await fetch(READER + url, { headers: { 'x-respond-with': 'html' }, signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    html = await res.text();
  } catch { throw new Error(navigator.onLine === false ? 'Keine Internetverbindung' : 'Die Seite konnte nicht geladen werden'); } finally { clearTimeout(t); }
  if (res.status === 429) throw new Error('Gerade zu viele Anfragen – bitte in einer Minute noch einmal');
  if (!res.ok) throw new Error('Die Seite konnte nicht geladen werden');
  const d = parseHtml(html, url);
  if (!d) throw new Error('Auf der Seite wurde kein Rezept erkannt');
  return d;
}

// ---------- Freier Text (kopiert oder vom Foto) ----------
const H_ING = /^(die )?(zutaten|zutatenliste|das brauchst du|du brauchst|einkaufsliste)\b/i;
const H_STEP = /^((und )?so (geht|wird)|zubereitung|anleitung|arbeitsschritte|vorbereitung|(die )?zubereitungsschritte)\b/i;
const H_END = /^(tipps?\b|nährwerte|kommentare|bewertung(en)?\b|ähnliche rezepte|das könnte|weitere rezepte|guten appetit)/i;
const QTY = /^(ca\.?\s*)?(\d|[½¼¾⅓⅔⅛]|etwas |einige |je |eine? (prise|bund|dose|handvoll))/i;
const isIng = (l) => QTY.test(l) && l.length < 80 && !/^\d+[.)]\s/.test(l) && !/^\d+\s*(min|std|stunden|personen|portionen|kcal|°)/i.test(l);

/** strict: nur wenn Überschriften „Zutaten“ und „Zubereitung“ da sind (für Webseiten) */
export function parsePlain(text, { strict = false } = {}) {
  const lines = String(text || '').split(/\r?\n/).map(clean).map((l) => l.replace(/^[|_~]+\s*|\s*[|_~]+$/g, '')).filter((l) => /[a-zäöü0-9½¼¾]/i.test(l));
  if (!lines.length) return null;
  const iI = lines.findIndex((l) => H_ING.test(l) && l.length < 60);
  const iS = lines.findIndex((l, i) => H_STEP.test(l) && l.length < 60 && (iI < 0 || i > iI || !strict));
  if (strict && (iI < 0 || iS < 0)) return null;
  const all = lines.join('\n');
  const serv = +(all.match(/(?:für|ergibt)?\s*(?:ca\.\s*)?(\d{1,2})\s*(?:-\s*\d+\s*)?(?:personen|portionen|pers\b|port\b)/i)?.[1] || 0);
  let time = 0;
  const tm = all.match(/(?:gesamtzeit|zubereitungszeit|zeit|dauer|zubereitung)\s*:?\s*(?:ca\.?\s*)?(?:(\d+)\s*(?:std\.?|stunden?|h)\s*)?(?:(\d+)\s*min)?/i);
  if (tm && (tm[1] || tm[2])) time = (+tm[1] || 0) * 60 + (+tm[2] || 0);
  if (!time) { const x = lines.slice(0, 12).join(' ').match(/(\d{1,3})\s*min/i); if (x) time = +x[1]; }

  let ing = [], steps = [], head = [];
  const meta = (l) => /^(ca\.?\s*)?\d+\s*(min|std|stunden|personen|portionen|kcal)/i.test(l) || /^(für|ergibt|gesamtzeit|zubereitungszeit|arbeitszeit|schwierigkeit|kalorien|dauer)\b/i.test(l);
  let sec = null;
  for (const l of lines) {
    if (H_ING.test(l) && l.length < 60) { sec = 'ing'; continue; }
    if (H_STEP.test(l) && l.length < 60 && !/zeit/i.test(l.split(/\s/)[0])) { sec = 'step'; const rest = l.replace(/^[^:]*:\s*/, ''); if (rest !== l && rest.length > 15) steps.push(rest); continue; }
    if (H_END.test(l)) { if (strict && sec === 'step') break; sec = sec === 'step' ? 'end' : sec; continue; }
    if (sec === 'end') continue;
    if (meta(l)) continue;
    if (sec === 'ing' && iS < 0 && /^\d+[.)]\s+\S/.test(l)) sec = 'step';
    if (sec === 'ing') {
      // Umgebrochene Zeile gehört zur vorigen Zutat; lange Sätze sind schon die Zubereitung
      if (!QTY.test(l) && l.length > 70) { if (iS < 0) { sec = 'step'; steps.push(l); } else if (!strict) steps.push(l); }
      else if (ing.length && !QTY.test(l) && /^[a-zäöü(]/.test(l) && !/^(salz|pfeffer|öl)/i.test(l)) ing[ing.length - 1] += ' ' + l;
      else if (!/:$/.test(l)) ing.push(l);
    } else if (sec === 'step') steps.push(l);
    else if (isIng(l)) ing.push(l);
    else if (ing.length && !steps.length && l.length < 40 && !/[.:!]$|^\d/.test(l)) ing.push(l); // „Salz und Pfeffer“
    else if (ing.length) steps.push(l);
    else head.push(l);
  }
  const title = head.find((l) => /[a-zäöü]{4}/i.test(l) && l.length < 80) || '';
  if (!title && !ing.length && steps.length < 2) return null;
  if (strict && ing.length < 2) return null;
  return toDraft({ title, ing: ing.slice(0, 60), steps: joinSteps(steps), time, serv });
}

/** Umgebrochene Zeilen zu Schritten zusammensetzen: nach Nummern, sonst satzweise */
export function joinSteps(lines) {
  const numbered = lines.filter((l) => /^\d{1,2}[.)]?\s+\S/.test(l) && !isIng(l)).length >= 2 || lines.some((l) => /^1[.)]\s/.test(l));
  const txt = lines.reduce((a, l) => {
    if (numbered && /^(schritt\s*)?\d{1,2}[.):]\s*/i.test(l)) return a + '\n' + l.replace(/^(schritt\s*)?\d{1,2}[.):]\s*/i, '');
    if (/^schritt\s*\d+$/i.test(l)) return a + '\n';
    if (/[a-zäöüß]-$/.test(a) && /^[a-zäöüß]/.test(l)) return a.slice(0, -1) + l; // Silbentrennung
    return a + ' ' + l;
  }, '');
  if (numbered) return txt.split('\n').map(clean).filter(Boolean);
  // Je zwei Sätze ein Schritt; Abkürzungen wie „ca.“ oder „Min.“ beenden keinen Satz
  const sent = clean(txt).split(/(?<!\b(?:ca|min|std|evtl|bzw|ggf|z\.\s?b|inkl|etc|el|tl|gr|pck))(?<=[a-zäöüß)]{2}[.!])\s+(?=[A-ZÄÖÜ])/i).filter(Boolean);
  const out = [];
  for (const s of sent) { if (out.length && out[out.length - 1].length < 90) out[out.length - 1] += ' ' + s; else out.push(s); }
  return out;
}

// ---------- Foto ----------
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => { URL.revokeObjectURL(u); resolve(i); };
    i.onerror = () => { URL.revokeObjectURL(u); reject(new Error('Das Bild konnte nicht geöffnet werden')); };
    i.src = u;
  });
}
function draw(img, max, filter) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (filter) x.filter = filter;
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
/** Verkleinertes Bild zum Speichern beim Rezept (ca. 100–250 KB) */
export async function photoData(file) { return draw(await loadImage(file), 1200).toDataURL('image/jpeg', 0.72); }
export const safePhoto = (p) => (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p || '') ? p : '');

const wordsOf = (data) => (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
  .filter((w) => w.confidence > 30 && /[\p{L}\d½¼¾]/u.test(w.text)).map((w) => ({ ...w.bbox, text: w.text }));
const AMOUNT = /^(ca\.?|[\d.,/–-]+|[½¼¾⅓⅔]|\d*(g|kg|ml|l|cl|el|tl)|prisen?|bund|dosen?|pck\.?|stück|zehen?|etwas)$/i;

/** Seite in Spalten zerlegen (Zutaten neben der Zubereitung), Lesereihenfolge: Kopf, links, rechts */
export function splitColumns(words, depth = 0) {
  if (!words.length) return [];
  const box = [{ x0: Math.min(...words.map((w) => w.x0)), y0: Math.min(...words.map((w) => w.y0)), x1: Math.max(...words.map((w) => w.x1)), y1: Math.max(...words.map((w) => w.y1)) }];
  if (words.length < 12 || depth > 3) return box;
  const h = words.map((w) => w.y1 - w.y0).sort((a, b) => a - b)[words.length >> 1];
  const rows = (ws) => new Set(ws.map((w) => Math.round((w.y0 + w.y1) / 2 / (h * 1.6)))).size;
  // Senkrechte Lücke, die durch alle Zeilen geht. Eine reine Mengenspalte („500 g“) ist keine eigene Spalte.
  const gutter = (ws) => {
    const s = [...ws].sort((a, b) => a.x0 - b.x0);
    const gaps = [];
    for (let i = 1, end = s[0].x1; i < s.length; i++) { if (s[i].x0 - end > h * 0.8) gaps.push([s[i].x0 - end, i]); end = Math.max(end, s[i].x1); }
    for (const [, i] of gaps.sort((a, b) => b[0] - a[0])) {
      const l = s.slice(0, i), r = s.slice(i);
      if (rows(l) >= 4 && rows(r) >= 4 && l.filter((w) => AMOUNT.test(w.text)).length < l.length * 0.7) return [l, r];
    }
    return null;
  };
  // Überschrift oben geht oft über beide Spalten: Zeile für Zeile von oben abschneiden, bis eine Lücke da ist
  const byY = [...words].sort((a, b) => a.y0 - b.y0);
  let end = -Infinity;
  for (let i = 0; i < byY.length - 10; i++) {
    if (byY[i].y0 > end - h * 0.2) {
      const g = gutter(byY.slice(i));
      if (g) return [...(i ? splitColumns(byY.slice(0, i), 9) : []), ...splitColumns(g[0], depth + 1), ...splitColumns(g[1], depth + 1)];
    }
    end = Math.max(end, byY[i].y1);
  }
  return box;
}

/** Text aus Fotos lesen. Alles passiert auf dem Gerät, das Bild wird nirgendwohin geschickt. */
export async function readPhotos(files, onProgress = () => {}) {
  const base = new URL('../vendor/tesseract/', import.meta.url).href;
  let worker;
  try {
    const mod = await import('../vendor/tesseract/tesseract.esm.min.js');
    const { createWorker } = mod.default || mod;
    let n = 0;
    worker = await createWorker('deu', 1, {
      workerPath: base + 'worker.min.js', workerBlobURL: false, corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''),
      logger: (m) => { if (m.status === 'recognizing text') onProgress((n + m.progress) / files.length); },
      errorHandler: () => {},
    });
    const texts = [];
    for (const f of files) {
      const canvas = draw(await loadImage(f), 2400, 'grayscale(1)');
      const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
      if (data.confidence >= 40) {
        // Erster Durchgang liefert die Lage der Wörter, danach wird jede Spalte einzeln gelesen
        const regions = splitColumns(wordsOf(data));
        if (regions.length < 2) texts.push(data.text);
        else for (const r of regions) {
          const left = Math.max(0, r.x0 - 8), top = Math.max(0, r.y0 - 8);
          const rectangle = { left, top, width: Math.min(canvas.width, r.x1 + 8) - left, height: Math.min(canvas.height, r.y1 + 8) - top };
          texts.push((await worker.recognize(canvas, { rectangle })).data.text);
        }
      }
      n++;
    }
    // Häufige Lesefehler: „2 ELÖL“, „750 mi“
    return texts.join('\n').replace(/^(\s*[\d½¼¾,./-]+\s*)(EL|TL)(?=[A-ZÄÖÜ])/gm, '$1$2 ').replace(/ÖL(?![A-Za-zäöüß])/g, 'Öl').replace(/(\d\s*)m[iI|](?=\s)/g, '$1ml').trim();
  } catch (e) {
    console.error(e);
    throw new Error('Die Texterkennung konnte nicht gestartet werden');
  } finally { worker?.terminate(); }
}
