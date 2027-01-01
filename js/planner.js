// Wochenplan: Wer darf was essen, Bewertung der Rezepte, Vorschläge, Einkaufsliste
import { state, mondayOf, isWeekend, getPlan, weekDays, activeOffers } from './store.js';
import { COST, SPECIAL, category, isPantry, PROTEINS } from './recipes.js';
import { ALLERGENS, blockReason, swapsFor, swapName, anySwap } from './diet.js';
import { matchStyle, STYLES } from './styles.js';

// ---------- Hauptzutaten (für weniger Wiederholungen in einer Woche) ----------
const COMMON = /zwiebel|knoblauch|zitrone|limette|petersilie|schnittlauch|basilikum|kräuter|ingwer|chili|koriander|dill|thymian|rosmarin|minze|salbei|kartoffel|schalotte|suppengrün|lorbeer|oregano/;
const ADJ = /^(rote|roter|rotes|grüne|grüner|grünes|gelbe|gelber|frische|frischer|frisches|kleine|kleiner|große|großer|junge|junger|tk|tk-|getrocknete|gehackte|braune|weiße|weißer|bunte|reife|kirsch-)$/;
const keyCache = new WeakMap();
/** Gemüse/Obst-Hauptzutaten eines Rezepts als kurze Schlüssel, z. B. "brokko" */
export function keyIngs(r) {
  let k = keyCache.get(r);
  if (k) return k;
  k = new Map();
  for (const i of r.ing) {
    const n = lc(i.name);
    if (category(i.name) !== 'obst' || isPantry(i.name) || COMMON.test(n)) continue;
    const w = n.replace(/\(.*?\)/g, '').split(/[\s,\/-]+/).filter((x) => x && !ADJ.test(x) && /^[a-zäöüß]{4,}/.test(x))[0];
    if (w) k.set(w.slice(0, 6), i.name.replace(/\s*\(.*\)$/, ''));
  }
  keyCache.set(r, k);
  return k;
}
import { addDays, todayKey, shuffle } from './ui.js';

const lc = (s) => String(s || '').toLowerCase();
const words = (list) => (list || []).map((x) => lc(x).trim()).filter(Boolean);

export function seasonOf(date) {
  const m = new Date(date + 'T12:00:00').getMonth() + 1;
  return m <= 2 || m === 12 ? 'wi' : m <= 5 ? 'fr' : m <= 8 ? 'so' : 'he';
}

const ingText = (r, withVariant = true) => [...r.ing, ...(withVariant && r.variant ? r.variant.ing : [])].map((i) => lc(i.name)).join(' | ');
export const portionsOf = (persons) => persons.reduce((s, p) => s + (p.portion || 1), 0);

/** Kann Person p das Hauptgericht (Fleisch/Fisch/Veggie-Hauptzutat) essen? */
function canEatMain(p, r) {
  if (!p.allowed.includes(r.protein)) return false;
  if (p.noFat && r.tags.includes('fett')) return false;
  for (const k of p.allergies || []) if (ALLERGENS[k]?.protein === r.protein) return false;
  return true;
}
const sides = (r) => r.ing.filter((i) => !i.main);

/**
 * Wie wird für diese Runde gekocht?
 * → null (geht nicht) oder {main:[ids], alt:[ids], rarelyHit}
 */
export function fit(r, persons) {
  return fitWhy(r, persons).fit;
}
/** wie fit(), zusätzlich mit Begründung, warum es nicht passt */
export function fitWhy(r, persons) {
  if (!persons.length) return { fit: { main: [], alt: [] }, why: [] };
  const main = [], alt = [], why = [];
  let rarelyHit = false;
  for (const p of persons) {
    const mainBlock = canEatMain(p, r) ? blockReason(p, r.ing) : 'Hauptzutat';
    if (!mainBlock) { main.push(p.id); if (p.rarely?.includes(r.protein)) rarelyHit = true; continue; }
    const altOk = r.variant && p.allowed.includes('veg') && !blockReason(p, [...sides(r), ...r.variant.ing]);
    if (altOk) { alt.push(p.id); continue; }
    why.push(`${p.name}: ${mainBlock === 'Hauptzutat' ? (PROTEINS[r.protein]?.label || r.protein) : mainBlock}`);
  }
  if (why.length) return { fit: null, why };
  if (!main.length) return { fit: null, why: ['niemand isst das Hauptgericht'] };
  return { fit: { main, alt, rarelyHit }, why };
}

export function devicesOk(r) {
  return r.devices.every((d) => state.settings.devices[d] === true);
}

export function personsOf(ids) { return state.persons.filter((p) => ids.includes(p.id)); }

/** Zutaten für eine Runde: nach Portionen skaliert, mit Ersatz-Portionen und Ersatzprodukten */
export function ingredientsFor(r, personIds) {
  const persons = personsOf(personIds);
  const f = fit(r, persons) || { main: personIds, alt: [] };
  const nMain = Math.max(0.5, portionsOf(personsOf(f.main))), nAlt = portionsOf(personsOf(f.alt)), n = nMain + nAlt;
  const sw = swapsFor(persons);
  const swaps = [];
  const conv = (i, qty) => {
    const s = swapName(i.name, sw);
    if (s.swapped) swaps.push(s.name);
    return { ...i, name: s.name, orig: s.swapped ? i.name : null, qty };
  };
  const out = r.ing.map((i) => conv(i, i.qty == null ? null : i.qty * (i.main ? nMain : n) / 4));
  const alt = nAlt && r.variant ? r.variant.ing.map((i) => ({ ...conv(i, i.qty == null ? null : i.qty * nAlt), alt: true })) : [];
  return { list: [...out, ...alt], fit: f, n: Math.round(n * 100) / 100, people: persons.length, swaps };
}

/** Wie viele Ersatzprodukte bräuchte diese Runde? (für eine kleine Abwertung) */
function swapCount(r, persons) {
  const sw = swapsFor(persons);
  if (!anySwap(sw)) return 0;
  return r.ing.filter((i) => swapName(i.name, sw).swapped).length;
}

// ---------- Vorrat ----------
const stem = (w) => { w = lc(w).trim(); if (w === 'eier') return 'ei'; return w.length > 5 ? w.replace(/(en|er|n|e|s)$/, '') : w; };
/** Passt ein Vorrats-Eintrag zu diesem Zutatennamen? */
export function pantryMatches(ingName, item) {
  const n = lc(ingName), st = stem(item.name);
  if (!st) return false;
  if (st.length >= 4) return n.includes(st);
  return new RegExp(`(^|[\\s(-])${st.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s,)-]|er\\b)`).test(n);
}
export function pantryItemFor(ingName) { return state.pantry.find((x) => pantryMatches(ingName, x)) || null; }
/** Welche Vorrats-Einträge nutzt ein Rezept? */
export function pantryHits(r) {
  const ings = r.ing.filter((i) => !isPantry(i.name));
  return state.pantry.filter((x) => ings.some((i) => pantryMatches(i.name, x)));
}

export function costOf(r, n) { return (COST[r.cost] || 3) * n; }

// ---------- Daumen & Geschmack ----------
const clamp = (x, m) => Math.max(-m, Math.min(m, x));
/**
 * Daumen derer, die mitessen. 👍 gibt Punkte. 👎 wirkt erst beim Auslosen (siehe choose): Ein Punktabzug
 * würde das Gericht ganz verdrängen, es soll aber nur seltener kommen (gesperrt wird über „Nie mehr vorschlagen“).
 */
function thumbs(id, persons) {
  const t = state.thumbs[id] || {};
  const up = persons.filter((p) => t[p.id] === 1), down = persons.filter((p) => t[p.id] === -1);
  return { up, down, pts: Math.min(8, up.length * 4) };
}

// Merkmale, an denen „ähnliche Gerichte“ erkannt werden: Richtung, Fleisch-/Fischart, Hauptzutaten
const TASTE_STYLES = ['italienisch', 'asiatisch', 'deutsch', 'mexikanisch', 'orientalisch', 'suppe', 'salat', 'auflauf', 'nudeln', 'kartoffeln', 'reis', 'grill'];
const featCache = new WeakMap();
function features(r) {
  let f = featCache.get(r);
  if (f) return f;
  f = new Map(TASTE_STYLES.filter((k) => matchStyle(r, k)).map((k) => ['s:' + k, STYLES[k].label]));
  if (r.protein !== 'veg') f.set('p:' + r.protein, PROTEINS[r.protein]?.label || r.protein);
  for (const [k, name] of keyIngs(r)) f.set('i:' + k, name);
  featCache.set(r, f);
  return f;
}
let taste = { rev: -1, by: {} };
/** Was mag eine Person? Map Merkmal → {label, lean −1…1, n}. Zählt erst ab zwei bewerteten Gerichten. */
export function tasteOf(pid) {
  if (taste.rev !== state.tasteRev) taste = { rev: state.tasteRev, by: {} };
  if (taste.by[pid]) return taste.by[pid];
  const sum = new Map();
  for (const [id, t] of Object.entries(state.thumbs)) {
    const r = t[pid] && state.byId[id];
    if (!r) continue;
    for (const [k, label] of features(r)) {
      const e = sum.get(k) || { label, sum: 0, n: 0 };
      e.sum += t[pid]; e.n++; sum.set(k, e);
    }
  }
  const out = new Map();
  for (const [k, e] of sum) if (e.n >= 2 && e.sum) out.set(k, { label: e.label, lean: e.sum / (e.n + 2), n: e.n });
  return (taste.by[pid] = out);
}
/** Gelernte Vorliebe der Mitesser für ein Gericht: kleiner Auf- oder Abschlag mit Begründung */
function learned(r, persons) {
  let pts = 0;
  const byLabel = new Map();
  for (const p of persons) {
    const t = tasteOf(p.id);
    if (!t.size) continue;
    let own = 0;
    for (const [k, label] of features(r)) {
      const e = t.get(k);
      if (!e || (k.startsWith('p:') && !p.allowed.includes(r.protein))) continue;
      own += e.lean * 3;
      byLabel.set(label, (byLabel.get(label) || 0) + e.lean);
    }
    pts += clamp(own, 2);
  }
  pts = clamp(pts, 4);
  const labels = [...byLabel].filter(([, v]) => v * pts > 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2).map(([l]) => l);
  return { pts, labels };
}
/** Daumen + Gelerntes zusammen, z. B. für die Ideen im Vorrat */
export const likePoints = (r, persons) => { const t = thumbs(r.id, persons); return t.pts - 6 * t.down.length + learned(r, persons).pts; };

/** Wetter eines Tages aus dem Speicher */
export function weatherOn(date) {
  const w = state.weather;
  if (!w?.days) return null;
  return w.days.find((d) => d.date === date) || null;
}
export function weatherMood(wx) {
  if (!wx) return null;
  const s = state.settings;
  return {
    grill: wx.tmax >= s.grillFrom && wx.rain < 45,
    hot: wx.tmax >= s.hotFrom,
    cold: wx.tmax <= s.coldBelow,
    wet: wx.rain >= 60,
  };
}

/**
 * Punkte für ein Rezept an einem Tag. Gibt {score, why[]} oder null (ausgeschlossen).
 * ctx: {date, persons, used:Set, prevProtein, specialUsed, perMeal, offers, ignoreTime}
 */
export function score(r, ctx) {
  if (state.dislikes.includes(r.id)) return null;
  if (!devicesOk(r)) return null;
  const persons = personsOf(ctx.persons);
  const f = fit(r, persons);
  if (!f) return null;
  if (ctx.style) {
    if (ctx.style === 'reste') { if (!pantryHits(r).length) return null; }
    else if (!matchStyle(r, ctx.style, state.settings.customStyles || [])) return null;
  }
  const weekend = isWeekend(ctx.date);
  const maxT = weekend ? state.settings.maxWeekend : state.settings.maxWeekday;
  if (!ctx.ignoreTime && r.time > maxT) return null;
  let s = 10;
  const why = [];
  // Saison
  const season = seasonOf(ctx.date);
  if (r.seasons.length) {
    if (r.seasons.includes(season)) { s += 3; why.push(['Saison', 'g']); } else s -= 12;
  }
  // Wetter
  const mood = weatherMood(weatherOn(ctx.date));
  const isGrill = r.tags.includes('grill');
  if (mood) {
    if (mood.grill && isGrill) { s += 9; why.push(['Grillwetter', 'g']); }
    if (!mood.grill && isGrill) s -= mood.wet ? 10 : 6;
    if (mood.hot) { if (r.tags.includes('leicht') || r.tags.includes('salat')) { s += 6; why.push(['leicht bei Hitze', 'g']); } if (r.tags.includes('deftig') || r.tags.includes('suppe')) s -= 8; }
    if (mood.cold && (r.tags.includes('deftig') || r.tags.includes('suppe'))) { s += 5; why.push(['wärmt', 'g']); }
    if (mood.cold && r.tags.includes('salat')) s -= 5;
  } else {
    // ohne Wetterdaten: Jahreszeit als Ersatz
    if (isGrill) s += season === 'so' ? 3 : season === 'wi' ? -8 : -2;
    if (season === 'wi' && (r.tags.includes('deftig') || r.tags.includes('suppe'))) s += 3;
    if (season === 'so' && (r.tags.includes('leicht') || r.tags.includes('salat'))) s += 3;
  }
  // Wochentag vs. Wochenende
  if (weekend && (r.time >= 45 || r.tags.includes('wochenende'))) { s += 3; why.push(['Wochenende', '']); }
  if (!weekend && r.time <= 20) s += 2;
  // Angebote & Reste
  const all = ingText(r, false);
  const offerHits = words(ctx.offers).filter((o) => all.includes(o));
  if (offerHits.length) { s += 5 + 2 * (offerHits.length - 1); why.push([`Angebot: ${offerHits.join(', ')}`, 'g']); }
  const ph = pantryHits(r);
  if (ph.length) {
    const soon = ph.filter((x) => x.soon);
    s += soon.length * 7 + (ph.length - soon.length) * 2.5;
    why.push([`${soon.length ? 'Muss weg' : 'Vorrat'}: ${ph.map((x) => x.name).join(', ')}`, 'g']);
  }
  const sc = swapCount(r, persons);
  if (sc) s -= Math.min(4, sc * 0.7);
  // Vorlieben
  if (state.favs.includes(r.id)) { s += 5; why.push(['Favorit', 'g']); }
  const th = thumbs(r.id, persons);
  s += th.pts;
  const names = (l) => l.map((p) => p.name).join(', ');
  if (th.up.length) why.push([`👍 ${names(th.up)}`, 'g', 'thumb']);
  if (th.down.length) why.push([`👎 ${names(th.down)}`, 'w', 'thumb']);
  const le = learned(r, persons);
  s += le.pts;
  if (le.labels.length && Math.abs(le.pts) >= 1) why.push([`${le.pts > 0 ? 'mögt ihr' : 'mögt ihr weniger'}: ${le.labels.join(', ')}`, le.pts > 0 ? 'g' : 'w']);
  if (f.rarelyHit) s -= 4;
  if (f.alt.length) { s -= 1.5 * f.alt.length + (f.alt.length > f.main.length ? 6 : 0); why.push(['mit Ersatz-Portion', '']); }
  // Abwechslung
  if (ctx.used?.has(r.id)) return null;
  if (ctx.prevProtein && ctx.prevProtein === r.protein && r.protein !== 'veg') s -= 5;
  const pc = ctx.proteinCount?.[r.protein] || 0;
  if (r.protein !== 'veg' && pc >= 2) s -= 4 * (pc - 1);
  if (r.protein === 'veg' && pc >= 2) s -= 3 * (pc - 1);
  for (const t of ['suppe', 'nudeln', 'salat', 'grill']) {
    const n = ctx.tagCount?.[t] || 0;
    if (r.tags.includes(t) && n >= (t === 'grill' ? 3 : 1)) s -= (t === 'suppe' ? 6 : 3) * n;
  }
  // gleiche Gemüse-Hauptzutat schon an anderen Tagen dieser Woche? (z. B. dreimal Brokkoli)
  if (ctx.ingCount) {
    const rep = [...keyIngs(r)].filter(([k]) => ctx.ingCount[k]);
    if (rep.length) {
      s -= Math.min(10, rep.reduce((a, [k]) => a + 3.5 * ctx.ingCount[k], 0));
      why.push([`schon diese Woche: ${rep.map(([, n]) => n).join(', ')}`, 'w']);
    }
  }
  const special = r.devices.find((d) => SPECIAL.includes(d));
  if (special && !ctx.specialUsed?.has(special)) s += 1.5;
  // zuletzt gekocht oder in einer früheren Woche eingeplant (nicht jeder tippt auf „gekocht“)
  const last = lastOn(r.id, ctx.date);
  let recent = false;
  if (last) {
    const days = (new Date(ctx.date) - new Date(last)) / 864e5;
    recent = days < 21;
    if (days < 21) s -= 10; else if (days < 42) s -= 4;
  }
  // Budget
  const n = portionsOf(persons);
  const cost = costOf(r, n);
  if (ctx.perMeal) { const over = cost - ctx.perMeal; if (over > 0) s -= over * 2.2; else s += Math.min(2, -over * 0.5); }
  return { score: s, why, cost, fit: f, up: th.up.length, down: th.down.length, recent };
}
function lastOn(id, date) {
  const week = mondayOf(date);
  let last = null;
  for (const h of state.history) if (h.id === id && (!last || h.date > last)) last = h.date;
  for (const [w, p] of Object.entries(state.plans)) {
    if (w >= week || addDays(w, 48) < date) continue;
    for (const d of p.days) if (d.recipeId === id && !d.skip && (!last || d.date > last)) last = d.date;
  }
  return last;
}

const rank = (x) => x.res.score - 6 * x.res.down; // 👎 weiter unten in der Vorschlagsliste
/** Kandidaten für einen Tag (sortiert) */
export function candidates(plan, dayIndex, { ignoreTime = false, noStyle = false } = {}) {
  const ctx = contextFor(plan, dayIndex);
  ctx.ignoreTime = ignoreTime;
  if (noStyle) ctx.style = null;
  return state.recipes.map((r) => ({ r, res: score(r, ctx) })).filter((x) => x.res).sort((a, b) => rank(b) - rank(a));
}

function contextFor(plan, idx) {
  const used = new Set(plan.days.filter((d, i) => i !== idx && d.recipeId).map((d) => d.recipeId));
  const prev = plan.days[idx - 1]?.recipeId && state.byId[plan.days[idx - 1].recipeId];
  const proteinCount = {}, tagCount = {}, ingCount = {}; const specialUsed = new Set();
  plan.days.forEach((d, i) => {
    if (i === idx || !d.recipeId) return;
    const r = state.byId[d.recipeId]; if (!r) return;
    for (const k of keyIngs(r).keys()) ingCount[k] = (ingCount[k] || 0) + 1;
    proteinCount[r.protein] = (proteinCount[r.protein] || 0) + 1;
    r.tags.forEach((t) => { tagCount[t] = (tagCount[t] || 0) + 1; });
    r.devices.forEach((x) => specialUsed.add(x));
  });
  // Budget pro Mahlzeit: was nach den festen Tagen übrig bleibt
  let fixedCost = 0, open = 0;
  plan.days.forEach((d, i) => {
    if (d.skip || !d.persons.length) return;
    if (i !== idx && d.recipeId && state.byId[d.recipeId]) fixedCost += costOf(state.byId[d.recipeId], portionsOf(personsOf(d.persons)));
    else open++;
  });
  const perMeal = plan.budget ? Math.max(0, (plan.budget - fixedCost) / Math.max(1, open)) : null;
  return { date: plan.days[idx].date, persons: plan.days[idx].persons, used, prevProtein: prev?.protein, proteinCount, tagCount, specialUsed, perMeal, offers: activeOffers(plan), ingCount, style: plan.days[idx].style || null };
}

/** Wählt aus den besten Kandidaten zufällig gewichtet (damit jede Woche anders) */
function choose(list) {
  // 👎 nimmt nur an etwa jeder vierten Auslosung teil (bei zweien an jeder sechzehnten)
  let pool = list.filter((x) => !x.res.down || Math.random() < 0.25 ** x.res.down);
  if (!pool.length) pool = list;
  pool = [...pool].sort((a, b) => b.res.score - a.res.score);
  const top = pool.slice(0, 8);
  if (!top.length) return null;
  const min = top[top.length - 1].res.score;
  // Dazu ein 👍-Gericht, das es knapp nicht unter die besten geschafft hat und länger nicht dran war – sonst käme es nie
  top.push(...shuffle(pool.slice(8).filter((x) => x.res.up && !x.res.recent && x.res.score >= min - 8)).slice(0, 1));
  const w = top.map((x) => Math.pow(Math.max(0, x.res.score - min) + 1, 1.6));
  let t = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) { t -= w[i]; if (t <= 0) return top[i]; }
  return top[0];
}

/** avoid: Rezept, das nicht gleich wieder kommen soll (beim Wunsch nach etwas anderem) */
export function suggestDay(plan, idx, { avoid = null } = {}) {
  const day = plan.days[idx];
  if (day.skip || !day.persons.length) { day.recipeId = null; return null; }
  const find = (opt) => candidates(plan, idx, opt).filter((x) => x.r.id !== avoid);
  let list = find();
  if (!list.length) list = find({ ignoreTime: true });
  const c = choose(list);
  day.recipeId = c ? c.r.id : null;
  return c;
}

/** Ganze Woche (nicht festgehaltene Tage) neu planen */
export function suggestWeek(plan, today = todayKey()) {
  const free = (d) => !d.locked && !(d.date < today && d.recipeId);
  plan.days.forEach((d) => { if (free(d)) d.recipeId = null; });
  // Wochenende zuerst (mehr Auswahl), dann Wochentage – Abfolge zufällig gemischt für Abwechslung
  const order = plan.days.map((_, i) => i).sort((a, b) => (isWeekend(plan.days[b].date) - isWeekend(plan.days[a].date)) || Math.random() - 0.5);
  for (const i of order) if (!plan.days[i].locked && !plan.days[i].recipeId && plan.days[i].date >= today) suggestDay(plan, i);
  // Budget nachbessern: teuerste offene Tage gegen günstigere tauschen
  for (let k = 0; k < 4 && plan.budget && weekCost(plan) > plan.budget; k++) {
    const open = plan.days.map((d, i) => ({ d, i })).filter((x) => x.d.recipeId && !x.d.locked && x.d.date >= today)
      .sort((a, b) => costOf(state.byId[b.d.recipeId], portionsOf(personsOf(b.d.persons))) - costOf(state.byId[a.d.recipeId], portionsOf(personsOf(a.d.persons))));
    if (!open.length) break;
    const { d, i } = open[0];
    const cur = state.byId[d.recipeId];
    const cheaper = candidates(plan, i).filter((x) => COST[x.r.cost] < COST[cur.cost]);
    if (cheaper.length) d.recipeId = choose(cheaper).r.id; else break;
  }
}

export function weekCost(plan) {
  return plan.days.reduce((s, d) => {
    const r = d.recipeId && state.byId[d.recipeId];
    if (!r || d.skip) return s;
    return s + costOf(r, portionsOf(personsOf(d.persons)));
  }, 0);
}

// ---------- Einkaufsliste ----------
const normName = (n) => n.replace(/\s*\((?:optional|nach geschmack|zum servieren)\)/i, '').trim();
export function shoppingList(plan, fromDate) {
  const map = new Map();
  for (const d of plan.days) {
    if (d.skip || !d.recipeId || (fromDate && d.date < fromDate)) continue;
    const r = state.byId[d.recipeId];
    if (!r) continue;
    const { list } = ingredientsFor(r, d.persons);
    for (const i of list) {
      const name = normName(i.name);
      const cat = category(name);
      if (cat === 'none') continue;
      const key = (name.toLowerCase() + '|' + (i.qty == null ? '-' : i.unit));
      const e = map.get(key) || { key, name, unit: i.unit, qty: i.qty == null ? null : 0, cat, pantry: isPantry(i.orig ? normName(i.orig) : name), uses: [] };
      if (i.qty != null && e.qty != null) e.qty += i.qty;
      if (!e.uses.includes(r.title)) e.uses.push(r.title);
      map.set(key, e);
    }
  }
  // Was ist schon im Vorrat?
  for (const e of map.values()) {
    if (e.pantry) continue;
    const have = pantryItemFor(e.name);
    if (!have) continue;
    e.have = have;
    if (have.qty != null && e.qty != null && have.unit === e.unit && have.qty < e.qty) { e.need = e.qty - have.qty; }
    else e.covered = true;
  }
  for (const x of plan.extra || []) map.set('extra|' + x, { key: 'extra|' + x, name: x, unit: '', qty: null, cat: category(x) === 'none' ? 'sonst' : category(x), pantry: false, uses: ['von Hand'], extra: true });
  return [...map.values()];
}

export function nextWeeks(monday, n) { return Array.from({ length: n }, (_, i) => addDays(monday, i * 7)); }
export { weekDays, getPlan, PROTEINS };
