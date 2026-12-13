// Rezept-App – Hauptdatei: Shell, Wochenplan, Rezepte, Einkauf, Favoriten, Einstellungen
import { $, $$, esc, attr, modal, toast, confirmDlg, promptDlg, todayKey, addDays, fmtDate, pickFile, shareFile, debounce, uid } from './ui.js';
import * as S from './store.js';
import { route, go, match, current, query, setRenderer, refresh } from './nav.js';
import * as P from './planner.js';
import { PROTEINS, DEVICES, SEASONS, COST_LABEL, TAGS, CAT_NAMES, CAT_ORDER, emoji, fmtQty } from './recipes.js';
import { refreshWeather, wxIcon, wxText, geocode } from './weather.js';
import { STYLES, matchStyle, styleLabel, styleIcon } from './styles.js';

export const VERSION = '1.1.1';
const { state } = S;
const app = document.getElementById('app');

// ---------- Shell ----------
async function render() {
  const path = current();
  const m = match(path);
  if (!m) return go('/week', true);
  let view;
  try { view = await m.handler(m.params); } catch (e) { console.error(e); view = { title: 'Fehler', html: `<div class="card"><p>Da ist etwas schiefgelaufen:</p><pre>${esc(e.message)}</pre></div>`, back: '/week' }; }
  if (!view) return;
  $$('.modal-wrap').forEach((x) => x.remove());
  document.body.classList.remove('no-scroll');
  show(view);
}

function show(v) {
  const tabPath = '/' + current().split('?')[0].split('/')[1];
  app.innerHTML = `
  <header class="top">
    <div class="top-l">${v.back ? `<button class="icon-btn back" data-back aria-label="Zurück">‹</button>` : ''}</div>
    <div class="top-c"><h1>${esc(v.title || '')}</h1>${v.sub ? `<div class="sub">${esc(v.sub)}</div>` : ''}</div>
    <div class="top-r">${(v.actions || []).map((a, i) => `<button class="icon-btn" data-act-i="${i}" aria-label="${attr(a.label)}" title="${attr(a.label)}">${a.icon}</button>`).join('')}${v.menu ? `<button class="icon-btn" data-menu aria-label="Mehr">⋯</button>` : ''}</div>
  </header>
  <main id="main">${v.html || ''}</main>
  <nav class="tabbar">
    ${tab('/week', '🗓️', 'Woche', tabPath)}${tab('/recipes', '📖', 'Rezepte', tabPath)}${tab('/shop', '🛒', 'Einkauf', tabPath)}${tab('/favs', '❤️', 'Favoriten', tabPath)}${tab('/settings', '⚙️', 'Mehr', tabPath)}
  </nav>`;
  document.body.classList.add('has-tabs');
  $('[data-back]', app)?.addEventListener('click', () => (typeof v.back === 'string' ? go(v.back) : history.back()));
  $$('[data-act-i]', app).forEach((b) => b.addEventListener('click', () => v.actions[+b.dataset.actI].onClick()));
  $('[data-menu]', app)?.addEventListener('click', () => openMenu(v.menu));
  if (!v.keepScroll) window.scrollTo(0, 0);
  if (v.mount) v.mount($('#main'));
}
function tab(path, icon, label, cur) {
  const on = cur === path || (path === '/recipes' && cur === '/recipe') || (path === '/settings' && ['/person', '/own'].includes(cur));
  return `<a href="#${path}" class="${on ? 'on' : ''}"><span>${icon}</span>${label}</a>`;
}
export function openMenu(items) {
  const m = modal({ body: `<div class="menu">${items.map((it, i) => `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon || ''} ${esc(it.label)}</button>`).join('')}</div>` });
  m.el.classList.add('sheet');
  m.el.addEventListener('click', (e) => { const b = e.target.closest('.menu-item'); if (b) { m.close(); items[+b.dataset.i].onClick(); } });
}

const personChip = (p, on, extra = '') => `<button class="pp ${on ? 'on' : ''}" style="--c:${p.color}" data-pid="${p.id}" ${extra}>${esc(p.name)}</button>`;
const euro = (n) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const weekLabel = (mon) => `${S.fmtDay(mon)} – ${S.fmtDay(addDays(mon, 6))}`;
const curWeek = () => { const w = query().w; return w && /^\d{4}-\d\d-\d\d$/.test(w) ? S.mondayOf(w) : S.mondayOf(); };

// ---------- Wochenplan ----------
const OFFER_PICKS = ['Hähnchen', 'Pute', 'Rinderhack', 'Hackfleisch', 'Rind', 'Lachs', 'Bratwurst', 'Kartoffeln', 'Paprika', 'Tomaten', 'Zucchini', 'Brokkoli', 'Champignons', 'Spargel', 'Erdbeeren', 'Mozzarella', 'Feta', 'Halloumi', 'Hackfleisch gemischt'];
const STORES = [
  ['Aldi Süd', 'https://www.aldi-sued.de/prospekte'],
  ['Lidl', 'https://www.lidl.de/c/online-prospekte/s10005610'],
  ['Penny', 'https://www.penny.de/angebote'],
  ['marktguru (alle)', 'https://www.marktguru.de/i/discounter'],
];
// Märkte für den Einkaufszettel (ohne marktguru)
const SHOPS = STORES.filter(([n]) => n !== 'marktguru (alle)');
const SHOP_NAMES = SHOPS.map(([n]) => n);

route('/week', async () => {
  const mon = curWeek();
  const plan = S.getPlan(mon);
  const today = todayKey();
  const cost = P.weekCost(plan);
  const planned = plan.days.some((d) => d.recipeId);
  return {
    title: 'Wochenplan', sub: `Mittagessen · ${weekLabel(mon)}`, keepScroll: !!query().keep,
    actions: [
      { icon: '‹', label: 'Vorige Woche', onClick: () => go(`/week?w=${addDays(mon, -7)}`) },
      { icon: '›', label: 'Nächste Woche', onClick: () => go(`/week?w=${addDays(mon, 7)}`) },
    ],
    html: `
    ${mon === S.mondayOf() && [5, 6, 0].includes(new Date().getDay()) ? `<a class="banner warn" href="#/week?w=${addDays(mon, 7)}" style="color:inherit"><span>📅 Zeit, die nächste Woche zu planen</span><b>›</b></a>` : ''}
    ${S.needsBackup() ? `<div class="banner warn"><span>💾 Letztes Backup ist über zwei Wochen her.</span><button class="btn small" id="bk">Sichern</button></div>` : ''}
    <section class="card">
      <div class="sum">
        <span>Budget: <button class="chip" id="budget">${plan.budget ? euro(plan.budget) : 'ohne'}</button></span>
        <span>Geschätzt: <b class="${plan.budget && cost > plan.budget ? 'over' : ''}">${euro(cost)}</b></span>
      </div>
      <div class="field" style="margin-top:12px"><span>🏷️ Angebote diese Woche</span>
        <div class="chips">${plan.offers.map((o, i) => `<button class="chip toggle on" data-offer="${i}">${esc(o)}${plan.offerStore?.[o.toLowerCase()] ? ` · ${esc(plan.offerStore[o.toLowerCase()])}` : ''} ✕</button>`).join('')}<button class="chip" id="add-offer">＋ Angebot</button></div>
      </div>
      <div class="field"><span>🥡 Reste / noch im Kühlschrank</span>
        <div class="chips">${plan.leftovers.map((o, i) => `<button class="chip toggle on" data-left="${i}">${esc(o)} ✕</button>`).join('')}<button class="chip" id="add-left">＋ Reste</button></div>
      </div>
      <button class="btn primary big block" id="plan">${planned ? '🎲 Woche neu vorschlagen' : '🎲 Woche planen'}</button>
      <p class="hint center" style="margin:8px 0 0">Festgehaltene Tage (🔒) bleiben beim Neu-Vorschlagen.</p>
    </section>
    ${plan.days.map((d, i) => dayCard(plan, d, i, today)).join('')}
    <a class="btn block" href="#/shop?w=${mon}">🛒 Einkaufsliste für diese Woche</a>`,
    async mount(root) {
      $('#bk', root)?.addEventListener('click', exportBackup);
      $('#budget', root).addEventListener('click', async () => {
        const v = await promptDlg('Budget für diese Woche (€)', plan.budget || '', 'leer = ohne Budget');
        if (v === null) return;
        plan.budget = v ? Math.max(0, parseFloat(v.replace(',', '.')) || 0) : 0;
        await S.savePlan(mon); refresh();
      });
      $('#add-offer', root).addEventListener('click', () => addOffers(plan));
      $('#add-left', root).addEventListener('click', () => addWords(plan, 'leftovers', 'Was muss weg?', ['Reis', 'Nudeln', 'Kartoffeln', 'Paprika', 'Zucchini', 'Sahne', 'Schmand', 'Käse', 'Eier', 'Brot', 'Hähnchen', 'Hackfleisch'], false));
      $$('[data-offer]', root).forEach((b) => b.addEventListener('click', async () => { const [o] = plan.offers.splice(+b.dataset.offer, 1); if (plan.offerStore) delete plan.offerStore[o.toLowerCase()]; await S.savePlan(mon); refresh(); }));
      $$('[data-left]', root).forEach((b) => b.addEventListener('click', async () => { plan.leftovers.splice(+b.dataset.left, 1); await S.savePlan(mon); refresh(); }));
      $('#plan', root).addEventListener('click', async () => {
        await refreshWeather();
        P.suggestWeek(plan, today); await S.savePlan(mon);
        const empty = plan.days.filter((d) => d.date >= today && !d.skip && d.persons.length && !d.recipeId).length;
        toast(empty ? `Für ${empty} Tag(e) passt nichts – Einstellungen prüfen` : 'Neue Vorschläge sind da');
        refresh();
      });
      $$('.day', root).forEach((el) => {
        const i = +el.dataset.i, d = plan.days[i];
        $$('.pp', el).forEach((b) => b.addEventListener('click', async () => {
          const pid = b.dataset.pid;
          d.persons = d.persons.includes(pid) ? d.persons.filter((x) => x !== pid) : [...d.persons, pid];
          const r = d.recipeId && state.byId[d.recipeId];
          if (r && !P.fit(r, P.personsOf(d.persons))) {
            if (d.locked) toast('Achtung: Das festgehaltene Rezept passt nicht mehr für alle');
            else { P.suggestDay(plan, i); toast('Passt nicht mehr – neuer Vorschlag'); }
          }
          await S.savePlan(mon); go(`/week?w=${mon}&keep=1`, true);
        }));
        $('[data-lock]', el)?.addEventListener('click', async () => { d.locked = !d.locked; await S.savePlan(mon); go(`/week?w=${mon}&keep=1`, true); });
        $('[data-new]', el)?.addEventListener('click', async () => { await refreshWeather(); P.suggestDay(plan, i); d.locked = false; await S.savePlan(mon); go(`/week?w=${mon}&keep=1`, true); });
        $('[data-style]', el)?.addEventListener('click', () => pickStyle(plan, i));
        $('[data-style-x]', el)?.addEventListener('click', async () => { delete d.style; if (!d.locked) P.suggestDay(plan, i); await S.savePlan(mon); go(`/week?w=${mon}&keep=1`, true); });
        $('[data-more]', el)?.addEventListener('click', () => openMenu([
          { icon: '🧭', label: 'Richtung vorgeben (z. B. Italienisch)', onClick: () => pickStyle(plan, i) },
          { icon: '📋', label: 'Aus Vorschlagsliste wählen', onClick: () => go(`/pick?w=${mon}&d=${i}`) },
          d.skip ? { icon: '🍽️', label: 'Doch kochen', onClick: async () => { d.skip = false; await S.savePlan(mon); refresh(); } }
            : { icon: '🚫', label: 'Kein Mittagessen / auswärts', onClick: async () => { d.skip = true; d.recipeId = null; d.locked = false; await S.savePlan(mon); refresh(); } },
          ...(d.recipeId ? [{ icon: '✅', label: 'Als gekocht markieren', onClick: async () => { await S.markCooked(d.recipeId, d.date); d.cooked = true; await S.savePlan(mon); toast('Gespeichert – wie hat es geschmeckt?'); go(`/recipe/${d.recipeId}?w=${mon}&d=${i}&rate=1`); } },
            { icon: '🗑️', label: 'Rezept entfernen', onClick: async () => { d.recipeId = null; d.locked = false; await S.savePlan(mon); refresh(); } }] : []),
        ]));
      });
      // Wetter im Hintergrund laden und bei Neuigkeiten neu zeichnen
      const before = state.weather?.fetched;
      const w = await refreshWeather();
      if (w && w.fetched !== before && current().startsWith('/week')) go(`/week?w=${mon}&keep=1`, true);
    },
  };
});

function dayCard(plan, d, i, today) {
  const wx = P.weatherOn(d.date);
  const r = d.recipeId && state.byId[d.recipeId];
  let meal;
  if (d.skip) meal = `<div class="meal"><span class="emo">🚫</span><div class="grow"><b>Kein Mittagessen geplant</b><small>auswärts / Reste</small></div><div class="acts"><button class="icon-btn" data-more aria-label="Mehr">⋯</button></div></div>`;
  else if (!d.persons.length) meal = `<div class="meal"><span class="emo">🙈</span><div class="grow"><small>Niemand da – oben antippen, wer mitisst.</small></div></div>`;
  else if (!r) meal = `<div class="meal"><span class="emo">🍽️</span><div class="grow"><small>Noch nichts geplant</small></div><div class="acts"><button class="icon-btn" data-new aria-label="Vorschlagen">🎲</button><button class="icon-btn" data-more aria-label="Mehr">⋯</button></div></div>`;
  else {
    const ctx = P.score(r, { date: d.date, persons: d.persons, offers: plan.offers, leftovers: plan.leftovers, ignoreTime: true });
    const why = (ctx?.why || []).filter(([t]) => t !== 'mit Ersatz-Portion');
    const f = P.fit(r, P.personsOf(d.persons));
    const altNames = f?.alt.length ? P.personsOf(f.alt).map((p) => p.name).join(', ') : '';
    meal = `<div class="meal">
      <a class="emo" href="#/recipe/${r.id}?w=${plan.week}&d=${i}">${emoji(r)}</a>
      <a class="grow" href="#/recipe/${r.id}?w=${plan.week}&d=${i}" style="color:inherit">
        <b>${esc(r.title)}${d.cooked ? ' ✅' : ''}</b>
        <small>⏱ ${r.time} Min · ${COST_LABEL[r.cost]}${altNames ? ` · 🌱 Ersatz für ${esc(altNames)}` : ''}${!f ? ' · ⚠️ passt nicht für alle' : ''}</small>
        ${why.length ? `<div class="why">${why.map(([t, c]) => `<span class="tag ${c}">${esc(t)}</span>`).join('')}</div>` : ''}
      </a>
      <div class="acts">
        <button class="icon-btn" data-lock aria-label="${d.locked ? 'Lösen' : 'Festhalten'}">${d.locked ? '🔒' : '🔓'}</button>
        <button class="icon-btn" data-new aria-label="Anderer Vorschlag">🔄</button>
        <button class="icon-btn" data-more aria-label="Mehr">⋯</button>
      </div></div>`;
  }
  return `<section class="day ${d.date === today ? 'today' : ''} ${d.date < today ? 'past' : ''}" data-i="${i}">
    <div class="day-head"><b>${S.dayName(d.date)}</b> ${S.fmtDay(d.date)}${S.isWeekend(d.date) ? ' · mehr Zeit' : ''}
      ${wx ? `<span class="wx" title="${attr(wxText(wx.code))}">${wxIcon(wx.code)} ${wx.tmax}° · ${wx.rain}% 💧</span>` : ''}</div>
    ${d.skip ? '' : `<div class="day-people">${state.persons.map((p) => personChip(p, d.persons.includes(p.id))).join('')}${d.style ? `<button class="chip small toggle on" data-style-x title="Vorgabe entfernen">${styleIcon(d.style)} ${esc(styleLabel(d.style, state.settings.customStyles))} ✕</button>` : `<button class="chip small" data-style title="Richtung vorgeben">🧭 Richtung</button>`}</div>`}
    ${meal}
  </section>`;
}

function addWords(plan, key, title, picks, links) {
  const have = new Set(plan[key].map((x) => x.toLowerCase()));
  modal({
    title,
    body: `
      ${links ? `<p class="hint">Prospekte ansehen: ${STORES.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(' · ')}</p>` : ''}
      <div class="chips">${picks.filter((p) => !have.has(p.toLowerCase())).map((p) => `<button class="chip toggle" data-w="${attr(p)}">${esc(p)}</button>`).join('')}</div>
      <label class="field"><span>Oder eintippen (mehrere mit Komma)</span><input class="input" id="aw-in" placeholder="${links ? 'z. B. Lachs, Spargel' : 'z. B. Reis, halbe Zucchini'}"></label>
      <p class="hint">Rezepte mit diesen Zutaten werden bevorzugt. Danach „Woche neu vorschlagen“ tippen.</p>`,
    actions: [{ label: 'Abbrechen' }, {
      label: 'Übernehmen', primary: true, onClick: async (w) => {
        const sel = $$('.chip.on', w).map((b) => b.dataset.w);
        const typed = $('#aw-in', w).value.split(',').map((x) => x.trim()).filter(Boolean);
        for (const x of [...sel, ...typed]) if (!have.has(x.toLowerCase())) plan[key].push(x);
        await S.savePlan(plan.week); refresh();
      },
    }],
    onMount(w) { $$('[data-w]', w).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on'))); },
  });
}

function addOffers(plan) {
  const have = new Set(plan.offers.map((x) => x.toLowerCase()));
  modal({
    title: 'Was ist im Angebot?',
    body: `
      <p class="hint">Prospekte ansehen: ${STORES.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(' · ')}</p>
      <div class="field"><span>Bei welchem Markt?</span><div class="chips" id="ao-st">${SHOP_NAMES.map((n) => `<button class="chip toggle ${n === defaultShop() ? 'on' : ''}" data-st="${attr(n)}">${esc(n)}</button>`).join('')}</div></div>
      <div class="chips" id="ao-w">${OFFER_PICKS.filter((p) => !have.has(p.toLowerCase())).map((p) => `<button class="chip toggle" data-w="${attr(p)}">${esc(p)}</button>`).join('')}</div>
      <label class="field"><span>Oder eintippen (mehrere mit Komma)</span><input class="input" id="aw-in" placeholder="z. B. Lachs, Spargel"></label>
      <p class="hint">Rezepte mit diesen Zutaten werden bevorzugt, und auf dem Einkaufszettel landen sie bei diesem Markt. Danach „Woche neu vorschlagen“ tippen.</p>`,
    actions: [{ label: 'Abbrechen' }, {
      label: 'Übernehmen', primary: true, onClick: async (w) => {
        const store = $('#ao-st .chip.on', w)?.dataset.st || '';
        const sel = $$('#ao-w .chip.on', w).map((b) => b.dataset.w);
        const typed = $('#aw-in', w).value.split(',').map((x) => x.trim()).filter(Boolean);
        plan.offerStore = plan.offerStore || {};
        for (const x of [...sel, ...typed]) {
          if (!have.has(x.toLowerCase())) plan.offers.push(x);
          if (store) plan.offerStore[x.toLowerCase()] = store;
        }
        await S.savePlan(plan.week); refresh();
      },
    }],
    onMount(w) {
      $$('[data-w]', w).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
      $$('#ao-st .chip', w).forEach((b) => b.addEventListener('click', () => $$('#ao-st .chip', w).forEach((x) => x.classList.toggle('on', x === b))));
    },
  });
}

/** Richtung für einen Tag dieser Woche vorgeben (wird nicht in die nächste Woche übernommen) */
function pickStyle(plan, i) {
  const d = plan.days[i];
  const custom = state.settings.customStyles || [];
  const base = P.candidates(plan, i, { ignoreTime: true, noStyle: true });
  const count = (key) => key === 'reste' ? base.filter((x) => P.leftoverHits(x.r, plan.leftovers).length).length : base.filter((x) => matchStyle(x.r, key, custom)).length;
  const btn = (key, label, icon) => { const n = count(key); return `<button class="chip ${d.style === key ? 'toggle on' : ''}" data-k="${attr(key)}" ${n ? '' : 'disabled style="opacity:.4"'}>${icon} ${esc(label)} <small>(${n})</small></button>`; };
  const groups = [['Küche', ['italienisch', 'asiatisch', 'deutsch', 'mexikanisch', 'orientalisch']], ['Art', ['suppe', 'salat', 'auflauf', 'pfanne', 'nudeln', 'kartoffeln', 'reis', 'grill']], ['Sonst', ['veggie', 'fleisch', 'fisch', 'schnell', 'leicht', 'deftig', 'kinder', 'reste']]];
  modal({
    title: `Richtung für ${S.dayName(d.date)}`,
    body: `<p class="hint">Gilt nur für diesen Tag in dieser Woche. In Klammern: so viele Rezepte passen gerade.</p>
      ${groups.map(([g, keys]) => `<div class="field"><span>${g}</span><div class="chips">${keys.map((k) => btn(k, STYLES[k].label, STYLES[k].icon)).join('')}</div></div>`).join('')}
      <div class="field"><span>Eigene Richtungen</span><div class="chips">${custom.map((c) => btn('c:' + c.id, c.name, '⭐')).join('')}<button class="chip" id="ps-new">＋ neue Richtung</button></div></div>
      <label class="field"><span>Oder mit einer bestimmten Zutat</span><div class="row"><input class="input" id="ps-z" placeholder="z. B. Kartoffeln, Lachs"><button class="btn" id="ps-zb">OK</button></div></label>
      ${d.style ? '<button class="btn block" id="ps-x">Keine Vorgabe</button>' : ''}`,
    onMount(w, close) {
      const set = async (key) => {
        if (key) d.style = key; else delete d.style;
        d.locked = false; d.skip = false;
        const c = P.suggestDay(plan, i);
        await S.savePlan(plan.week); close();
        toast(key && !c ? 'Dazu passt gerade nichts' : key ? `${styleLabel(key, custom)}: ${state.byId[d.recipeId]?.title || ''}` : 'Vorgabe entfernt');
        go(`/week?w=${plan.week}&keep=1`, true);
      };
      $$('[data-k]', w).forEach((b) => b.addEventListener('click', () => set(b.dataset.k)));
      $('#ps-x', w)?.addEventListener('click', () => set(null));
      const z = () => { const v = $('#ps-z', w).value.trim(); if (v) set('z:' + v); };
      $('#ps-zb', w).addEventListener('click', z);
      $('#ps-z', w).addEventListener('keydown', (e) => { if (e.key === 'Enter') z(); });
      $('#ps-new', w).addEventListener('click', async () => {
        close();
        const c = await newCustomStyle(); if (c) set('c:' + c.id);
      });
    },
  });
}
async function newCustomStyle() {
  const name = await promptDlg('Name der Richtung', '', 'z. B. Omas Küche, Low Carb, Kartoffeltag'); if (!name) return null;
  const words = await promptDlg('Woran erkennt man sie? Stichwörter aus Titel oder Zutaten, mit Komma', '', 'z. B. Kartoffel, Knödel, Spätzle');
  if (!words) return null;
  const c = { id: uid().slice(-6), name, words: words.split(',').map((x) => x.trim()).filter(Boolean) };
  state.settings.customStyles = [...(state.settings.customStyles || []), c];
  await S.saveSettings();
  return c;
}

// ---------- Auswahl für einen Tag ----------
route('/pick', () => {
  const mon = curWeek(), i = +query().d || 0;
  const plan = S.getPlan(mon), d = plan.days[i];
  const list = P.candidates(plan, i, { ignoreTime: true, noStyle: true });
  const maxT = S.isWeekend(d.date) ? state.settings.maxWeekend : state.settings.maxWeekday;
  return {
    title: `${S.dayName(d.date)} ${S.fmtDay(d.date)}`, sub: `${list.length} passende Rezepte für ${P.personsOf(d.persons).map((p) => p.name).join(', ')}`, back: `/week?w=${mon}`,
    html: `<input class="input search" id="q" placeholder="🔍 Suchen …" style="margin-bottom:12px">
      <div class="card" style="padding:0" id="list">${list.map(({ r, res }) => `<button class="list-row" data-id="${r.id}" data-t="${attr(r.title.toLowerCase() + ' ' + r.ing.map((x) => x.name).join(' ').toLowerCase())}">
        <span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b><small>⏱ ${r.time} Min${r.time > maxT ? ' (länger als sonst)' : ''} · ${COST_LABEL[r.cost]}${res.why.length ? ' · ' + esc(res.why.map((x) => x[0]).join(', ')) : ''}</small></span></button>`).join('') || '<p class="empty">Nichts gefunden.</p>'}</div>`,
    mount(root) {
      $('#q', root).addEventListener('input', (e) => { const q = e.target.value.toLowerCase().trim(); $$('.list-row', root).forEach((b) => { b.hidden = q && !b.dataset.t.includes(q); }); });
      $$('[data-id]', root).forEach((b) => b.addEventListener('click', async () => { d.recipeId = b.dataset.id; d.locked = true; d.skip = false; await S.savePlan(mon); go(`/week?w=${mon}`); }));
    },
  };
});

// ---------- Rezept ----------
route('/recipe/:id', ({ id }) => {
  const r = state.byId[id];
  if (!r) return { title: 'Nicht gefunden', back: '/recipes', html: '<p class="empty">Dieses Rezept gibt es nicht mehr.</p>' };
  const q = query();
  const mon = q.w ? S.mondayOf(q.w) : null;
  const day = mon && q.d != null ? S.getPlan(mon).days[+q.d] : null;
  let personIds = day ? day.persons : state.persons.filter((p) => p.usual).map((p) => p.id);
  if (q.p) personIds = q.p.split(',').filter((x) => state.persons.find((p) => p.id === x));
  const { list, fit, n } = P.ingredientsFor(r, personIds);
  const ok = !!P.fit(r, P.personsOf(personIds));
  const fav = state.favs.includes(id), bad = state.dislikes.includes(id);
  const altNames = fit.alt.length ? P.personsOf(fit.alt).map((p) => p.name).join(', ') : '';
  const milkP = P.personsOf(personIds).find((p) => p.milk);
  const last = S.lastCooked(id);
  const ingRow = (i) => `<li class="${i.alt ? 'var' : ''}"><span class="amt">${esc(fmtQty(i.qty, i.unit))}</span><span>${esc(i.name)}</span></li>`;
  const back = mon ? `/week?w=${mon}` : '/recipes';
  return {
    title: r.title, back,
    actions: [{ icon: fav ? '❤️' : '🤍', label: 'Favorit', onClick: async () => { toast((await S.toggleFav(id)) ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt'); refresh(); } }],
    menu: [
      { icon: '👎', label: bad ? 'Doch wieder vorschlagen' : 'Hat nicht so gut geschmeckt', onClick: async () => { toast((await S.toggleDislike(id)) ? 'Wird nicht mehr vorgeschlagen' : 'Wird wieder vorgeschlagen'); refresh(); } },
      { icon: '📅', label: 'In Wochenplan übernehmen', onClick: () => addToPlan(id) },
      { icon: '📤', label: 'Rezept teilen', onClick: () => shareRecipe(r, list, n) },
      ...(r.source === 'own' ? [{ icon: '✏️', label: 'Bearbeiten', onClick: () => go(`/own/${id}`) }] : []),
    ],
    html: `
    <div class="meta">
      <span class="tag">${emoji(r)} ${PROTEINS[r.protein]?.label || ''}</span>
      <span class="tag">⏱ ${r.time} Min</span>
      <span class="tag">💶 ${COST_LABEL[r.cost]}</span>
      ${r.devices.map((d) => `<span class="tag">${esc(DEVICES[d] || d)}</span>`).join('')}
      ${r.seasons.map((s) => `<span class="tag g">${SEASONS[s]}</span>`).join('')}
      ${r.tags.filter((t) => TAGS[t] && !['schnell', 'grill'].includes(t)).map((t) => `<span class="tag">${esc(TAGS[t])}</span>`).join('')}
      ${bad ? '<span class="tag w">👎 nicht so gut</span>' : ''}${last ? `<span class="tag">zuletzt ${fmtDate(last)}</span>` : ''}
    </div>
    <section class="card">
      <div class="row between"><h3>Zutaten für ${n} ${n === 1 ? 'Person' : 'Personen'}</h3></div>
      <div class="day-people" style="padding:8px 0">${state.persons.map((p) => personChip(p, personIds.includes(p.id))).join('')}</div>
      ${!ok ? '<div class="banner warn">⚠️ Passt so nicht für alle Ausgewählten.</div>' : ''}
      <ul class="ing">${list.filter((i) => !i.alt).map(ingRow).join('')}</ul>
      ${fit.alt.length && r.variant ? `<h3 style="margin-top:14px">🌱 Ersatz-Portion für ${esc(altNames)}</h3><ul class="ing">${list.filter((i) => i.alt).map(ingRow).join('')}</ul>${r.variant.note ? `<p class="hint">${esc(r.variant.note)}</p>` : ''}` : ''}
      ${milkP && r.ing.some((i) => /^milch\b/i.test(i.name)) ? `<p class="hint">🥛 Milch durch ${esc(milkP.milk)} ersetzt (${esc(milkP.name)}).</p>` : ''}
    </section>
    <section class="card">
      <h3>Zubereitung</h3>
      <ol class="steps" style="margin-top:10px">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.tips.map((t) => `<p class="hint">💡 ${esc(t)}</p>`).join('')}
      ${r.variant && !fit.alt.length ? `<p class="hint">🌱 Vegetarische Variante: ${esc(r.variant.ing.map((i) => i.name).join(', '))}${r.variant.note ? ' – ' + esc(r.variant.note) : ''}</p>` : ''}
      <button class="btn block" id="wake">📱 Kochmodus (Bildschirm bleibt an)</button>
    </section>
    <section class="card" id="rate">
      <h3>Wie hat es geschmeckt?</h3>
      ${state.persons.map((p) => `<div class="rate-row"><span>${esc(p.name)}</span><span class="stars" data-pid="${p.id}">${[1, 2, 3, 4, 5].map((s) => `<button data-s="${s}" class="${(state.ratings[id]?.[p.id] || 0) >= s ? 'on' : ''}" aria-label="${s} Sterne">★</button>`).join('')}</span></div>`).join('')}
      <div class="grid2" style="margin-top:10px">
        <button class="btn ${fav ? 'primary' : ''}" id="fav">${fav ? '❤️ Favorit' : '🤍 Favorit'}</button>
        <button class="btn ${bad ? 'danger' : ''}" id="bad">👎 Nicht so gut</button>
      </div>
      ${day ? `<button class="btn block" id="cooked" style="margin-top:10px">${day.cooked ? '✅ Gekocht' : '✅ Heute gekocht'}</button>` : ''}
    </section>`,
    mount(root) {
      $$('.day-people .pp', root).forEach((b) => b.addEventListener('click', () => {
        const pid = b.dataset.pid;
        const ids = personIds.includes(pid) ? personIds.filter((x) => x !== pid) : [...personIds, pid];
        const qs = new URLSearchParams({ p: ids.join(',') });
        go(`/recipe/${id}?${qs}`, true);
      }));
      $$('.stars', root).forEach((st) => $$('button', st).forEach((b) => b.addEventListener('click', async () => { await S.rate(id, st.dataset.pid, +b.dataset.s); renderStars(st, state.ratings[id]?.[st.dataset.pid] || 0); })));
      $('#fav', root).addEventListener('click', async () => { await S.toggleFav(id); refresh(); });
      $('#bad', root).addEventListener('click', async () => { toast((await S.toggleDislike(id)) ? 'Wird nicht mehr vorgeschlagen' : 'Wird wieder vorgeschlagen'); refresh(); });
      $('#cooked', root)?.addEventListener('click', async () => { await S.markCooked(id, day.date); day.cooked = true; await S.savePlan(mon); toast('Als gekocht gespeichert'); refresh(); });
      $('#wake', root).addEventListener('click', async (e) => {
        try { if (window._wl) { await window._wl.release(); window._wl = null; e.target.textContent = '📱 Kochmodus (Bildschirm bleibt an)'; return; } window._wl = await navigator.wakeLock.request('screen'); e.target.textContent = '📱 Kochmodus an – tippen zum Beenden'; } catch { toast('Auf diesem Gerät nicht möglich'); }
      });
      if (q.rate) setTimeout(() => $('#rate', root)?.scrollIntoView({ behavior: 'smooth' }), 100);
    },
  };
});
function renderStars(st, v) { $$('button', st).forEach((b) => b.classList.toggle('on', +b.dataset.s <= v)); }

function addToPlan(id) {
  const mon = S.mondayOf(), next = addDays(mon, 7);
  const opts = [...S.weekDays(mon), ...S.weekDays(next)].filter((d) => d >= todayKey());
  modal({
    title: 'Welcher Tag?',
    body: `<div class="chips">${opts.map((d) => `<button class="chip" data-d="${d}">${S.dayName(d).slice(0, 2)} ${S.fmtDay(d)}</button>`).join('')}</div>`,
    onMount(w, close) {
      $$('[data-d]', w).forEach((b) => b.addEventListener('click', async () => {
        const date = b.dataset.d, m = S.mondayOf(date), plan = S.getPlan(m);
        const day = plan.days.find((x) => x.date === date);
        day.recipeId = id; day.locked = true; day.skip = false;
        await S.savePlan(m); close(); toast(`Für ${S.dayName(date)} eingeplant`);
      }));
    },
  });
}

function recipeText(r, list, n) {
  return `${r.title} (${n} Personen, ${r.time} Min)\n\nZutaten:\n${list.map((i) => `• ${fmtQty(i.qty, i.unit)} ${i.name}${i.alt ? ' (Ersatz)' : ''}`.replace('•  ', '• ')).join('\n')}\n\nZubereitung:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
}
async function shareRecipe(r, list, n) {
  const text = recipeText(r, list, n);
  if (navigator.share) { try { await navigator.share({ title: r.title, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  await navigator.clipboard?.writeText(text); toast('Rezept kopiert');
}

// ---------- Rezepte durchsuchen ----------
let filt = { q: '', protein: '', tag: '', device: '' };
route('/recipes', () => {
  const pros = Object.entries(PROTEINS);
  return {
    title: 'Rezepte', sub: `${state.recipes.length} Rezepte`,
    actions: [{ icon: '＋', label: 'Eigenes Rezept', onClick: () => go('/own/new') }],
    html: `
    <input class="input search" id="q" placeholder="🔍 Rezept oder Zutat suchen …" value="${attr(filt.q)}">
    <div class="chips" id="fp"><button class="chip toggle ${!filt.protein ? 'on' : ''}" data-p="">Alle</button>${pros.map(([k, p]) => `<button class="chip toggle ${filt.protein === k ? 'on' : ''}" data-p="${k}">${p.icon} ${p.label}</button>`).join('')}</div>
    <div class="chips" id="ft">${[['', 'Alle'], ['schnell', '⚡ schnell'], ['grill', '🔥 Grill'], ['leicht', '🥗 leicht'], ['suppe', '🍲 Suppe'], ['deftig', '🍖 deftig'], ['wochenende', '⏳ Wochenende'], ['own', '✍️ eigene']].map(([k, l]) => `<button class="chip toggle ${filt.tag === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <select class="input" id="fd" style="margin-bottom:12px"><option value="">Alle Geräte</option>${Object.entries(DEVICES).map(([k, l]) => `<option value="${k}" ${filt.device === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    <div class="card" style="padding:0" id="list"></div>`,
    mount(root) {
      const draw = () => {
        const q = filt.q.toLowerCase();
        const res = state.recipes.filter((r) => (!filt.protein || r.protein === filt.protein)
          && (!filt.tag || (filt.tag === 'own' ? r.source === 'own' : r.tags.includes(filt.tag)))
          && (!filt.device || r.devices.includes(filt.device))
          && (!q || r.title.toLowerCase().includes(q) || r.ing.some((i) => i.name.toLowerCase().includes(q))));
        $('#list', root).innerHTML = res.slice(0, 400).map((r) => `<a class="list-row" href="#/recipe/${r.id}"><span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b><small>⏱ ${r.time} Min · ${COST_LABEL[r.cost]}${r.variant ? ' · 🌱 mit Veggie-Ersatz' : ''}${state.favs.includes(r.id) ? ' · ❤️' : ''}${state.dislikes.includes(r.id) ? ' · 👎' : ''}</small></span><span class="chev">›</span></a>`).join('') || '<p class="empty">Nichts gefunden.</p>';
      };
      draw();
      $('#q', root).addEventListener('input', debounce((e) => { filt.q = e.target.value.trim(); draw(); }, 150));
      $$('#fp .chip', root).forEach((b) => b.addEventListener('click', () => { filt.protein = b.dataset.p; $$('#fp .chip', root).forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
      $$('#ft .chip', root).forEach((b) => b.addEventListener('click', () => { filt.tag = b.dataset.t; $$('#ft .chip', root).forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
      $('#fd', root).addEventListener('change', (e) => { filt.device = e.target.value; draw(); });
    },
  };
});

// ---------- Einkaufsliste ----------
// Einkaufszettel nach Markt: Woche-Zuordnung > Angebot > gemerkte Zuordnung > Standardmarkt
const defaultShop = () => (SHOP_NAMES.includes(state.settings.defaultStore) ? state.settings.defaultStore : SHOP_NAMES[0]);
function storeOf(it, plan) {
  const n = it.name.toLowerCase();
  const ok = (x) => (x && SHOP_NAMES.includes(x) ? x : null);
  const offer = Object.entries(plan.offerStore || {}).find(([o]) => n.includes(o));
  return ok(plan.itemStore?.[n]) || ok(offer?.[1]) || ok(state.settings.itemStore?.[n]) || defaultShop();
}
const isOffer = (it, plan) => (plan.offers || []).some((o) => it.name.toLowerCase().includes(o.toLowerCase()));

route('/shop', () => {
  const mon = curWeek();
  const plan = S.getPlan(mon);
  const onlyRest = query().rest !== '0';
  const from = onlyRest && mon === S.mondayOf() ? todayKey() : null;
  const items = P.shoppingList(plan, from);
  const byStore = state.settings.shopBy !== 'cat';
  const normal = items.filter((it) => !it.pantry), spices = items.filter((it) => it.pantry);
  const open = normal.filter((i) => !plan.checked[i.key]).length;
  const row = (it) => {
    const st = it.pantry ? '' : storeOf(it, plan);
    return `<div class="shop-item ${plan.checked[it.key] ? 'done' : ''}" data-k="${attr(it.key)}"><span class="box">✓</span><span class="txt">${it.qty ? `<b>${esc(fmtQty(it.qty, it.unit, true))}</b> ` : ''}${esc(it.name)}${isOffer(it, plan) ? ' <span class="tag g">Angebot</span>' : ''}<small>${esc(it.uses.join(', '))}</small></span>${st ? `<button class="st-btn" data-mv="${attr(it.key)}" aria-label="Markt ändern">${byStore ? '⇄' : esc(st) + ' ▾'}</button>` : ''}</div>`;
  };
  const catBlocks = (list, sub) => CAT_ORDER.filter((c) => list.some((it) => it.cat === c)).map((c) => {
    const g = list.filter((it) => it.cat === c).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return sub ? `<div class="shop-sub">${esc(CAT_NAMES[c])}</div>${g.map(row).join('')}` : `<div class="shop-cat">${esc(CAT_NAMES[c])}</div><div class="card" style="padding:0">${g.map(row).join('')}</div>`;
  }).join('');
  const main = byStore ? SHOPS.map(([n, url]) => {
    const g = normal.filter((it) => storeOf(it, plan) === n);
    if (!g.length) return '';
    const left = g.filter((it) => !plan.checked[it.key]).length;
    return `<div class="shop-cat store">🏪 ${esc(n)} <small>· ${left} offen</small> <a href="${attr(url)}" target="_blank" rel="noopener">Prospekt ↗</a></div><div class="card" style="padding:0">${catBlocks(g, true)}</div>`;
  }).join('') : catBlocks(normal, false);
  return {
    title: 'Einkaufsliste', sub: `${weekLabel(mon)} · ${open} offen`,
    actions: [
      { icon: '‹', label: 'Vorige Woche', onClick: () => go(`/shop?w=${addDays(mon, -7)}`) },
      { icon: '›', label: 'Nächste Woche', onClick: () => go(`/shop?w=${addDays(mon, 7)}`) },
    ],
    menu: [
      { icon: '📤', label: 'Liste teilen (WhatsApp, Nachricht …)', onClick: () => shareList(items, plan, byStore) },
      { icon: '↩️', label: 'Alle Haken entfernen', onClick: async () => { plan.checked = {}; await S.savePlan(mon); refresh(); } },
      ...(plan.extra.length ? [{ icon: '🗑️', label: 'Eigene Einträge löschen', onClick: async () => { plan.extra = []; await S.savePlan(mon); refresh(); } }] : []),
      ...(Object.keys(state.settings.itemStore || {}).length ? [{ icon: '🧹', label: 'Gemerkte Markt-Zuordnungen vergessen', onClick: async () => { state.settings.itemStore = {}; plan.itemStore = {}; await S.saveSettings(); await S.savePlan(mon); refresh(); } }] : []),
    ],
    html: `
    ${mon === S.mondayOf() ? `<div class="seg" id="rest"><button data-r="1" class="${onlyRest ? 'on' : ''}">Ab heute</button><button data-r="0" class="${!onlyRest ? 'on' : ''}">Ganze Woche</button></div>` : ''}
    <div class="seg" id="by"><button data-b="store" class="${byStore ? 'on' : ''}">🏪 Nach Markt</button><button data-b="cat" class="${!byStore ? 'on' : ''}">🗂️ Nach Abteilung</button></div>
    <div class="row"><input class="input" id="extra" placeholder="＋ Eigener Eintrag (z. B. Kaffee)"><button class="btn primary" id="add">＋</button></div>
    ${!items.length ? `<p class="empty">Noch nichts geplant. <a href="#/week?w=${mon}">Zum Wochenplan</a></p>` : ''}
    ${main}
    ${spices.length ? `<div class="shop-cat">🧂 Vorrat prüfen (Gewürze, Öl …)</div><div class="card" style="padding:0">${spices.sort((a, b) => a.name.localeCompare(b.name, 'de')).map(row).join('')}</div>` : ''}
    <p class="hint center">Mit ⇄ bzw. ▾ eine Zutat einem anderen Markt zuordnen – die App merkt sich das. Angebote landen automatisch beim richtigen Markt, der Rest bei ${esc(defaultShop())}. Was ihr schon im Haus habt, einfach abhaken.</p>`,
    keepScroll: true,
    mount(root) {
      $$('#rest button', root).forEach((b) => b.addEventListener('click', () => go(`/shop?w=${mon}&rest=${b.dataset.r}`, true)));
      $$('#by button', root).forEach((b) => b.addEventListener('click', async () => { state.settings.shopBy = b.dataset.b; await S.saveSettings(); refresh(); }));
      $$('.shop-item', root).forEach((el) => el.addEventListener('click', async (e) => {
        if (e.target.closest('[data-mv]')) return;
        const k = el.dataset.k;
        if (plan.checked[k]) delete plan.checked[k]; else plan.checked[k] = true;
        el.classList.toggle('done', !!plan.checked[k]);
        await S.savePlan(mon);
      }));
      $$('[data-mv]', root).forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const it = items.find((x) => x.key === b.dataset.mv); if (!it) return;
        const cur = storeOf(it, plan), n = it.name.toLowerCase();
        openMenu(SHOP_NAMES.map((name) => ({ icon: name === cur ? '✅' : '🏪', label: `${name}${name === cur ? ' (jetzt)' : ''}`, onClick: async () => {
          plan.itemStore = { ...(plan.itemStore || {}), [n]: name };
          state.settings.itemStore = { ...(state.settings.itemStore || {}), [n]: name };
          await S.savePlan(mon); await S.saveSettings(); toast(`${it.name} → ${name} (gemerkt)`); refresh();
        } })));
      }));
      const add = async () => { const v = $('#extra', root).value.trim(); if (!v) return; plan.extra.push(v); await S.savePlan(mon); refresh(); };
      $('#add', root).addEventListener('click', add);
      $('#extra', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    },
  };
});

async function shareList(items, plan, byStore) {
  const open = items.filter((i) => !plan.checked[i.key]);
  const line = (i) => `☐ ${i.qty ? fmtQty(i.qty, i.unit, true) + ' ' : ''}${i.name}`;
  const lines = [];
  const byCat = (list) => { for (const c of CAT_ORDER) { const g = list.filter((i) => i.cat === c); if (g.length) { lines.push(`${CAT_NAMES[c]}:`); g.forEach((i) => lines.push(line(i))); } } };
  const normal = open.filter((i) => !i.pantry), spices = open.filter((i) => i.pantry);
  if (byStore) {
    for (const n of SHOP_NAMES) {
      const g = normal.filter((i) => storeOf(i, plan) === n);
      if (!g.length) continue;
      lines.push(`\n🏪 ${n.toUpperCase()}`); byCat(g);
    }
  } else { lines.push(''); byCat(normal); }
  if (spices.length) { lines.push('\nVorrat prüfen:'); spices.forEach((i) => lines.push(line(i))); }
  const text = `Einkaufsliste ${weekLabel(plan.week)}\n${lines.join('\n')}`;
  if (navigator.share) { try { await navigator.share({ title: 'Einkaufsliste', text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  await navigator.clipboard?.writeText(text); toast('Liste kopiert');
}

// ---------- Favoriten & Bewertungen ----------
route('/favs', () => {
  const rowR = (r, extra = '') => `<a class="list-row" href="#/recipe/${r.id}"><span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b><small>${extra || `⏱ ${r.time} Min · ${COST_LABEL[r.cost]}`}</small></span><span class="chev">›</span></a>`;
  const favs = state.favs.map((id) => state.byId[id]).filter(Boolean);
  const bad = state.dislikes.map((id) => state.byId[id]).filter(Boolean);
  const rated = Object.keys(state.ratings).map((id) => ({ r: state.byId[id], avg: P.avgRating(id) })).filter((x) => x.r && x.avg != null).sort((a, b) => b.avg - a.avg);
  const hist = [...state.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15).filter((h) => state.byId[h.id]);
  return {
    title: 'Favoriten',
    html: `
    <h2 class="sec">❤️ Favoriten (${favs.length})</h2>
    <div class="card" style="padding:0">${favs.map((r) => rowR(r)).join('') || '<p class="empty">Noch keine Favoriten. Im Rezept auf 🤍 tippen.</p>'}</div>
    <h2 class="sec">⭐ Bewertet</h2>
    <div class="card" style="padding:0">${rated.map(({ r, avg }) => rowR(r, `${'★'.repeat(Math.round(avg))}${'☆'.repeat(5 - Math.round(avg))} · ${Object.entries(state.ratings[r.id]).map(([pid, s]) => `${state.persons.find((p) => p.id === pid)?.name || '?'} ${s}`).join(', ')}`)).join('') || '<p class="empty">Noch nichts bewertet.</p>'}</div>
    <h2 class="sec">👎 Nicht so gut geschmeckt (${bad.length})</h2>
    <div class="card" style="padding:0">${bad.map((r) => rowR(r, 'wird nicht mehr vorgeschlagen')).join('') || '<p class="empty">Bisher hat alles geschmeckt 🎉</p>'}</div>
    <h2 class="sec">🕘 Zuletzt gekocht</h2>
    <div class="card" style="padding:0">${hist.map((h) => rowR(state.byId[h.id], `${S.dayName(h.date)}, ${fmtDate(h.date + 'T12:00')}`)).join('') || '<p class="empty">Im Wochenplan über ⋯ → „Als gekocht markieren“.</p>'}</div>`,
  };
});

// ---------- Einstellungen ----------
route('/settings', () => {
  const s = state.settings;
  return {
    title: 'Mehr',
    html: `
    <h2 class="sec">👨‍👩‍👧‍👦 Personen</h2>
    <div class="card" style="padding:0">${state.persons.map((p) => `<a class="list-row" href="#/person/${p.id}"><span class="ic" style="color:${p.color}">●</span><span class="grow"><b>${esc(p.name)}</b><small>${esc(personSummary(p))}</small></span><span class="chev">›</span></a>`).join('')}
      <button class="list-row" id="addp"><span class="ic">＋</span><span class="grow">Person hinzufügen</span></button></div>
    <h2 class="sec">⏱ Zeit & Budget</h2>
    <div class="card form">
      <label class="field"><span>Kochzeit unter der Woche (max. Minuten)</span><input class="input" type="number" id="mwd" value="${s.maxWeekday}" min="10" step="5"></label>
      <label class="field"><span>Kochzeit am Wochenende (max. Minuten)</span><input class="input" type="number" id="mwe" value="${s.maxWeekend}" min="10" step="5"></label>
      <label class="field"><span>Standard-Budget pro Woche (€, 0 = ohne)</span><input class="input" type="number" id="bud" value="${s.budget}" min="0" step="5"></label>
      <p class="hint">Das Budget kannst du jede Woche im Wochenplan anpassen. Die Kosten sind grobe Schätzungen pro Portion (günstig ≈ 1,80 €, mittel ≈ 3 €, teurer ≈ 4,50 €).</p>
    </div>
    <h2 class="sec">🌤️ Wetter</h2>
    <div class="card form">
      <div class="row between"><span>Ort: <b>${esc(s.place.name)}</b></span><button class="btn small" id="place">Ändern</button></div>
      <label class="field" style="margin-top:10px"><span>Grillwetter ab (°C, trocken)</span><input class="input" type="number" id="gf" value="${s.grillFrom}"></label>
      <label class="field"><span>Leichte Küche ab (°C)</span><input class="input" type="number" id="hf" value="${s.hotFrom}"></label>
      <label class="field"><span>Deftiges unter (°C)</span><input class="input" type="number" id="cb" value="${s.coldBelow}"></label>
      <p class="hint">Vorhersage von Open-Meteo (bis 16 Tage). Ohne Internet plant die App nach Jahreszeit.</p>
    </div>
    <h2 class="sec">🍳 Geräte</h2>
    <div class="card"><div class="chips">${Object.entries(DEVICES).map(([k, l]) => `<button class="chip toggle ${s.devices[k] !== false ? 'on' : ''}" data-dev="${k}">${esc(l)}</button>`).join('')}</div>
      <p class="hint">Ausgeschaltete Geräte (z. B. Grill im Winter eingemottet) werden nicht eingeplant.</p></div>
    <h2 class="sec">🏷️ Märkte & Prospekte</h2>
    <div class="card" style="padding:0">${STORES.map(([n, u]) => `<a class="list-row" href="${u}" target="_blank" rel="noopener"><span class="grow"><b>${esc(n)}</b></span><span class="chev">↗</span></a>`).join('')}</div>
    <div class="card form"><label class="field"><span>Standardmarkt für den Einkaufszettel</span><select class="input" id="defst">${SHOP_NAMES.map((n) => `<option ${n === defaultShop() ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <p class="hint">Zutaten landen hier, außer sie sind bei einem anderen Markt im Angebot oder du hast sie umsortiert (${Object.keys(s.itemStore || {}).length} gemerkt).</p></div>
    <h2 class="sec">🧭 Eigene Richtungen</h2>
    <div class="card" style="padding:0">${(s.customStyles || []).map((c) => `<div class="list-row"><span class="ic">⭐</span><span class="grow"><b>${esc(c.name)}</b><small>${esc(c.words.join(', '))}</small></span><button class="icon-btn" data-del-style="${c.id}" aria-label="Löschen">✕</button></div>`).join('')}
      <button class="list-row" id="addstyle"><span class="ic">＋</span><span class="grow"><b>Neue Richtung</b><small>z. B. „Kartoffeltag“ mit Kartoffel, Knödel. Im Wochenplan pro Tag wählbar.</small></span></button></div>
    <h2 class="sec">✍️ Eigene Rezepte</h2>
    <div class="card" style="padding:0">${state.own.map((o) => { const r = state.byId[o.id]; return r ? `<a class="list-row" href="#/recipe/${r.id}"><span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b></span><span class="chev">›</span></a>` : ''; }).join('')}
      <a class="list-row" href="#/own/new"><span class="ic">＋</span><span class="grow">Eigenes Rezept anlegen</span></a></div>
    <h2 class="sec">💾 Daten</h2>
    <div class="card" style="padding:0">
      <button class="list-row" id="exp"><span class="ic">📤</span><span class="grow"><b>Backup exportieren</b><small>Favoriten, Bewertungen, Pläne, eigene Rezepte</small></span></button>
      <button class="list-row" id="imp"><span class="ic">📥</span><span class="grow"><b>Backup wiederherstellen</b><small>z. B. auf einem zweiten Gerät</small></span></button>
      <button class="list-row danger" id="reset"><span class="ic">🗑️</span><span class="grow">Alles zurücksetzen</span></button>
    </div>
    <p class="hint center">Rezept-App ${VERSION} · ${state.recipes.length} Rezepte · Alle Daten bleiben auf diesem Gerät.</p>`,
    mount(root) {
      const num = (id, key) => $(id, root).addEventListener('change', async (e) => { s[key] = Math.max(0, +e.target.value || 0); await S.saveSettings(); toast('Gespeichert'); });
      num('#mwd', 'maxWeekday'); num('#mwe', 'maxWeekend'); num('#bud', 'budget'); num('#gf', 'grillFrom'); num('#hf', 'hotFrom'); num('#cb', 'coldBelow');
      $$('[data-dev]', root).forEach((b) => b.addEventListener('click', async () => { const k = b.dataset.dev; s.devices[k] = s.devices[k] === false; b.classList.toggle('on', s.devices[k]); await S.saveSettings(); }));
      $('#place', root).addEventListener('click', changePlace);
      $('#addp', root).addEventListener('click', async () => {
        const name = await promptDlg('Name der Person'); if (!name) return;
        const id = 'p' + Date.now().toString(36);
        state.persons.push({ id, name, color: ['#7c3aed', '#0891b2', '#ca8a04', '#be123c'][state.persons.length % 4], allowed: Object.keys(PROTEINS), noFat: false, rarely: [], milk: '', avoid: [], usual: false });
        await S.savePersons(); go(`/person/${id}`);
      });
      $('#defst', root).addEventListener('change', async (e) => { s.defaultStore = e.target.value; await S.saveSettings(); toast('Gespeichert'); });
      $('#addstyle', root).addEventListener('click', async () => { if (await newCustomStyle()) refresh(); });
      $$('[data-del-style]', root).forEach((b) => b.addEventListener('click', async () => { s.customStyles = s.customStyles.filter((c) => c.id !== b.dataset.delStyle); await S.saveSettings(); refresh(); }));
      $('#exp', root).addEventListener('click', exportBackup);
      $('#imp', root).addEventListener('click', importBackup);
      $('#reset', root).addEventListener('click', async () => { if (!(await confirmDlg('Wirklich alle Favoriten, Bewertungen, Pläne und eigenen Rezepte löschen?', 'Löschen', true))) return; const db = await import('./db.js'); await db.clear(); await S.load(); toast('Zurückgesetzt'); go('/week'); });
    },
  };
});

function personSummary(p) {
  const all = Object.keys(PROTEINS);
  const missing = all.filter((k) => !p.allowed.includes(k));
  let t = !missing.length ? 'isst alles' : p.allowed.length === 1 && p.allowed[0] === 'veg' ? 'vegetarisch'
    : missing.length <= 3 ? `alles außer ${missing.map((k) => PROTEINS[k].label).join(', ')}` : `nur ${p.allowed.filter((k) => k !== 'veg').map((k) => PROTEINS[k].label).join(', ')} (und vegetarisch)`;
  if (p.noFat) t += ' · nur mageres Fleisch';
  if (p.rarely?.length) t += ` · selten ${p.rarely.map((k) => PROTEINS[k].label).join(', ')}`;
  if (p.milk) t += ` · ${p.milk}`;
  if (p.avoid?.length) t += ` · ohne ${p.avoid.join(', ')}`;
  if (!p.usual) t += ' · meist nicht da';
  return t;
}

function changePlace() {
  modal({
    title: 'Ort für das Wetter',
    body: `<div class="row"><input class="input" id="pl-q" placeholder="z. B. Hachenburg"><button class="btn" id="pl-s">Suchen</button></div><div id="pl-r" class="card" style="padding:0;margin-top:10px"></div>`,
    onMount(w, close) {
      $('#pl-s', w).addEventListener('click', async () => {
        try {
          const res = await geocode($('#pl-q', w).value.trim());
          $('#pl-r', w).innerHTML = res.map((r, i) => `<button class="list-row" data-i="${i}">${esc(r.name)}</button>`).join('') || '<p class="empty">Nichts gefunden</p>';
          $$('[data-i]', w).forEach((b) => b.addEventListener('click', async () => { state.settings.place = res[+b.dataset.i]; await S.saveSettings(); await refreshWeather(true); close(); refresh(); }));
        } catch { toast('Suche braucht Internet'); }
      });
    },
  });
}

route('/person/:id', ({ id }) => {
  const p = state.persons.find((x) => x.id === id);
  if (!p) return go('/settings', true);
  return {
    title: p.name, back: '/settings',
    html: `
    <div class="card form">
      <label class="field"><span>Name</span><input class="input" id="pn" value="${attr(p.name)}"></label>
      <label class="switch"><span>Ist normalerweise da</span><input type="checkbox" id="pu" ${p.usual ? 'checked' : ''}></label>
      <p class="hint">Wer „normalerweise da“ ist, wird in neuen Wochen automatisch angehakt.</p>
    </div>
    <h2 class="sec">Isst …</h2>
    <div class="card"><div class="chips" id="pa">${Object.entries(PROTEINS).map(([k, x]) => `<button class="chip toggle ${p.allowed.includes(k) ? 'on' : ''}" data-k="${k}">${x.icon} ${x.label}</button>`).join('')}</div>
      <label class="switch"><span>Nur mageres Fleisch (nichts Durchwachsenes/Fettes)</span><input type="checkbox" id="pf" ${p.noFat ? 'checked' : ''}></label>
      <div class="field" style="margin-top:10px"><span>Nur selten</span><div class="chips" id="pr">${Object.entries(PROTEINS).filter(([k]) => k !== 'veg').map(([k, x]) => `<button class="chip toggle ${p.rarely?.includes(k) ? 'on' : ''}" data-k="${k}">${x.label}</button>`).join('')}</div></div>
      <p class="hint">Wer kein Fleisch dieser Sorte isst, bekommt automatisch eine vegetarische Ersatz-Portion, wenn das Rezept eine hat.</p></div>
    <h2 class="sec">Allergien & Ersatz</h2>
    <div class="card form">
      <label class="field"><span>Verträgt nicht / mag nicht (Zutaten, mit Komma)</span><input class="input" id="pv" value="${attr((p.avoid || []).join(', '))}" placeholder="z. B. Ananas, Pilze"></label>
      <label class="field"><span>Statt Milch</span><input class="input" id="pm" value="${attr(p.milk || '')}" placeholder="leer = normale Milch, z. B. Hafermilch"></label>
    </div>
    <button class="btn primary big block" id="save">Speichern</button>
    ${state.persons.length > 1 ? '<button class="btn block danger" id="del" style="margin-top:10px">Person entfernen</button>' : ''}`,
    mount(root) {
      $$('#pa .chip, #pr .chip', root).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
      $('#save', root).addEventListener('click', async () => {
        p.name = $('#pn', root).value.trim() || p.name;
        p.usual = $('#pu', root).checked;
        p.allowed = $$('#pa .chip.on', root).map((b) => b.dataset.k);
        if (!p.allowed.length) p.allowed = ['veg'];
        p.noFat = $('#pf', root).checked;
        p.rarely = $$('#pr .chip.on', root).map((b) => b.dataset.k);
        p.avoid = $('#pv', root).value.split(',').map((x) => x.trim()).filter(Boolean);
        p.milk = $('#pm', root).value.trim();
        await S.savePersons(); toast('Gespeichert'); go('/settings');
      });
      $('#del', root)?.addEventListener('click', async () => {
        if (!(await confirmDlg(`${p.name} entfernen?`, 'Entfernen', true))) return;
        state.persons = state.persons.filter((x) => x.id !== id);
        await S.savePersons(); go('/settings');
      });
    },
  };
});

// ---------- Eigene Rezepte ----------
const OWN_TEMPLATE = `# Name des Rezepts
@ 30 | m | huhn | herd | ganz | schnell
+ *500 g Hähnchenbrust
+ 2 Paprika
+ 250 g Reis
+ Salz, Pfeffer
- Erster Schritt …
- Zweiter Schritt …
v 150 g Halloumi | Statt Hähnchen Halloumi braten.`;
route('/own/:id', ({ id }) => {
  const own = id === 'new' ? null : state.own.find((o) => o.id === id);
  return {
    title: own ? 'Rezept bearbeiten' : 'Eigenes Rezept', back: own ? `/recipe/${id}` : '/recipes',
    html: `
    <div class="card">
      <textarea class="input" id="txt" rows="16" style="font-family:ui-monospace,monospace;font-size:14px">${esc(own ? own.text : OWN_TEMPLATE)}</textarea>
    </div>
    <div class="card hint">
      <b>So geht's:</b><br>
      <code>#</code> Titel · <code>+</code> Zutat für 4 Personen (<code>*</code> = Fleisch/Fisch, wird bei Ersatz-Portionen weniger) · <code>-</code> Schritt · <code>!</code> Tipp<br>
      <code>v</code> vegetarischer Ersatz für 1 Person, Zutaten mit <code>;</code> getrennt, nach <code>|</code> ein Hinweis<br>
      <code>@</code> Minuten | Kosten (g = günstig, m = mittel, t = teurer) | ${Object.keys(PROTEINS).join(', ')} | Geräte: ${Object.keys(DEVICES).join(', ')} | Saison: fr, so, he, wi oder ganz | Tags: ${Object.keys(TAGS).join(', ')}
    </div>
    <button class="btn primary big block" id="save">Speichern</button>
    ${own ? '<button class="btn block danger" id="del" style="margin-top:10px">Löschen</button>' : ''}`,
    mount(root) {
      $('#save', root).addEventListener('click', async () => {
        try { const nid = await S.saveOwn($('#txt', root).value, own?.id); toast('Gespeichert'); go(`/recipe/${nid}`); } catch (e) { toast(e.message); }
      });
      $('#del', root)?.addEventListener('click', async () => { if (await confirmDlg('Rezept löschen?', 'Löschen', true)) { await S.deleteOwn(id); go('/recipes'); } });
    },
  };
});

// ---------- Backup ----------
async function exportBackup() {
  await S.setBackupDone();
  await shareFile(`RezeptApp-Backup_${todayKey()}.json`, JSON.stringify(S.backupData()), 'application/json', 'Backup der Rezept-App');
  toast('Backup erstellt'); refresh();
}
async function importBackup() {
  const f = await pickFile('.json,application/json');
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!(await confirmDlg('Backup einspielen? Die Daten auf diesem Gerät werden ersetzt.', 'Einspielen', true))) return;
    await S.restore(data); toast('Backup wiederhergestellt'); go('/week');
  } catch (e) { toast(e.message || 'Datei konnte nicht gelesen werden'); }
}

// ---------- Start ----------
route('/', () => go('/week', true));
setRenderer(render);
window.addEventListener('hashchange', render);
S.load().then(render).catch((e) => { app.innerHTML = `<div class="card" style="margin:20px"><p>Die App konnte nicht starten:</p><pre>${esc(e.message)}</pre></div>`; });

if ('serviceWorker' in navigator) {
  const offer = (nw) => {
    if (!nw || !navigator.serviceWorker.controller || document.querySelector('.update-bar')) return;
    const b = document.createElement('div'); b.className = 'update-bar';
    b.innerHTML = '<span>Neue Version verfügbar</span><button class="btn small primary">Aktualisieren</button>';
    b.querySelector('button').onclick = () => { nw.postMessage('skip'); };
    document.body.appendChild(b);
  };
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    offer(reg.waiting); // Update schon geladen, aber noch nicht aktiviert (z. B. Knopf beim letzten Mal nicht getippt)
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => { if (nw.state === 'installed') offer(nw); });
    });
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
