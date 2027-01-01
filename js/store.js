// Zustand der App: Einstellungen, Personen, Wochenpläne, Bewertungen. Alles lokal in IndexedDB.
import * as db from './db.js';
import { builtInRecipes, parseText, slug } from './recipes.js';
import { todayKey, addDays, uid } from './ui.js';
import { applyDiet } from './diet.js';
import { CONFIG } from './config.js';

export const COLORS = ['#2563eb', '#db2777', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#be123c', '#4b5563', '#0d9488'];

/** Neue Person mit allen Feldern */
export function newPerson(name = '', i = 0) {
  return applyDiet({ id: 'p' + uid(), name, color: COLORS[i % COLORS.length], allowed: [], noFat: false, noPork: false, noHidden: false, vegan: false, rarely: [], milk: '', avoid: [], allergies: [], portion: 1, usual: true }, 'alles');
}
/** Ältere Daten (z. B. Backup aus der ersten Rezept-App) auf das neue Format bringen */
function normPerson(p, i) {
  const n = { ...newPerson(p.name, i), ...p };
  n.allergies ||= []; n.avoid ||= []; n.rarely ||= [];
  if (!n.diet) n.diet = 'frei';
  if (n.portion == null) n.portion = 1;
  return n;
}

// Märkte mit Link zum aktuellen Prospekt. Links lassen sich in den Einstellungen ändern.
export const STORE_PRESETS = [
  ['Aldi Süd', 'https://www.aldi-sued.de/prospekte'],
  ['Aldi Nord', 'https://www.aldi-nord.de/prospekte.html'],
  ['Lidl', 'https://www.lidl.de/c/online-prospekte/s10005610'],
  ['Penny', 'https://www.penny.de/angebote'],
  ['Netto', 'https://www.netto-online.de/filialangebote'],
  ['Norma', 'https://www.norma-online.de/de/angebote/'],
  ['Rewe', 'https://www.rewe.de/angebote/'],
  ['Edeka', 'https://www.edeka.de/eh/angebote.jsp'],
  ['Kaufland', 'https://filiale.kaufland.de/angebote/uebersicht.html'],
  ['Hit', 'https://www.hit.de/'],
  ['Globus', 'https://www.globus.de/'],
  ['Marktkauf', 'https://www.marktkauf.de/'],
  ['tegut', 'https://www.tegut.com/angebote.html'],
  ['Famila', 'https://www.famila.de/'],
  ['Wasgau', 'https://www.wasgau-ag.de/'],
];
export const storeUrl = (name) => STORE_PRESETS.find(([n]) => n === name)?.[1] || '';

export const DEFAULT_SETTINGS = {
  setupDone: false,
  household: '',
  budget: 80, // € pro Woche, im Wochenplan änderbar
  meal: 'Mittagessen',
  cookDays: [true, true, true, true, true, true, true], // Mo … So
  maxWeekday: 30, maxWeekend: 90,
  place: null, // {name, lat, lon}
  stores: [], // [{name, url}]
  defaultStore: '', // leer = erster Markt der Liste
  itemStore: {}, // gemerkte Zuordnung Zutat -> Markt
  shopBy: 'store', // Einkaufszettel nach Markt oder Abteilung
  customStyles: [], // eigene Richtungen [{id, name, words}]
  devices: { herd: true, ofen: true, mikro: true },
  grillFrom: 17, hotFrom: 26, coldBelow: 8,
};

export const state = {
  settings: null, persons: [], pantry: [], plans: {}, favs: [], dislikes: [], thumbs: {}, tasteRev: 0, history: [], own: [], shopping: {}, weather: null,
  recipes: [], byId: {},
};

export async function load() {
  const rows = await db.getAll();
  const kv = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const pre = CONFIG.preset;
  state.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(pre ? structuredClone(pre.settings) : {}), ...(kv.settings || {}) };
  state.settings.devices = kv.settings?.devices || { ...(pre?.settings.devices || DEFAULT_SETTINGS.devices) };
  let persons = kv.persons;
  if (pre) {
    // Voreingestellte App: keine Einrichtung nötig. Daten der alten Version (1.x) werden übernommen.
    if (!kv.settings || kv.settings.setupDone === undefined) {
      state.settings.setupDone = true;
      if (!kv.settings?.stores?.length) state.settings.stores = structuredClone(pre.settings.stores);
      await db.put('settings', state.settings);
    }
    if (!persons) { persons = structuredClone(pre.persons); await db.put('persons', persons); }
  }
  state.persons = (persons || []).map(normPerson);
  state.pantry = kv.pantry || [];
  state.favs = kv.favs || [];
  state.dislikes = kv.dislikes || [];
  state.thumbs = kv.thumbs || thumbsFromStars(kv.ratings);
  if (!kv.thumbs) await db.put('thumbs', state.thumbs);
  state.history = kv.history || [];
  state.own = kv.own || [];
  state.weather = kv.weather || null;
  state.lastBackup = kv.lastBackup || 0;
  state.plans = {};
  for (const r of rows) if (r.key.startsWith('plan:')) state.plans[r.key.slice(5)] = r.value;
  await migrateLeftovers();
  buildIndex();
}

/** Bis 2.3 gab es Sterne pro Person: 4–5 Sterne → 👍, 1–2 Sterne → 👎, 3 Sterne = neutral */
function thumbsFromStars(ratings = {}) {
  const out = {};
  for (const [id, rs] of Object.entries(ratings || {})) {
    for (const [pid, s] of Object.entries(rs || {})) if (s && s !== 3) (out[id] ||= {})[pid] = s > 3 ? 1 : -1;
  }
  return out;
}

/** Alte „Reste“-Liste im Wochenplan (Rezept-App 1.x) wandert in den Vorrat */
async function migrateLeftovers() {
  const cur = mondayOf();
  for (const [w, p] of Object.entries(state.plans)) {
    if (!('leftovers' in p)) continue;
    if (w >= cur) for (const x of p.leftovers || []) if (!state.pantry.some((y) => y.name.toLowerCase() === String(x).toLowerCase())) state.pantry.push({ id: uid(), name: String(x), qty: null, unit: '', soon: true, added: todayKey() });
    delete p.leftovers;
    await db.put('plan:' + w, p);
  }
  await db.put('pantry', state.pantry);
}

export function buildIndex() {
  const own = state.own.map((o) => {
    const r = parseText(o.text, 'own')[0];
    if (!r) return null;
    r.id = o.id; r.ownText = o.text; r.url = o.url || ''; r.photos = o.photos || [];
    return r;
  }).filter(Boolean);
  state.recipes = [...builtInRecipes(), ...own];
  state.byId = Object.fromEntries(state.recipes.map((r) => [r.id, r]));
  state.tasteRev++;
}

export const save = (key) => db.put(key, state[key]);
export const savePlan = (week) => db.put('plan:' + week, state.plans[week]);

// ---------- Wochen ----------
export function mondayOf(key = todayKey()) {
  const d = new Date(key + 'T12:00:00');
  const wd = (d.getDay() + 6) % 7;
  return addDays(key, -wd);
}
export const weekDays = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export const isWeekend = (key) => [0, 6].includes(new Date(key + 'T12:00:00').getDay());
export const DAYNAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export const dayName = (key) => DAYNAMES[new Date(key + 'T12:00:00').getDay()];
export function fmtDay(key) { const d = new Date(key + 'T12:00:00'); return `${d.getDate()}.${d.getMonth() + 1}.`; }

export function getPlan(monday) {
  if (!state.plans[monday]) {
    const usual = state.persons.filter((p) => p.usual).map((p) => p.id);
    const cook = state.settings.cookDays;
    state.plans[monday] = {
      week: monday, budget: state.settings.budget, offers: [], extra: [], checked: {}, have: {},
      ...(Array.isArray(state.plans[addDays(monday, -7)]?.stores) ? { stores: [...state.plans[addDays(monday, -7)].stores] } : {}),
      days: weekDays(monday).map((date, i) => ({ date, persons: [...usual], recipeId: null, locked: false, skip: cook[i] === false })),
    };
  }
  return state.plans[monday];
}

// ---------- Märkte pro Woche ----------
/** Märkte, bei denen in dieser Woche eingekauft wird (Teilmenge der Märkte aus den Einstellungen) */
export function weekStores(plan) {
  const all = state.settings.stores.map((x) => x.name);
  if (!Array.isArray(plan.stores)) return all;
  const sel = plan.stores.filter((n) => all.includes(n));
  return sel.length ? sel : all;
}
/** Angebote, die zu den Märkten dieser Woche gehören (Angebote ohne Markt zählen immer) */
export function activeOffers(plan) {
  const st = weekStores(plan);
  return (plan.offers || []).filter((o) => { const m = plan.offerStore?.[o.toLowerCase()]; return !m || st.includes(m); });
}

/** Zwei Tage tauschen: Rezept, Festhalten, Richtung, „auswärts“ wandern mit. Wer mitisst, bleibt beim Tag. */
export function swapDays(plan, a, b) {
  const A = plan.days[a], B = plan.days[b];
  for (const k of ['recipeId', 'locked', 'style', 'cooked', 'skip']) {
    const x = A[k], y = B[k];
    if (y === undefined) delete A[k]; else A[k] = y;
    if (x === undefined) delete B[k]; else B[k] = x;
  }
}

// ---------- Favoriten & Bewertungen ----------
export async function toggleFav(id) {
  const i = state.favs.indexOf(id);
  if (i >= 0) state.favs.splice(i, 1); else { state.favs.push(id); unDislike(id); }
  await save('favs'); await save('dislikes');
  return i < 0;
}
function unDislike(id) { const j = state.dislikes.indexOf(id); if (j >= 0) state.dislikes.splice(j, 1); }
export async function toggleDislike(id) {
  const i = state.dislikes.indexOf(id);
  if (i >= 0) state.dislikes.splice(i, 1); else { state.dislikes.push(id); const f = state.favs.indexOf(id); if (f >= 0) state.favs.splice(f, 1); }
  await save('dislikes'); await save('favs');
  return i < 0;
}
/** Daumen einer Person setzen: 1 = 👍, -1 = 👎, 0 = keine Bewertung */
export async function setThumb(recipeId, personId, v) {
  const t = (state.thumbs[recipeId] ||= {});
  if (v) t[personId] = v; else delete t[personId];
  if (!Object.keys(t).length) delete state.thumbs[recipeId];
  state.tasteRev++;
  await save('thumbs');
}
/** Wer hat 👍 (v = 1) oder 👎 (v = -1) gegeben? → Personen */
export const thumbsBy = (recipeId, v) => state.persons.filter((p) => state.thumbs[recipeId]?.[p.id] === v);
export async function markCooked(recipeId, date = todayKey()) {
  if (!state.history.find((h) => h.id === recipeId && h.date === date)) state.history.push({ id: recipeId, date });
  state.history = state.history.slice(-500);
  await save('history');
}
export const lastCooked = (id) => state.history.filter((h) => h.id === id).map((h) => h.date).sort().pop();

// ---------- Eigene Rezepte ----------
/** extra: {url, photos} – Link zum Original und Bilder. Fehlt es, bleibt Vorhandenes erhalten. */
export async function saveOwn(text, id, extra = {}) {
  const r = parseText(text, 'own')[0];
  if (!r) throw new Error('Rezept konnte nicht gelesen werden');
  if (id) state.own = state.own.map((o) => (o.id === id ? { ...o, text, ...extra } : o));
  else { id = 'own-' + slug(r.title) + '-' + uid().slice(-4); state.own.push({ id, text, ...extra }); }
  await save('own'); buildIndex();
  return id;
}
export async function deleteOwn(id) { state.own = state.own.filter((o) => o.id !== id); await save('own'); buildIndex(); }

export async function saveSettings() { await save('settings'); }
export async function savePersons() { await save('persons'); }

// ---------- Backup ----------
export function backupData() {
  return { app: CONFIG.app, type: 'backup', version: 2, exported: new Date().toISOString(), settings: state.settings, persons: state.persons, pantry: state.pantry, favs: state.favs, dislikes: state.dislikes, thumbs: state.thumbs, history: state.history, own: state.own, plans: state.plans };
}
export async function restore(data) {
  if (!['rezept-app', 'rezept-app-familie'].includes(data.app) || data.type !== 'backup') throw new Error('Das ist kein Backup der Rezept-App');
  await db.clear();
  // Backup aus der Rezept-App 1.x (ohne Einrichtung und ohne Märkte-Liste)
  if (data.settings && data.settings.setupDone === undefined) data.settings = { ...data.settings, setupDone: true, stores: data.settings.stores || (CONFIG.preset?.settings.stores || STORE_PRESETS.filter(([n]) => ['Aldi Süd', 'Lidl', 'Penny'].includes(n)).map(([name, url]) => ({ name, url }))) };
  for (const k of ['settings', 'persons', 'pantry', 'favs', 'dislikes', 'ratings', 'thumbs', 'history', 'own']) if (data[k]) await db.put(k, data[k]);
  for (const [w, p] of Object.entries(data.plans || {})) await db.put('plan:' + w, p);
  await load();
}
export async function setBackupDone() { state.lastBackup = Date.now(); await db.put('lastBackup', state.lastBackup); }
export const needsBackup = () => (state.favs.length || state.own.length || Object.keys(state.thumbs).length) && Date.now() - (state.lastBackup || 0) > 14 * 864e5;
export async function setWeather(w) { state.weather = w; await db.put('weather', w); }

// ---------- Vorrat („Was ist noch da?“) ----------
export async function savePantry() { await save('pantry'); }
export async function addPantry(name, { qty = null, unit = '', soon = false } = {}) {
  name = name.trim(); if (!name) return;
  const ex = state.pantry.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (ex) { if (qty != null && ex.qty != null && ex.unit === unit) ex.qty += qty; else if (qty != null) { ex.qty = qty; ex.unit = unit; } ex.soon = ex.soon || soon; }
  else state.pantry.push({ id: uid(), name, qty, unit, soon, added: todayKey() });
  await savePantry();
}
export async function removePantry(id) { state.pantry = state.pantry.filter((x) => x.id !== id); await savePantry(); }
