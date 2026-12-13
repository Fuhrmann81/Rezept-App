// Wochenplan: Wer darf was essen, Bewertung der Rezepte, Vorschläge, Einkaufsliste
import { state, isWeekend, getPlan, weekDays } from './store.js';
import { COST, SPECIAL, category, isPantry, PROTEINS } from './recipes.js';
import { addDays, todayKey } from './ui.js';
import { matchStyle } from './styles.js';

const lc = (s) => String(s || '').toLowerCase();
const words = (list) => (list || []).map((x) => lc(x).trim()).filter(Boolean);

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

/** Welche Reste (aus dem Wochenplan) stecken im Rezept? */
export function leftoverHits(r, leftovers) {
  const all = ingText(r, false);
  return words(leftovers).filter((o) => all.includes(o));
}

export function seasonOf(date) {
  const m = new Date(date + 'T12:00:00').getMonth() + 1;
  return m <= 2 || m === 12 ? 'wi' : m <= 5 ? 'fr' : m <= 8 ? 'so' : 'he';
}

const ingText = (r, withVariant = true) => [...r.ing, ...(withVariant && r.variant ? r.variant.ing : [])].map((i) => lc(i.name)).join(' | ');

/** Kann Person p das Hauptgericht essen? */
function canEatMain(p, r) {
  if (!p.allowed.includes(r.protein)) return false;
  if (p.noFat && r.tags.includes('fett')) return false;
  return true;
}

/**
 * Wie wird für diese Runde gekocht?
 * → null (geht nicht) oder {main:[ids], alt:[ids], rarelyHit, note}
 */
export function fit(r, persons) {
  if (!persons.length) return { main: [], alt: [] };
  const main = [], alt = [];
  let rarelyHit = false;
  const all = ingText(r);
  for (const p of persons) {
    for (const a of words(p.avoid)) if (all.includes(a)) return null;
    if (canEatMain(p, r)) { main.push(p.id); if (p.rarely?.includes(r.protein)) rarelyHit = true; }
    else if (r.variant && p.allowed.includes('veg')) alt.push(p.id);
    else return null;
  }
  if (!main.length) return null; // niemand isst das Hauptgericht → dann lieber etwas anderes
  return { main, alt, rarelyHit };
}

export function devicesOk(r) {
  return r.devices.every((d) => state.settings.devices[d] !== false);
}

export function personsOf(ids) { return state.persons.filter((p) => ids.includes(p.id)); }

/** Zutaten für eine Runde: skaliert, mit Ersatz-Portionen und Milch-Ersatz */
export function ingredientsFor(r, personIds) {
  const persons = personsOf(personIds);
  const f = fit(r, persons) || { main: personIds, alt: [] };
  const nMain = Math.max(1, f.main.length), nAlt = f.alt.length, n = nMain + nAlt;
  const milk = persons.find((p) => p.milk)?.milk;
  const out = r.ing.map((i) => {
    const factor = (i.main ? nMain : n) / 4;
    let name = i.name;
    if (milk && /^milch\b/i.test(name)) name = name.replace(/^milch/i, milk);
    return { ...i, name, qty: i.qty == null ? null : i.qty * factor };
  });
  const alt = nAlt && r.variant ? r.variant.ing.map((i) => ({ ...i, qty: i.qty == null ? null : i.qty * nAlt, alt: true })) : [];
  return { list: [...out, ...alt], fit: f, n };
}

export function costOf(r, n) { return (COST[r.cost] || 3) * n; }

export function avgRating(id, personIds) {
  const rs = state.ratings[id] || {};
  const v = Object.entries(rs).filter(([pid]) => !personIds || personIds.includes(pid)).map(([, s]) => s);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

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
 * ctx: {date, persons, used:Set, prevProtein, specialUsed, perMeal, offers, leftovers, ignoreTime}
 */
export function score(r, ctx) {
  if (state.dislikes.includes(r.id)) return null;
  if (!devicesOk(r)) return null;
  const persons = personsOf(ctx.persons);
  const f = fit(r, persons);
  if (!f) return null;
  if (ctx.style) {
    if (ctx.style === 'reste') { if (!leftoverHits(r, ctx.leftovers).length) return null; }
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
  const leftHits = words(ctx.leftovers).filter((o) => all.includes(o));
  if (leftHits.length) { s += 6 + 2 * (leftHits.length - 1); why.push([`Reste: ${leftHits.join(', ')}`, 'g']); }
  // Vorlieben
  if (state.favs.includes(r.id)) { s += 5; why.push(['Favorit', 'g']); }
  const avg = avgRating(r.id, ctx.persons);
  if (avg != null) s += (avg - 3) * 2.5;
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
  const last = state.history.filter((h) => h.id === r.id).map((h) => h.date).sort().pop();
  if (last) {
    const days = (new Date(ctx.date) - new Date(last)) / 864e5;
    if (days < 21) s -= 10; else if (days < 42) s -= 4;
  }
  // Budget
  const n = f.main.length + f.alt.length;
  const cost = costOf(r, n);
  if (ctx.perMeal) { const over = cost - ctx.perMeal; if (over > 0) s -= over * 2.2; else s += Math.min(2, -over * 0.5); }
  return { score: s, why, cost, fit: f };
}

/** Kandidaten für einen Tag (sortiert) */
export function candidates(plan, dayIndex, { ignoreTime = false, noStyle = false } = {}) {
  const ctx = contextFor(plan, dayIndex);
  ctx.ignoreTime = ignoreTime;
  if (noStyle) ctx.style = null;
  return state.recipes.map((r) => ({ r, res: score(r, ctx) })).filter((x) => x.res).sort((a, b) => b.res.score - a.res.score);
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
    if (i !== idx && d.recipeId && state.byId[d.recipeId]) fixedCost += costOf(state.byId[d.recipeId], d.persons.length);
    else open++;
  });
  const perMeal = plan.budget ? Math.max(0, (plan.budget - fixedCost) / Math.max(1, open)) : null;
  return { date: plan.days[idx].date, persons: plan.days[idx].persons, used, prevProtein: prev?.protein, proteinCount, tagCount, specialUsed, perMeal, offers: plan.offers, leftovers: plan.leftovers, ingCount, style: plan.days[idx].style || null };
}

/** Wählt aus den besten Kandidaten zufällig gewichtet (damit jede Woche anders) */
function choose(list) {
  const top = list.slice(0, 8);
  if (!top.length) return null;
  const min = top[top.length - 1].res.score;
  const w = top.map((x) => Math.pow(x.res.score - min + 1, 1.6));
  let t = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) { t -= w[i]; if (t <= 0) return top[i]; }
  return top[0];
}

export function suggestDay(plan, idx) {
  const day = plan.days[idx];
  if (day.skip || !day.persons.length) { day.recipeId = null; return null; }
  let list = candidates(plan, idx);
  if (!list.length) list = candidates(plan, idx, { ignoreTime: true });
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
      .sort((a, b) => costOf(state.byId[b.d.recipeId], b.d.persons.length) - costOf(state.byId[a.d.recipeId], a.d.persons.length));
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
    const f = fit(r, personsOf(d.persons));
    return s + costOf(r, f ? f.main.length + f.alt.length : d.persons.length);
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
      const e = map.get(key) || { key, name, unit: i.unit, qty: i.qty == null ? null : 0, cat, pantry: isPantry(name), uses: [] };
      if (i.qty != null && e.qty != null) e.qty += i.qty;
      if (!e.uses.includes(r.title)) e.uses.push(r.title);
      map.set(key, e);
    }
  }
  for (const x of plan.extra || []) map.set('extra|' + x, { key: 'extra|' + x, name: x, unit: '', qty: null, cat: category(x) === 'none' ? 'sonst' : category(x), pantry: false, uses: ['von Hand'], extra: true });
  return [...map.values()];
}

export function nextWeeks(monday, n) { return Array.from({ length: n }, (_, i) => addDays(monday, i * 7)); }
export { weekDays, getPlan, PROTEINS };
