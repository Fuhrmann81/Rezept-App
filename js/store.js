// Zustand der App: Einstellungen, Personen, Wochenpläne, Bewertungen. Alles lokal in IndexedDB.
import * as db from './db.js';
import { builtInRecipes, parseText, slug } from './recipes.js';
import { todayKey, addDays, uid } from './ui.js';

export const DEFAULT_PERSONS = [
  { id: 'p1', name: 'Christian', color: '#2563eb', allowed: ['veg', 'huhn', 'pute', 'rind', 'schwein', 'hack', 'wurst', 'fisch', 'lamm'], noFat: false, rarely: [], milk: '', avoid: [], usual: true },
  { id: 'p2', name: 'Kathi', color: '#db2777', allowed: ['veg', 'huhn', 'pute', 'rind', 'schwein', 'wurst', 'fisch', 'lamm'], noFat: true, rarely: ['wurst'], milk: '', avoid: [], usual: true },
  { id: 'p3', name: 'Ida', color: '#16a34a', allowed: ['veg'], noFat: false, rarely: [], milk: 'Hafermilch', avoid: [], usual: true },
  { id: 'p4', name: 'Moritz', color: '#ea580c', allowed: ['veg', 'huhn', 'pute', 'rind'], noFat: false, rarely: [], milk: '', avoid: ['Ananas'], usual: false },
];

export const DEFAULT_SETTINGS = {
  budget: 90, // € pro Woche, im Wochenplan änderbar
  maxWeekday: 30, maxWeekend: 90,
  place: { name: 'Mörlen (Westerwald)', lat: 50.70, lon: 7.87 },
  devices: { herd: true, ofen: true, mikro: true, grill: true, plancha: true, wok: true, pizza: true, dreh: true, waffel: true, dutch: true, optigrill: true, airfryer: true, brot: true, tm: true },
  grillFrom: 17, hotFrom: 26, coldBelow: 8,
  defaultStore: 'Aldi Süd', // Standardmarkt für den Einkaufszettel
  itemStore: {}, // gemerkte Zuordnung Zutat -> Markt
  shopBy: 'store', // Einkaufszettel nach Markt oder Abteilung
  customStyles: [], // eigene Richtungen [{id, name, words}]
};

export const state = {
  settings: null, persons: [], plans: {}, favs: [], dislikes: [], ratings: {}, history: [], own: [], shopping: {}, weather: null,
  recipes: [], byId: {},
};

export async function load() {
  const rows = await db.getAll();
  const kv = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  state.settings = { ...DEFAULT_SETTINGS, ...(kv.settings || {}), devices: { ...DEFAULT_SETTINGS.devices, ...(kv.settings?.devices || {}) } };
  state.persons = kv.persons || structuredClone(DEFAULT_PERSONS);
  state.favs = kv.favs || [];
  state.dislikes = kv.dislikes || [];
  state.ratings = kv.ratings || {};
  state.history = kv.history || [];
  state.own = kv.own || [];
  state.weather = kv.weather || null;
  state.lastBackup = kv.lastBackup || 0;
  state.plans = {};
  for (const r of rows) if (r.key.startsWith('plan:')) state.plans[r.key.slice(5)] = r.value;
  buildIndex();
}

export function buildIndex() {
  const own = state.own.map((o) => {
    const r = parseText(o.text, 'own')[0];
    if (!r) return null;
    r.id = o.id; r.ownText = o.text;
    return r;
  }).filter(Boolean);
  state.recipes = [...builtInRecipes(), ...own];
  state.byId = Object.fromEntries(state.recipes.map((r) => [r.id, r]));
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
    state.plans[monday] = {
      week: monday, budget: state.settings.budget, offers: [], leftovers: [], extra: [], checked: {},
      days: weekDays(monday).map((date) => ({ date, persons: [...usual], recipeId: null, locked: false, skip: false })),
    };
  }
  return state.plans[monday];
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
export async function rate(recipeId, personId, stars) {
  state.ratings[recipeId] = state.ratings[recipeId] || {};
  if (state.ratings[recipeId][personId] === stars) delete state.ratings[recipeId][personId];
  else state.ratings[recipeId][personId] = stars;
  await save('ratings');
}
export async function markCooked(recipeId, date = todayKey()) {
  if (!state.history.find((h) => h.id === recipeId && h.date === date)) state.history.push({ id: recipeId, date });
  state.history = state.history.slice(-500);
  await save('history');
}
export const lastCooked = (id) => state.history.filter((h) => h.id === id).map((h) => h.date).sort().pop();

// ---------- Eigene Rezepte ----------
export async function saveOwn(text, id) {
  const r = parseText(text, 'own')[0];
  if (!r) throw new Error('Rezept konnte nicht gelesen werden');
  if (id) state.own = state.own.map((o) => (o.id === id ? { ...o, text } : o));
  else { id = 'own-' + slug(r.title) + '-' + uid().slice(-4); state.own.push({ id, text }); }
  await save('own'); buildIndex();
  return id;
}
export async function deleteOwn(id) { state.own = state.own.filter((o) => o.id !== id); await save('own'); buildIndex(); }

export async function saveSettings() { await save('settings'); }
export async function savePersons() { await save('persons'); }

// ---------- Backup ----------
export function backupData() {
  return { app: 'rezept-app', type: 'backup', version: 1, exported: new Date().toISOString(), settings: state.settings, persons: state.persons, favs: state.favs, dislikes: state.dislikes, ratings: state.ratings, history: state.history, own: state.own, plans: state.plans };
}
export async function restore(data) {
  if (data.app !== 'rezept-app' || data.type !== 'backup') throw new Error('Das ist kein Backup der Rezept-App');
  await db.clear();
  for (const k of ['settings', 'persons', 'favs', 'dislikes', 'ratings', 'history', 'own']) if (data[k]) await db.put(k, data[k]);
  for (const [w, p] of Object.entries(data.plans || {})) await db.put('plan:' + w, p);
  await load();
}
export async function setBackupDone() { state.lastBackup = Date.now(); await db.put('lastBackup', state.lastBackup); }
export const needsBackup = () => (state.favs.length || state.own.length || Object.keys(state.ratings).length) && Date.now() - (state.lastBackup || 0) > 14 * 864e5;
export async function setWeather(w) { state.weather = w; await db.put('weather', w); }
