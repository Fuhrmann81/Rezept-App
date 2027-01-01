// Rezept-App – Hauptdatei: Shell, Wochenplan, Rezepte, Einkauf, Favoriten, Einstellungen
import { $, $$, esc, attr, modal, toast, confirmDlg, promptDlg, todayKey, addDays, fmtDate, pickFile, pickFiles, shareFile, debounce, uid } from './ui.js';
import * as S from './store.js';
import { route, go, match, current, query, setRenderer, refresh } from './nav.js';
import * as P from './planner.js';
import { PROTEINS, DEVICES, DEVICE_GROUPS, SEASONS, COST_LABEL, TAGS, CAT_NAMES, CAT_ORDER, emoji, fmtQty, parseIng, category, isPantry } from './recipes.js';
import { refreshWeather, wxIcon, wxText, geocode } from './weather.js';
import { STYLES, matchStyle, styleLabel, styleIcon } from './styles.js';
import { DIETS, ALLERGENS, DISLIKE_PICKS, PORTIONS, applyDiet, dietLabel } from './diet.js';
import * as I from './import.js';
import { CONFIG } from './config.js';

export const VERSION = '2.4.0';
const { state } = S;
const app = document.getElementById('app');

// ---------- Shell ----------
async function render() {
  const path = current();
  if (!state.settings.setupDone && !/^\/(setup|person)/.test(path)) return go('/setup', true);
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
  ${v.noTabs ? '' : `<nav class="tabbar">
    ${tab('/week', '🗓️', 'Woche', tabPath)}${tab('/recipes', '📖', 'Rezepte', tabPath)}${tab('/shop', '🛒', 'Einkauf', tabPath)}${tab('/pantry', '🧺', 'Vorrat', tabPath)}${tab('/favs', '❤️', 'Favoriten', tabPath)}${tab('/settings', '⚙️', 'Mehr', tabPath)}
  </nav>`}`;
  document.body.classList.toggle('has-tabs', !v.noTabs);
  $('[data-back]', app)?.addEventListener('click', () => (typeof v.back === 'string' ? go(v.back) : history.back()));
  $$('[data-act-i]', app).forEach((b) => b.addEventListener('click', () => v.actions[+b.dataset.actI].onClick()));
  $('[data-menu]', app)?.addEventListener('click', () => openMenu(v.menu));
  if (!v.keepScroll) window.scrollTo(0, 0);
  if (v.mount) v.mount($('#main'));
}
function tab(path, icon, label, cur) {
  const on = cur === path || (path === '/recipes' && cur === '/recipe') || (path === '/settings' && ['/person', '/own', '/setup'].includes(cur));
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
const stores = (plan) => [...state.settings.stores.filter((x) => !plan || S.weekStores(plan).includes(x.name)).map((x) => [x.name, x.url]), ['marktguru (alle Prospekte)', 'https://www.marktguru.de/']];
let swapFrom = null; // {week, i}: Tag, dessen Rezept gerade getauscht wird
const meal = () => state.settings.meal || 'Mittagessen';

route('/week', async () => {
  const mon = curWeek();
  const plan = S.getPlan(mon);
  const today = todayKey();
  const cost = P.weekCost(plan);
  const planned = plan.days.some((d) => d.recipeId);
  return {
    title: 'Wochenplan', sub: `${meal()} · ${weekLabel(mon)}`, keepScroll: !!query().keep,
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
      <div class="field" style="margin-top:12px"><span>🏪 Einkaufen bei</span>
        <div class="chips" id="wk-st">${state.settings.stores.length ? S.weekStores(plan).map((n) => `<button class="chip toggle on" data-wst>${esc(n)}</button>`).join('') + '<button class="chip" data-wst>✏️ Märkte</button>' : '<a class="chip" href="#/settings">＋ Märkte wählen</a>'}</div>
      </div>
      <div class="field"><span>🏷️ Angebote diese Woche</span>
        <div class="chips">${plan.offers.map((o, i) => { const m = plan.offerStore?.[o.toLowerCase()]; const on = !m || S.weekStores(plan).includes(m); return `<button class="chip toggle ${on ? 'on' : ''}" data-offer="${i}" ${on ? '' : 'title="Markt ist diese Woche nicht ausgewählt" style="opacity:.55"'}>${esc(o)}${m ? ` · ${esc(m)}` : ''} ✕</button>`; }).join('')}<button class="chip" id="add-offer">＋ Angebot</button></div>
      </div>
      <a class="list-row" href="#/pantry" style="padding:10px 0;margin-bottom:8px"><span class="ic">🧺</span><span class="grow"><b>Was ist noch da?</b><small>${pantrySummary()}</small></span><span class="chev">›</span></a>
      <button class="btn primary big block" id="plan">${planned ? '🎲 Woche neu vorschlagen' : '🎲 Woche planen'}</button>
      <p class="hint center" style="margin:8px 0 0">Festgehaltene Tage (🔒) bleiben beim Neu-Vorschlagen.</p>
    </section>
    ${swapFrom?.week === mon ? `<div class="banner warn swap-banner"><span>⇅ Tag antippen, mit dem <b>${esc(S.dayName(plan.days[swapFrom.i].date))}</b> getauscht werden soll</span><button class="btn small" id="swap-x">Abbrechen</button></div>` : ''}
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
      $$('[data-wst]', root).forEach((b) => b.addEventListener('click', () => pickWeekStores(plan)));
      // Tage tauschen: ⇅ antippen, dann den Ziel-Tag antippen (am Computer auch per Ziehen)
      const doSwap = async (a, b) => {
        swapFrom = null;
        if (a === b) return go(`/week?w=${mon}&keep=1`, true);
        S.swapDays(plan, a, b); await S.savePlan(mon);
        const warn = [a, b].map((i) => plan.days[i]).filter((d) => { const r = d.recipeId && state.byId[d.recipeId]; return r && (!P.fit(r, P.personsOf(d.persons)) || r.time > (S.isWeekend(d.date) ? state.settings.maxWeekend : state.settings.maxWeekday)); });
        toast(`${S.dayName(plan.days[a].date)} ⇄ ${S.dayName(plan.days[b].date)} getauscht${warn.length ? ' – ⚠️ bitte prüfen (Zeit/Personen)' : ''}`, warn.length ? 3500 : 2200);
        go(`/week?w=${mon}&keep=1`, true);
      };
      $('#swap-x', root)?.addEventListener('click', () => { swapFrom = null; go(`/week?w=${mon}&keep=1`, true); });
      if (swapFrom?.week === mon) {
        $$('.day', root).forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doSwap(swapFrom.i, +el.dataset.i); }, true));
      } else swapFrom = null;
      $$('.day[draggable]', root).forEach((el) => {
        el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', el.dataset.i); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
        el.addEventListener('dragend', () => el.classList.remove('dragging'));
        el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
        el.addEventListener('dragleave', () => el.classList.remove('drop'));
        el.addEventListener('drop', (e) => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (Number.isInteger(from)) doSwap(from, +el.dataset.i); });
      });
      $$('[data-offer]', root).forEach((b) => b.addEventListener('click', async () => { const [o] = plan.offers.splice(+b.dataset.offer, 1); if (plan.offerStore) delete plan.offerStore[o.toLowerCase()]; await S.savePlan(mon); refresh(); }));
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
        $('[data-swap]', el)?.addEventListener('click', () => { swapFrom = { week: mon, i }; toast('Jetzt den Tag antippen, mit dem getauscht werden soll'); go(`/week?w=${mon}&keep=1`, true); });
        $('[data-lock]', el)?.addEventListener('click', async () => { d.locked = !d.locked; await S.savePlan(mon); go(`/week?w=${mon}&keep=1`, true); });
        $('[data-new]', el)?.addEventListener('click', async () => { await refreshWeather(); await otherMeal(plan, i); go(`/week?w=${mon}&keep=1`, true); });
        $$('[data-vote]', el).forEach((b) => b.addEventListener('click', () => voteDay(plan, i, +b.dataset.vote)));
        $('[data-style]', el)?.addEventListener('click', () => pickStyle(plan, i));
        $('[data-style-x]', el)?.addEventListener('click', async () => { delete d.style; if (!d.locked) P.suggestDay(plan, i); await S.savePlan(mon); go(`/week?w=${mon}&keep=1`, true); });
        $('[data-more]', el)?.addEventListener('click', () => openMenu([
          { icon: '⇅', label: 'Mit anderem Tag tauschen', onClick: () => { swapFrom = { week: mon, i }; go(`/week?w=${mon}&keep=1`, true); } },
          { icon: '🧭', label: 'Richtung vorgeben (z. B. Italienisch)', onClick: () => pickStyle(plan, i) },
          { icon: '📋', label: 'Aus Vorschlagsliste wählen', onClick: () => go(`/pick?w=${mon}&d=${i}`) },
          d.skip ? { icon: '🍽️', label: 'Doch kochen', onClick: async () => { d.skip = false; await S.savePlan(mon); refresh(); } }
            : { icon: '🚫', label: `Kein ${meal()} / auswärts`, onClick: async () => { d.skip = true; d.recipeId = null; d.locked = false; await S.savePlan(mon); refresh(); } },
          ...(d.recipeId ? [{ icon: '✅', label: 'Als gekocht markieren', onClick: async () => { await S.markCooked(d.recipeId, d.date); d.cooked = true; await S.savePlan(mon); await usePantry(d.recipeId); go(`/recipe/${d.recipeId}?w=${mon}&d=${i}&rate=1`); } },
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
  let mealHtml;
  if (d.skip) mealHtml = `<div class="meal"><span class="emo">🚫</span><div class="grow"><b>Kein ${esc(meal())} geplant</b><small>auswärts / Reste</small></div><div class="acts"><button class="icon-btn" data-more aria-label="Mehr">⋯</button></div></div>`;
  else if (!d.persons.length) mealHtml = `<div class="meal"><span class="emo">🙈</span><div class="grow"><small>Niemand da – oben antippen, wer mitisst.</small></div></div>`;
  else if (!r) mealHtml = `<div class="meal"><span class="emo">🍽️</span><div class="grow"><small>Noch nichts geplant</small></div><div class="acts"><button class="icon-btn" data-new aria-label="Vorschlagen">🎲</button><button class="icon-btn" data-more aria-label="Mehr">⋯</button></div></div>`;
  else {
    const ctx = P.score(r, { date: d.date, persons: d.persons, offers: S.activeOffers(plan), ignoreTime: true });
    const why = (ctx?.why || []).filter(([t, , k]) => t !== 'mit Ersatz-Portion' && k !== 'thumb');
    const f = P.fit(r, P.personsOf(d.persons));
    const altNames = f?.alt.length ? P.personsOf(f.alt).map((p) => p.name).join(', ') : '';
    mealHtml = `<div class="meal">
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
      </div></div>
      <div class="votes">${[[1, 'Gefällt'], [-1, 'Gefällt nicht']].map(([v, l]) => { const by = S.thumbsBy(r.id, v); return `<button class="vote ${v > 0 ? 'up' : 'down'} ${by.length ? 'on' : ''}" data-vote="${v}" aria-label="${l}${by.length ? `: ${esc(names(by))}` : ''}">${v > 0 ? '👍' : '👎'} <span>${by.length ? esc(names(by)) : l}</span></button>`; }).join('')}</div>`;
  }
  const swapping = swapFrom?.week === plan.week;
  const canDrag = !swapping && (r || d.skip) && !matchMedia('(pointer: coarse)').matches;
  return `<section class="day ${d.date === today ? 'today' : ''} ${d.date < today ? 'past' : ''} ${swapping ? (swapFrom.i === i ? 'swap-src' : 'swap-target') : ''}" data-i="${i}" ${canDrag ? 'draggable="true"' : ''}>
    <div class="day-head"><b>${S.dayName(d.date)}</b> ${S.fmtDay(d.date)}${S.isWeekend(d.date) ? ' · mehr Zeit' : ''}
      ${wx ? `<span class="wx" title="${attr(wxText(wx.code))}">${wxIcon(wx.code)} ${wx.tmax}° · ${wx.rain}% 💧</span>` : ''}
      ${r || d.skip ? `<button class="icon-btn mini swap-btn" data-swap aria-label="Mit anderem Tag tauschen" title="Mit anderem Tag tauschen">⇅</button>` : ''}</div>
    ${d.skip ? '' : `<div class="day-people">${state.persons.map((p) => personChip(p, d.persons.includes(p.id))).join('')}${d.style ? `<button class="chip small toggle on" data-style-x title="Vorgabe entfernen">${styleIcon(d.style)} ${esc(styleLabel(d.style, state.settings.customStyles))} ✕</button>` : `<button class="chip small" data-style title="Richtung vorgeben">🧭 Richtung</button>`}</div>`}
    ${mealHtml}
  </section>`;
}

const names = (persons) => persons.map((p) => p.name).join(', ');

/** Anderes Gericht für einen Tag. Gibt es keins, bleibt das bisherige stehen. */
async function otherMeal(plan, i) {
  const d = plan.days[i], old = d.recipeId;
  const c = P.suggestDay(plan, i, { avoid: old });
  if (c) d.locked = false; else { d.recipeId = old; toast('Gerade passt kein anderes Gericht'); }
  await S.savePlan(plan.week);
  return c;
}

/** Daumen direkt im Wochenplan: wem (nicht) gefällt das Gericht? Bei 👎 gleich ein anderes anbieten. */
function voteDay(plan, i, v) {
  const d = plan.days[i], r = state.byId[d.recipeId];
  const eaters = P.personsOf(d.persons);
  const has = (p) => state.thumbs[r.id]?.[p.id] === v;
  const save = async (w) => {
    const on = $$('#vt .chip.on', w).map((b) => b.dataset.pid);
    for (const p of eaters) { if (on.includes(p.id)) await S.setThumb(r.id, p.id, v); else if (has(p)) await S.setThumb(r.id, p.id, 0); }
    return on.length;
  };
  const back = () => go(`/week?w=${plan.week}&keep=1`, true);
  const canSwap = v < 0 && !d.cooked && d.date >= todayKey();
  modal({
    title: v > 0 ? '👍 Wem gefällt es?' : '👎 Wem gefällt es nicht?',
    body: `<p><b>${esc(r.title)}</b></p>
      <div class="chips" id="vt">${eaters.map((p) => `<button class="chip toggle ${has(p) || eaters.length === 1 ? 'on' : ''}" data-pid="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      <p class="hint">${v > 0 ? 'Kommt öfter, wenn diese Personen mitessen.' : 'Kommt deutlich seltener, wenn diese Personen mitessen. Ganz sperren geht im Rezept mit „🚫 Nie mehr vorschlagen“.'}</p>`,
    actions: [
      { label: canSwap ? 'Nur merken' : 'Speichern', primary: !canSwap, onClick: async (w) => { const n = await save(w); toast(n ? (v > 0 ? '👍 Kommt jetzt öfter' : '👎 Kommt jetzt seltener') : 'Keine Bewertung'); back(); } },
      ...(canSwap ? [{ label: '🔄 Anderes Gericht', primary: true, onClick: async (w) => { await save(w); const c = await otherMeal(plan, i); if (c) toast(`Neu: ${c.r.title}`, 3000); back(); } }] : []),
    ],
    onMount(w) { $$('#vt .chip', w).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on'))); },
  });
}

function addOffers(plan) {
  const have = new Set(plan.offers.map((x) => x.toLowerCase()));
  const st = state.settings.stores.filter((x) => S.weekStores(plan).includes(x.name));
  modal({
    title: 'Was ist im Angebot?',
    body: `
      ${st.length ? `<p class="hint">Prospekte ansehen: ${stores(plan).map(([n, u]) => u ? `<a href="${attr(u)}" target="_blank" rel="noopener">${esc(n)}</a>` : esc(n)).join(' · ')}</p>
      <div class="field"><span>Bei welchem Markt?</span><div class="chips" id="ao-st">${st.map((x, i) => `<button class="chip toggle ${i === 0 ? 'on' : ''}" data-st="${attr(x.name)}">${esc(x.name)}</button>`).join('')}</div></div>` : ''}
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

/** Märkte für diese Woche wählen (mehrere möglich). Gilt auch für die folgenden neuen Wochen. */
function pickWeekStores(plan) {
  const all = state.settings.stores;
  const cur = new Set(S.weekStores(plan));
  modal({
    title: 'Wo kauft ihr diese Woche ein?',
    body: `<p class="hint">Mehrere Märkte antippen. Angebote dieser Märkte fließen in die Vorschläge ein, der Einkaufszettel wird danach sortiert.</p>
      <div class="chips" id="ws">${all.map((x) => `<button class="chip toggle ${cur.has(x.name) ? 'on' : ''}" data-n="${attr(x.name)}">${esc(x.name)}</button>`).join('')}</div>
      <p class="hint">Weitere Märkte (z. B. Hit, Globus, Rewe …) unter <a href="#/settings">⚙️ Mehr → Märkte</a> hinzufügen.</p>`,
    actions: [{ label: 'Abbrechen' }, {
      label: 'Übernehmen', primary: true, onClick: async (w) => {
        const sel = $$('#ws .chip.on', w).map((b) => b.dataset.n);
        if (!sel.length) { toast('Mindestens einen Markt wählen'); return false; }
        plan.stores = sel;
        await S.savePlan(plan.week);
        const off = (plan.offers || []).length - S.activeOffers(plan).length;
        toast(off ? `Gespeichert – ${off} Angebot(e) anderer Märkte werden ignoriert. Tipp: Woche neu vorschlagen` : 'Gespeichert – Tipp: Woche neu vorschlagen', 3000);
        refresh();
      },
    }],
    onMount(w) { $$('#ws .chip', w).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on'))); },
  });
}

/** Richtung für einen Tag dieser Woche vorgeben (wird nicht in die nächste Woche übernommen) */
function pickStyle(plan, i) {
  const d = plan.days[i];
  const custom = state.settings.customStyles || [];
  const base = P.candidates(plan, i, { ignoreTime: true, noStyle: true });
  const count = (key) => key === 'reste' ? base.filter((x) => P.pantryHits(x.r).length).length : base.filter((x) => matchStyle(x.r, key, custom)).length;
  const btn = (key, label, icon) => { const n = count(key); return `<button class="chip ${d.style === key ? 'toggle on' : ''}" data-k="${attr(key)}" ${n ? '' : 'disabled style="opacity:.4"'}>${icon} ${esc(label)} <small>(${n})</small></button>`; };
  const groups = [['Küche', ['italienisch', 'asiatisch', 'deutsch', 'mexikanisch', 'orientalisch']], ['Art', ['suppe', 'salat', 'auflauf', 'pfanne', 'nudeln', 'kartoffeln', 'reis', 'grill']], ['Ernährung', ['lowcarb', 'veggie', 'fleisch', 'fisch', 'leicht']], ['Sonst', ['schnell', 'deftig', 'kinder', 'reste']]];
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
  const { list, fit, n, people, swaps } = P.ingredientsFor(r, personIds);
  const fw = P.fitWhy(r, P.personsOf(personIds));
  const ok = !!fw.fit;
  const fav = state.favs.includes(id), bad = state.dislikes.includes(id);
  const altNames = fit.alt.length ? P.personsOf(fit.alt).map((p) => p.name).join(', ') : '';
  const last = S.lastCooked(id);
  const ingRow = (i) => `<li class="${i.alt ? 'var' : ''}"><span class="amt">${esc(fmtQty(i.qty, i.unit))}</span><span>${esc(i.name)}</span></li>`;
  const back = mon ? `/week?w=${mon}` : '/recipes';
  return {
    title: r.title, back,
    actions: [{ icon: fav ? '❤️' : '🤍', label: 'Favorit', onClick: async () => { toast((await S.toggleFav(id)) ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt'); refresh(); } }],
    menu: [
      { icon: '🚫', label: bad ? 'Doch wieder vorschlagen' : 'Nie mehr vorschlagen', onClick: async () => { toast((await S.toggleDislike(id)) ? 'Wird nicht mehr vorgeschlagen' : 'Wird wieder vorgeschlagen'); refresh(); } },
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
      ${bad ? '<span class="tag w">🚫 wird nicht vorgeschlagen</span>' : ''}${last ? `<span class="tag">zuletzt ${fmtDate(last)}</span>` : ''}
    </div>
    ${photosHtml(r.photos)}
    <section class="card">
      <div class="row between"><h3>Zutaten für ${people} ${people === 1 ? 'Person' : 'Personen'}${n !== people ? ` <small class="hint">(${String(n).replace('.', ',')} Portionen)</small>` : ''}</h3></div>
      <div class="day-people" style="padding:8px 0">${state.persons.map((p) => personChip(p, personIds.includes(p.id))).join('')}</div>
      ${!ok ? `<div class="banner warn">⚠️ Passt so nicht für alle: ${esc(fw.why.join(' · '))}</div>` : ''}
      <ul class="ing">${list.filter((i) => !i.alt).map(ingRow).join('')}</ul>
      ${fit.alt.length && r.variant ? `<h3 style="margin-top:14px">🌱 Ersatz-Portion für ${esc(altNames)}</h3><ul class="ing">${list.filter((i) => i.alt).map(ingRow).join('')}</ul>${r.variant.note ? `<p class="hint">${esc(r.variant.note)}</p>` : ''}` : ''}
      ${swaps.length ? `<p class="hint">🔄 Angepasst an Allergien/Ernährung: ${esc([...new Set(swaps)].join(', '))}</p>` : ''}
    </section>
    <section class="card">
      <h3>Zubereitung</h3>
      <ol class="steps" style="margin-top:10px">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.tips.map((t) => `<p class="hint">💡 ${esc(t)}</p>`).join('')}
      ${I.safeUrl(r.url) ? `<p class="hint">🔗 <a href="${attr(r.url)}" target="_blank" rel="noopener noreferrer">Original bei ${esc(I.hostOf(r.url))} öffnen</a></p>` : ''}
      ${r.variant && !fit.alt.length ? `<p class="hint">🌱 Vegetarische Variante: ${esc(r.variant.ing.map((i) => i.name).join(', '))}${r.variant.note ? ' – ' + esc(r.variant.note) : ''}</p>` : ''}
      <button class="btn block" id="wake">📱 Kochmodus (Bildschirm bleibt an)</button>
    </section>
    <section class="card" id="rate">
      <h3>Wie gefällt es euch?</h3>
      ${state.persons.map((p) => `<div class="rate-row"><span>${esc(p.name)}</span><span class="thumbs" data-pid="${p.id}">${[1, -1].map((v) => `<button class="vote ${v > 0 ? 'up' : 'down'}" data-v="${v}" aria-label="${esc(p.name)}: ${v > 0 ? 'gefällt' : 'gefällt nicht'}">${v > 0 ? '👍' : '👎'}</button>`).join('')}</span></div>`).join('')}
      <p class="hint">👍 kommt öfter, 👎 deutlich seltener, wenn die Person mitisst. Noch mal antippen nimmt den Daumen zurück.</p>
      <div class="grid2" style="margin-top:10px">
        <button class="btn ${fav ? 'primary' : ''}" id="fav">${fav ? '❤️ Favorit' : '🤍 Favorit'}</button>
        <button class="btn ${bad ? 'danger' : ''}" id="bad">${bad ? '🚫 Gesperrt' : '🚫 Nie mehr'}</button>
      </div>
      ${day ? `<button class="btn block" id="cooked" style="margin-top:10px">${day.cooked ? '✅ Gekocht' : '✅ Heute gekocht'}</button>` : ''}
    </section>`,
    mount(root) {
      bindPhotos(root);
      $$('.day-people .pp', root).forEach((b) => b.addEventListener('click', () => {
        const pid = b.dataset.pid;
        const ids = personIds.includes(pid) ? personIds.filter((x) => x !== pid) : [...personIds, pid];
        const qs = new URLSearchParams({ p: ids.join(',') });
        go(`/recipe/${id}?${qs}`, true);
      }));
      $$('.thumbs', root).forEach((el) => {
        const pid = el.dataset.pid, cur = () => state.thumbs[id]?.[pid] || 0;
        const draw = () => $$('button', el).forEach((b) => { const on = +b.dataset.v === cur(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        draw();
        $$('button', el).forEach((b) => b.addEventListener('click', async () => { const v = +b.dataset.v; await S.setThumb(id, pid, cur() === v ? 0 : v); draw(); }));
      });
      $('#fav', root).addEventListener('click', async () => { await S.toggleFav(id); refresh(); });
      $('#bad', root).addEventListener('click', async () => { toast((await S.toggleDislike(id)) ? 'Wird nicht mehr vorgeschlagen' : 'Wird wieder vorgeschlagen'); refresh(); });
      $('#cooked', root)?.addEventListener('click', async () => { await S.markCooked(id, day.date); day.cooked = true; await S.savePlan(mon); await usePantry(id); refresh(); });
      $('#wake', root).addEventListener('click', async (e) => {
        try { if (window._wl) { await window._wl.release(); window._wl = null; e.target.textContent = '📱 Kochmodus (Bildschirm bleibt an)'; return; } window._wl = await navigator.wakeLock.request('screen'); e.target.textContent = '📱 Kochmodus an – tippen zum Beenden'; } catch { toast('Auf diesem Gerät nicht möglich'); }
      });
      if (q.rate) setTimeout(() => $('#rate', root)?.scrollIntoView({ behavior: 'smooth' }), 100);
    },
  };
});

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
  const text = recipeText(r, list, n) + (I.safeUrl(r.url) ? `\n\nOriginal: ${r.url}` : '');
  if (navigator.share) { try { await navigator.share({ title: r.title, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  await navigator.clipboard?.writeText(text); toast('Rezept kopiert');
}

// ---------- Rezepte durchsuchen ----------
let filt = { q: '', protein: '', tag: '', device: '' };
route('/recipes', () => {
  const pros = Object.entries(PROTEINS);
  return {
    title: 'Rezepte', sub: `${state.recipes.length} Rezepte`,
    actions: [{ icon: '＋', label: 'Eigenes Rezept (Link, Foto, Formular)', onClick: () => go('/own/new') }],
    html: `
    <input class="input search" id="q" placeholder="🔍 Rezept oder Zutat suchen …" value="${attr(filt.q)}">
    <div class="chips" id="fp"><button class="chip toggle ${!filt.protein ? 'on' : ''}" data-p="">Alle</button>${pros.map(([k, p]) => `<button class="chip toggle ${filt.protein === k ? 'on' : ''}" data-p="${k}">${p.icon} ${p.label}</button>`).join('')}</div>
    <div class="chips" id="ft">${[['', 'Alle'], ['schnell', '⚡ schnell'], ['grill', '🔥 Grill'], ['leicht', '🥗 leicht'], ['suppe', '🍲 Suppe'], ['lowcarb', '🥑 Low Carb'], ['deftig', '🍖 deftig'], ['wochenende', '⏳ Wochenende'], ['own', '✍️ eigene']].map(([k, l]) => `<button class="chip toggle ${filt.tag === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <select class="input" id="fd" style="margin-bottom:12px"><option value="">Alle Geräte</option>${Object.entries(DEVICES).map(([k, l]) => `<option value="${k}" ${filt.device === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    <div class="card" style="padding:0" id="list"></div>`,
    mount(root) {
      const draw = () => {
        const q = filt.q.toLowerCase();
        const res = state.recipes.filter((r) => (!filt.protein || r.protein === filt.protein)
          && (!filt.tag || (filt.tag === 'own' ? r.source === 'own' : filt.tag === 'lowcarb' ? matchStyle(r, 'lowcarb') : r.tags.includes(filt.tag)))
          && (!filt.device || r.devices.includes(filt.device))
          && (!q || r.title.toLowerCase().includes(q) || r.ing.some((i) => i.name.toLowerCase().includes(q))));
        $('#list', root).innerHTML = res.slice(0, 400).map((r) => `<a class="list-row" href="#/recipe/${r.id}"><span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b><small>⏱ ${r.time} Min · ${COST_LABEL[r.cost]}${r.variant ? ' · 🌱 mit Veggie-Ersatz' : ''}${state.favs.includes(r.id) ? ' · ❤️' : ''}${[[1, '👍'], [-1, '👎']].map(([v, i]) => { const n = S.thumbsBy(r.id, v).length; return n ? ` · ${i}${n > 1 ? n : ''}` : ''; }).join('')}${state.dislikes.includes(r.id) ? ' · 🚫' : ''}</small></span><span class="chev">›</span></a>`).join('') || '<p class="empty">Nichts gefunden.</p>';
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
function storeOf(it, plan) {
  const st = S.weekStores(plan);
  if (!st.length) return '';
  const n = it.name.toLowerCase();
  const ok = (x) => (x && st.includes(x) ? x : null);
  const offer = Object.entries(plan.offerStore || {}).find(([o]) => n.includes(o));
  return ok(plan.itemStore?.[n]) || ok(offer?.[1]) || ok(state.settings.itemStore?.[n]) || ok(state.settings.defaultStore) || st[0];
}
const isOffer = (it, plan) => (plan.offers || []).some((o) => it.name.toLowerCase().includes(o.toLowerCase()));

route('/shop', () => {
  const mon = curWeek();
  const plan = S.getPlan(mon);
  const onlyRest = query().rest !== '0';
  const from = onlyRest && mon === S.mondayOf() ? todayKey() : null;
  const items = P.shoppingList(plan, from);
  const stNames = S.weekStores(plan);
  const byStore = stNames.length > 0 && state.settings.shopBy !== 'cat';
  const covered = items.filter((it) => it.covered && !plan.have?.[it.key]);
  const buy = items.filter((it) => !covered.includes(it));
  const open = buy.filter((i) => !i.pantry && !plan.checked[i.key]).length;
  const row = (it) => {
    const q = it.need ?? it.qty;
    const st = stNames.length && !it.pantry ? storeOf(it, plan) : '';
    return `<div class="shop-item ${plan.checked[it.key] ? 'done' : ''}" data-k="${attr(it.key)}"><span class="box">✓</span><span class="txt">${q ? `<b>${esc(fmtQty(q, it.unit, true))}</b> ` : ''}${esc(it.name)}${isOffer(it, plan) ? ' <span class="tag g">Angebot</span>' : ''}<small>${esc(it.uses.join(', '))}${it.need ? ` · ${esc(fmtQty(it.have.qty, it.have.unit))} im Vorrat` : ''}</small></span>${st ? `<button class="st-btn" data-mv="${attr(it.key)}" aria-label="Markt ändern">${byStore ? '⇄' : esc(st) + ' ▾'}</button>` : ''}</div>`;
  };
  const catBlocks = (list, sub) => CAT_ORDER.filter((c) => list.some((it) => it.cat === c)).map((c) => {
    const g = list.filter((it) => it.cat === c).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return sub ? `<div class="shop-sub">${esc(CAT_NAMES[c])}</div>${g.map(row).join('')}` : `<div class="shop-cat">${esc(CAT_NAMES[c])}</div><div class="card" style="padding:0">${g.map(row).join('')}</div>`;
  }).join('');
  const normal = buy.filter((it) => !it.pantry), spices = buy.filter((it) => it.pantry);
  let main = '';
  if (byStore) {
    main = stNames.map((n) => {
      const g = normal.filter((it) => storeOf(it, plan) === n);
      if (!g.length) return '';
      const url = state.settings.stores.find((x) => x.name === n)?.url;
      const left = g.filter((it) => !plan.checked[it.key]).length;
      return `<div class="shop-cat store">🏪 ${esc(n)} <small>· ${left} offen</small>${url ? ` <a href="${attr(url)}" target="_blank" rel="noopener">Prospekt ↗</a>` : ''}</div><div class="card" style="padding:0">${catBlocks(g, true)}</div>`;
    }).join('');
  } else main = catBlocks(normal, false);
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
    ${stNames.length ? `<div class="seg" id="by"><button data-b="store" class="${byStore ? 'on' : ''}">🏪 Nach Markt</button><button data-b="cat" class="${!byStore ? 'on' : ''}">🗂️ Nach Abteilung</button></div>` : ''}
    <div class="row"><input class="input" id="extra" placeholder="＋ Eigener Eintrag (z. B. Kaffee)"><button class="btn primary" id="add">＋</button></div>
    ${!items.length ? `<p class="empty">Noch nichts geplant. <a href="#/week?w=${mon}">Zum Wochenplan</a></p>` : ''}
    ${main}
    ${spices.length ? `<div class="shop-cat">🧂 Vorrat prüfen (Gewürze, Öl …)</div><div class="card" style="padding:0">${spices.sort((a, b) => a.name.localeCompare(b.name, 'de')).map(row).join('')}</div>` : ''}
    ${covered.length ? `<div class="shop-cat">🧺 Schon im Vorrat</div><div class="card" style="padding:0">${covered.map((it) => `<div class="shop-item done" data-buy="${attr(it.key)}"><span class="box">✓</span><span class="txt">${it.qty ? `<b>${esc(fmtQty(it.qty, it.unit, true))}</b> ` : ''}${esc(it.name)}<small>Vorrat: ${esc(it.have.name)}${it.have.qty != null ? ' ' + esc(fmtQty(it.have.qty, it.have.unit)) : ''} · antippen, um doch zu kaufen</small></span></div>`).join('')}</div>` : ''}
    <p class="hint center">${stNames.length ? 'Mit ⇄ bzw. ▾ eine Zutat einem anderen Markt zuordnen – die App merkt sich das. Angebote landen automatisch beim richtigen Markt. ' : 'Unter Mehr → Märkte eure Läden wählen, dann wird die Liste nach Markt sortiert. '}Was im <a href="#/pantry">Vorrat</a> steht, wird abgezogen.</p>`,
    keepScroll: true,
    mount(root) {
      $$('#rest button', root).forEach((b) => b.addEventListener('click', () => go(`/shop?w=${mon}&rest=${b.dataset.r}`, true)));
      $$('#by button', root).forEach((b) => b.addEventListener('click', async () => { state.settings.shopBy = b.dataset.b; await S.saveSettings(); refresh(); }));
      $$('.shop-item[data-k]', root).forEach((el) => el.addEventListener('click', async (e) => {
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
        openMenu(stNames.map((name) => ({ icon: name === cur ? '✅' : '🏪', label: `${name}${name === cur ? ' (jetzt)' : ''}`, onClick: async () => {
          plan.itemStore = { ...(plan.itemStore || {}), [n]: name };
          state.settings.itemStore = { ...(state.settings.itemStore || {}), [n]: name };
          await S.savePlan(mon); await S.saveSettings(); toast(`${it.name} → ${name} (gemerkt)`); refresh();
        } })));
      }));
      $$('[data-buy]', root).forEach((el) => el.addEventListener('click', async () => { plan.have = plan.have || {}; plan.have[el.dataset.buy] = true; await S.savePlan(mon); refresh(); }));
      const add = async () => { const v = $('#extra', root).value.trim(); if (!v) return; plan.extra.push(v); await S.savePlan(mon); refresh(); };
      $('#add', root).addEventListener('click', add);
      $('#extra', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    },
  };
});

async function shareList(items, plan, byStore) {
  const open = items.filter((i) => !plan.checked[i.key] && !(i.covered && !plan.have?.[i.key]));
  const line = (i) => { const q = i.need ?? i.qty; return `☐ ${q ? fmtQty(q, i.unit, true) + ' ' : ''}${i.name}`; };
  const lines = [];
  const byCat = (list) => { for (const c of CAT_ORDER) { const g = list.filter((i) => i.cat === c); if (g.length) { lines.push(`${CAT_NAMES[c]}:`); g.forEach((i) => lines.push(line(i))); } } };
  const normal = open.filter((i) => !i.pantry), spices = open.filter((i) => i.pantry);
  if (byStore) {
    for (const name of S.weekStores(plan)) {
      const g = normal.filter((i) => storeOf(i, plan) === name);
      if (!g.length) continue;
      lines.push(`\n🏪 ${name.toUpperCase()}`); byCat(g);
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
  const rated = Object.keys(state.thumbs).map((id) => ({ r: state.byId[id], up: S.thumbsBy(id, 1), down: S.thumbsBy(id, -1) })).filter((x) => x.r && x.up.length + x.down.length)
    .sort((a, b) => (b.up.length - b.down.length) - (a.up.length - a.down.length) || a.r.title.localeCompare(b.r.title, 'de'));
  const learned = state.persons.map((p) => {
    const t = [...P.tasteOf(p.id).values()].sort((a, b) => Math.abs(b.lean) - Math.abs(a.lean));
    return { p, like: t.filter((x) => x.lean > 0).slice(0, 5), less: t.filter((x) => x.lean < 0).slice(0, 5) };
  }).filter((x) => x.like.length + x.less.length);
  const hist = [...state.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15).filter((h) => state.byId[h.id]);
  return {
    title: 'Favoriten',
    html: `
    <h2 class="sec">❤️ Favoriten (${favs.length})</h2>
    <div class="card" style="padding:0">${favs.map((r) => rowR(r)).join('') || '<p class="empty">Noch keine Favoriten. Im Rezept auf 🤍 tippen.</p>'}</div>
    <h2 class="sec">👍👎 Bewertet (${rated.length})</h2>
    <div class="card" style="padding:0">${rated.map(({ r, up, down }) => rowR(r, [up.length ? `👍 ${esc(names(up))}` : '', down.length ? `👎 ${esc(names(down))}` : ''].filter(Boolean).join(' · '))).join('') || '<p class="empty">Noch nichts bewertet. Im Wochenplan oder im Rezept auf 👍 oder 👎 tippen.</p>'}</div>
    ${learned.length ? `<h2 class="sec">🧠 Das hat die App gelernt</h2>
    <div class="card">${learned.map(({ p, like, less }) => `<div class="taste"><b>${esc(p.name)}</b>${like.length ? `<small>mag: ${esc(like.map((x) => x.label).join(', '))}</small>` : ''}${less.length ? `<small>mag weniger: ${esc(less.map((x) => x.label).join(', '))}</small>` : ''}</div>`).join('')}<p class="hint">Aus euren Daumen, ab zwei ähnlichen Gerichten. Solche Gerichte kommen etwas öfter oder seltener.</p></div>` : ''}
    <h2 class="sec">🚫 Nie mehr vorschlagen (${bad.length})</h2>
    <div class="card" style="padding:0">${bad.map((r) => rowR(r, 'gesperrt')).join('') || '<p class="empty">Nichts gesperrt 🎉</p>'}</div>
    <h2 class="sec">🕘 Zuletzt gekocht</h2>
    <div class="card" style="padding:0">${hist.map((h) => rowR(state.byId[h.id], `${S.dayName(h.date)}, ${fmtDate(h.date + 'T12:00')}`)).join('') || '<p class="empty">Im Wochenplan über ⋯ → „Als gekocht markieren“.</p>'}</div>`,
  };
});

// ---------- Bausteine für Einstellungen & Einrichtung ----------
const DAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const num = (v, d = 0) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? Math.max(0, n) : d; };

function householdHtml(s) {
  const t = (id, v, opts) => `<select class="input" id="${id}">${opts.map((o) => `<option value="${o}" ${+v === o ? 'selected' : ''}>${o >= 90 ? `${o / 60} Std.` : o >= 60 ? `1 Std.${o > 60 ? ' ' + (o - 60) + ' Min' : ''}` : o + ' Min'}</option>`).join('')}</select>`;
  return `
    <div class="field"><span>Was wird geplant?</span>
      <div class="seg" id="h-meal">${['Mittagessen', 'Abendessen', 'Hauptmahlzeit'].map((m) => `<button data-m="${m}" class="${s.meal === m ? 'on' : ''}">${m}</button>`).join('')}</div></div>
    <div class="field"><span>An welchen Tagen wird gekocht?</span>
      <div class="chips" id="h-days">${DAYS_SHORT.map((d, i) => `<button class="chip toggle ${s.cookDays[i] !== false ? 'on' : ''}" data-d="${i}">${d}</button>`).join('')}</div></div>
    <div class="grid2">
      <label class="field"><span>Kochzeit unter der Woche</span>${t('h-wd', s.maxWeekday, [15, 20, 30, 45, 60])}</label>
      <label class="field"><span>Kochzeit am Wochenende</span>${t('h-we', s.maxWeekend, [30, 45, 60, 90, 120, 180])}</label>
    </div>
    <label class="field"><span>Budget pro Woche in € (0 = ohne)</span><input class="input" id="h-bud" type="number" inputmode="decimal" min="0" step="5" value="${s.budget}"></label>
    <p class="hint">Das Budget kannst du jede Woche im Wochenplan anpassen. Die Kosten sind grobe Schätzungen pro Portion (günstig ≈ 1,80 €, mittel ≈ 3 €, teurer ≈ 4,50 €).</p>`;
}
function bindHousehold(root, s) {
  const save = () => S.saveSettings();
  $$('#h-meal button', root).forEach((b) => b.addEventListener('click', () => { s.meal = b.dataset.m; $$('#h-meal button', root).forEach((x) => x.classList.toggle('on', x === b)); save(); }));
  $$('#h-days .chip', root).forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.d; s.cookDays[i] = s.cookDays[i] === false; b.classList.toggle('on', s.cookDays[i]); save(); }));
  $('#h-wd', root).addEventListener('change', (e) => { s.maxWeekday = +e.target.value; save(); });
  $('#h-we', root).addEventListener('change', (e) => { s.maxWeekend = +e.target.value; save(); });
  $('#h-bud', root).addEventListener('change', (e) => { s.budget = num(e.target.value, s.budget); save(); });
}

function devicesHtml(s) {
  return DEVICE_GROUPS.map(([g, keys]) => `<div class="field"><span>${esc(g)}</span><div class="chips">${keys.map((k) => `<button class="chip toggle ${s.devices[k] === true ? 'on' : ''}" data-dev="${k}">${esc(DEVICES[k])}</button>`).join('')}</div></div>`).join('')
    + '<p class="hint">Rezepte für Geräte, die ihr nicht habt, werden nicht vorgeschlagen. Im Winter eingemotteten Grill einfach ausschalten.</p>';
}
function bindDevices(root, s) {
  $$('[data-dev]', root).forEach((b) => b.addEventListener('click', async () => { const k = b.dataset.dev; s.devices[k] = s.devices[k] !== true; b.classList.toggle('on', s.devices[k]); await S.saveSettings(); }));
}

function storesHtml(s) {
  const has = (n) => s.stores.some((x) => x.name === n);
  const custom = s.stores.filter((x) => !S.STORE_PRESETS.some(([n]) => n === x.name));
  return `<div class="chips" id="st-chips">${S.STORE_PRESETS.map(([n]) => `<button class="chip toggle ${has(n) ? 'on' : ''}" data-st="${attr(n)}">${esc(n)}</button>`).join('')}
    ${custom.map((x) => `<button class="chip toggle on" data-st="${attr(x.name)}">${esc(x.name)}</button>`).join('')}<button class="chip" id="st-add">＋ anderer Markt</button></div>
    <p class="hint">Die Prospekte eurer Märkte sind im Wochenplan unter „＋ Angebot“ verlinkt. Angebote antippen → passende Rezepte werden bevorzugt.</p>`;
}
function bindStores(root, s, redraw) {
  $$('[data-st]', root).forEach((b) => b.addEventListener('click', async () => {
    const n = b.dataset.st;
    if (s.stores.some((x) => x.name === n)) s.stores = s.stores.filter((x) => x.name !== n);
    else { const pr = S.STORE_PRESETS.find(([x]) => x === n); s.stores.push({ name: n, url: pr ? pr[1] : '' }); }
    b.classList.toggle('on'); await S.saveSettings();
  }));
  $('#st-add', root).addEventListener('click', async () => {
    const name = await promptDlg('Name des Marktes', '', 'z. B. Bioladen, Hofladen, Metzgerei'); if (!name) return;
    const url = await promptDlg('Link zu den Angeboten (optional)', 'https://', 'https://…');
    s.stores.push({ name, url: url && url !== 'https://' ? url : '' }); await S.saveSettings(); redraw();
  });
}

function placeHtml(s) {
  return `<div class="row"><input class="input" id="pl-q" placeholder="Postleitzahl oder Ort" inputmode="search"><button class="btn" id="pl-s">Suchen</button></div>
    <div id="pl-r" class="card" style="padding:0;margin:10px 0 0;box-shadow:none" hidden></div>
    <p class="hint" id="pl-cur">${s.place ? `📍 <b>${esc(s.place.name)}</b>` : 'Noch kein Ort gewählt – dann plant die App nur nach Jahreszeit.'}</p>`;
}
function bindPlace(root, s) {
  const search = async () => {
    const q = $('#pl-q', root).value.trim(); if (q.length < 2) return;
    const box = $('#pl-r', root);
    try {
      const res = await geocode(q);
      box.hidden = false;
      box.innerHTML = res.map((r, i) => `<button class="list-row" data-i="${i}">${esc(r.name)}</button>`).join('') || '<p class="empty">Nichts gefunden – mit dem Ortsnamen probieren.</p>';
      $$('[data-i]', box).forEach((b) => b.addEventListener('click', async () => {
        s.place = res[+b.dataset.i]; await S.saveSettings(); box.hidden = true;
        $('#pl-cur', root).innerHTML = `📍 <b>${esc(s.place.name)}</b>`; refreshWeather(true);
      }));
    } catch { toast('Die Suche braucht Internet'); }
  };
  $('#pl-s', root).addEventListener('click', search);
  $('#pl-q', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
}

function personSummary(p) {
  const parts = [dietLabel(p)];
  if (p.diet === 'frei') {
    const missing = Object.keys(PROTEINS).filter((k) => !p.allowed.includes(k));
    parts[0] = !missing.length ? 'isst alles' : p.allowed.length === 1 ? 'vegetarisch' : `ohne ${missing.map((k) => PROTEINS[k].label).join(', ')}`;
  }
  if (p.portion && p.portion !== 1) parts.push(PORTIONS.find(([v]) => v === p.portion)?.[1] || `${p.portion}× Portion`);
  if (p.allergies?.length) parts.push('Allergie: ' + p.allergies.map((k) => ALLERGENS[k]?.label || k).join(', '));
  if (p.avoid?.length) parts.push('mag kein(e) ' + p.avoid.join(', '));
  if (p.rarely?.length) parts.push(`selten ${p.rarely.map((k) => PROTEINS[k].label).join(', ')}`);
  if (p.milk) parts.push(p.milk);
  if (!p.usual) parts.push('meist nicht da');
  return parts.join(' · ');
}
const personRows = (back) => state.persons.map((p) => `<a class="list-row" href="#/person/${p.id}${back ? '?setup=1' : ''}"><span class="ic" style="color:${p.color}">●</span><span class="grow"><b>${esc(p.name)}</b><small>${esc(personSummary(p))}</small></span><span class="chev">›</span></a>`).join('');
async function addPerson(setup) {
  const name = await promptDlg('Name der Person', '', 'z. B. Anna'); if (!name) return;
  const p = S.newPerson(name, state.persons.length);
  state.persons.push(p); await S.savePersons();
  go(`/person/${p.id}${setup ? '?setup=1' : ''}`);
}

// ---------- Einrichtungsassistent ----------
const STEPS = ['Willkommen', 'Wer isst mit?', 'Essen & Zeit', 'Küche', 'Einkauf & Wetter', 'Fertig'];
route('/setup', () => {
  const st = Math.min(STEPS.length - 1, +query().s || 0);
  const s = state.settings;
  const first = !s.setupDone;
  let body = '';
  if (st === 0) body = `
    <div class="card center"><div style="font-size:56px">🍳</div><h2>Jede Woche passende Rezepte</h2>
      <p class="hint">Die App plant euer Essen für die Woche – passend zu allen, die mitessen, zu Allergien, Vorlieben, Wetter, Jahreszeit, Budget und dem, was noch im Kühlschrank ist. Mit Einkaufsliste und Kochanleitung.</p>
      <p class="hint">🔒 Alle Angaben bleiben nur auf diesem Gerät. Kein Konto, keine Anmeldung.</p></div>
    <div class="card form"><label class="field"><span>Wie heißt euer Haushalt? (optional)</span><input class="input" id="hh" value="${attr(s.household)}" placeholder="z. B. Familie Müller"></label></div>
    <button class="btn primary big block" id="next">Los geht's ›</button>
    <button class="btn block" id="imp" style="margin-top:10px">📥 Daten von einem anderen Gerät laden</button>`;
  if (st === 1) body = `
    <p class="hint">Legt alle an, die regelmäßig oder ab und zu mitessen. Pro Person: Ernährungsform, Allergien, was sie nicht mag und wie groß die Portion ist.</p>
    <div class="card" style="padding:0">${personRows(true)}<button class="list-row" id="addp"><span class="ic">＋</span><span class="grow"><b>Person hinzufügen</b></span></button></div>
    <button class="btn primary big block" id="next">Weiter ›</button>`;
  if (st === 2) body = `<div class="card form">${householdHtml(s)}</div><button class="btn primary big block" id="next">Weiter ›</button>`;
  if (st === 3) body = `<p class="hint">Was steht euch zum Kochen zur Verfügung?</p><div class="card">${devicesHtml(s)}</div><button class="btn primary big block" id="next">Weiter ›</button>`;
  if (st === 4) body = `
    <h2 class="sec">🏷️ Wo kauft ihr ein?</h2><div class="card" id="stores">${storesHtml(s)}</div>
    <h2 class="sec">🌤️ Wo wohnt ihr? (fürs Wetter)</h2><div class="card">${placeHtml(s)}<p class="hint">Bei Grillwetter gibt es Gegrilltes, bei Hitze Leichtes, bei Kälte Deftiges.</p></div>
    <button class="btn primary big block" id="next">Weiter ›</button>`;
  if (st === 5) body = `
    <div class="card"><h3>Alles bereit 🎉</h3>
      <ul class="hint" style="padding-left:18px">
        <li>${state.persons.length} ${state.persons.length === 1 ? 'Person' : 'Personen'}: ${esc(state.persons.map((p) => p.name).join(', '))}</li>
        <li>${esc(s.meal)} an ${s.cookDays.filter((x) => x !== false).length} Tagen, unter der Woche bis ${s.maxWeekday} Min</li>
        <li>${Object.values(s.devices).filter((x) => x === true).length} Geräte · ${s.stores.length ? esc(s.stores.map((x) => x.name).join(', ')) : 'keine Märkte gewählt'}</li>
        <li>${s.place ? '📍 ' + esc(s.place.name) : 'ohne Wetter'} · Budget ${s.budget ? euro(s.budget) : 'ohne'}</li>
      </ul>
      <p class="hint">Alles lässt sich jederzeit unter ⚙️ <b>Mehr</b> ändern.</p></div>
    <div class="card"><h3>🧺 Tipp: Was ist noch da?</h3><p class="hint">Tragt im Vorrat ein, was noch im Kühlschrank liegt oder weg muss. Die App schlägt dann bevorzugt Rezepte damit vor und lässt es auf der Einkaufsliste weg.</p></div>
    <button class="btn primary big block" id="done">🎲 Erste Woche planen</button>`;
  return {
    title: first ? 'Einrichtung' : STEPS[st], sub: `Schritt ${st + 1} von ${STEPS.length}${first ? ' · ' + STEPS[st] : ''}`, noTabs: first,
    back: st > 0 ? `/setup?s=${st - 1}` : (first ? null : '/settings'),
    html: `<div class="steps-bar">${STEPS.map((_, i) => `<span class="${i <= st ? 'on' : ''}"></span>`).join('')}</div>${body}`,
    async mount(root) {
      const next = () => go(`/setup?s=${st + 1}`);
      $('#next', root)?.addEventListener('click', async () => {
        if (st === 0) { s.household = $('#hh', root).value.trim(); await S.saveSettings(); }
        if (st === 1 && !state.persons.length) return toast('Bitte mindestens eine Person anlegen');
        if (st === 2 && !s.cookDays.some((x) => x !== false)) return toast('Mindestens ein Kochtag');
        next();
      });
      $('#imp', root)?.addEventListener('click', importBackup);
      $('#addp', root)?.addEventListener('click', () => addPerson(true));
      if (st === 2) bindHousehold(root, s);
      if (st === 3) bindDevices(root, s);
      if (st === 4) { const draw = () => { $('#stores', root).innerHTML = storesHtml(s); bindStores($('#stores', root), s, draw); }; bindStores($('#stores', root), s, draw); bindPlace(root, s); }
      $('#done', root)?.addEventListener('click', async () => {
        s.setupDone = true; await S.saveSettings();
        await refreshWeather();
        // Gegen Ende der Woche gleich die nächste Woche mitplanen
        const mon = S.mondayOf(), late = [5, 6, 0].includes(new Date().getDay());
        for (const w of late ? [mon, addDays(mon, 7)] : [mon]) {
          delete state.plans[w];
          const plan = S.getPlan(w);
          P.suggestWeek(plan, todayKey()); await S.savePlan(w);
        }
        toast('Euer erster Wochenplan ist da'); go(late ? `/week?w=${addDays(mon, 7)}` : '/week');
      });
    },
  };
});

// ---------- Einstellungen ----------
route('/settings', () => {
  const s = state.settings;
  return {
    title: 'Mehr', sub: s.household || '',
    html: `
    <h2 class="sec">👨‍👩‍👧‍👦 Personen</h2>
    <div class="card" style="padding:0">${personRows(false)}
      <button class="list-row" id="addp"><span class="ic">＋</span><span class="grow">Person hinzufügen</span></button></div>
    <h2 class="sec">⏱ Essen, Zeit & Budget</h2>
    <div class="card form">${householdHtml(s)}<p class="hint">Neue Kochtage gelten ab der nächsten neuen Woche. Einzelne Tage kannst du im Wochenplan über ⋯ ausfallen lassen.</p></div>
    <h2 class="sec">🍳 Küche & Geräte</h2>
    <div class="card">${devicesHtml(s)}</div>
    <h2 class="sec">🏷️ Märkte & Prospekte</h2>
    <div class="card" id="stores">${storesHtml(s)}</div>
    ${s.stores.length ? `<div class="card" style="padding:0">${s.stores.map((x, i) => `<div class="list-row"><span class="grow"><b>${esc(x.name)}</b><small>${esc(x.url || 'kein Link')}</small></span>${x.url ? `<a class="icon-btn" href="${attr(x.url)}" target="_blank" rel="noopener" aria-label="Öffnen">↗</a>` : ''}<button class="icon-btn" data-edit-st="${i}" aria-label="Link ändern">✏️</button></div>`).join('')}</div>` : ''}
    ${s.stores.length > 1 ? `<div class="card form"><label class="field"><span>Standardmarkt für den Einkaufszettel</span><select class="input" id="defst">${s.stores.map((x) => `<option ${x.name === (s.defaultStore || s.stores[0].name) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <p class="hint">Zutaten landen hier, außer sie sind bei einem anderen Markt im Angebot oder du hast sie umsortiert (${Object.keys(s.itemStore || {}).length} gemerkt).</p></div>` : ''}
    <h2 class="sec">🧭 Eigene Richtungen</h2>
    <div class="card" style="padding:0">${(s.customStyles || []).map((c) => `<div class="list-row"><span class="ic">⭐</span><span class="grow"><b>${esc(c.name)}</b><small>${esc(c.words.join(', '))}</small></span><button class="icon-btn" data-del-style="${c.id}" aria-label="Löschen">✕</button></div>`).join('')}
      <button class="list-row" id="addstyle"><span class="ic">＋</span><span class="grow"><b>Neue Richtung</b><small>z. B. „Kartoffeltag“ mit Kartoffel, Knödel. Im Wochenplan pro Tag wählbar.</small></span></button></div>
    <h2 class="sec">🌤️ Ort & Wetter</h2>
    <div class="card form">${placeHtml(s)}
      <div class="grid2" style="margin-top:10px">
        <label class="field"><span>Grillwetter ab (°C)</span><input class="input" type="number" id="gf" value="${s.grillFrom}"></label>
        <label class="field"><span>Leichte Küche ab (°C)</span><input class="input" type="number" id="hf" value="${s.hotFrom}"></label>
      </div>
      <label class="field"><span>Deftiges unter (°C)</span><input class="input" type="number" id="cb" value="${s.coldBelow}"></label>
      <p class="hint">Vorhersage von Open-Meteo (bis 16 Tage). Ohne Internet plant die App nach Jahreszeit.</p>
    </div>
    <h2 class="sec">✍️ Eigene Rezepte</h2>
    <div class="card" style="padding:0">${state.own.map((o) => { const r = state.byId[o.id]; return r ? `<a class="list-row" href="#/recipe/${r.id}"><span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b></span><span class="chev">›</span></a>` : ''; }).join('')}
      <a class="list-row" href="#/own/new"><span class="ic">＋</span><span class="grow"><b>Eigenes Rezept hinzufügen</b><small>per 🔗 Link, 📷 Foto, Text oder Formular</small></span><span class="chev">›</span></a></div>
    <h2 class="sec">💾 Daten</h2>
    <div class="card" style="padding:0">
      <button class="list-row" id="exp"><span class="ic">📤</span><span class="grow"><b>Backup exportieren</b><small>Einstellungen, Personen, Vorrat, Favoriten, Bewertungen, Pläne, eigene Rezepte</small></span></button>
      <button class="list-row" id="imp"><span class="ic">📥</span><span class="grow"><b>Backup laden</b><small>z. B. auf einem zweiten Gerät</small></span></button>
      <a class="list-row" href="#/setup"><span class="ic">🧭</span><span class="grow"><b>Einrichtung noch mal durchgehen</b></span><span class="chev">›</span></a>
      <button class="list-row danger" id="reset"><span class="ic">🗑️</span><span class="grow">Alles zurücksetzen</span></button>
    </div>
    <p class="hint center">${esc(CONFIG.name)} ${VERSION} · ${state.recipes.length} Rezepte · Alle Daten bleiben auf diesem Gerät.</p>`,
    keepScroll: true,
    mount(root) {
      bindHousehold(root, s); bindDevices(root, s); bindPlace(root, s);
      bindStores($('#stores', root), s, refresh);
      const numIn = (id, key) => $(id, root).addEventListener('change', async (e) => { s[key] = +e.target.value || 0; await S.saveSettings(); toast('Gespeichert'); });
      numIn('#gf', 'grillFrom'); numIn('#hf', 'hotFrom'); numIn('#cb', 'coldBelow');
      $$('[data-edit-st]', root).forEach((b) => b.addEventListener('click', async () => {
        const x = s.stores[+b.dataset.editSt];
        const url = await promptDlg(`Link zu den Angeboten von ${x.name}`, x.url || 'https://');
        if (url === null) return; x.url = url === 'https://' ? '' : url; await S.saveSettings(); refresh();
      }));
      $('#addp', root).addEventListener('click', () => addPerson(false));
      $('#defst', root)?.addEventListener('change', async (e) => { s.defaultStore = e.target.value; await S.saveSettings(); toast('Gespeichert'); });
      $('#addstyle', root).addEventListener('click', async () => { if (await newCustomStyle()) refresh(); });
      $$('[data-del-style]', root).forEach((b) => b.addEventListener('click', async () => { s.customStyles = s.customStyles.filter((c) => c.id !== b.dataset.delStyle); await S.saveSettings(); refresh(); }));
      $('#exp', root).addEventListener('click', exportBackup);
      $('#imp', root).addEventListener('click', importBackup);
      $('#reset', root).addEventListener('click', async () => {
        if (!(await confirmDlg('Wirklich alles löschen – Personen, Einstellungen, Vorrat, Favoriten, Pläne und eigene Rezepte?', 'Löschen', true))) return;
        const db = await import('./db.js'); await db.clear(); await S.load(); toast('Zurückgesetzt'); go('/setup');
      });
    },
  };
});

// ---------- Person bearbeiten ----------
route('/person/:id', ({ id }) => {
  const p = state.persons.find((x) => x.id === id);
  const setup = !!query().setup;
  const back = setup || !state.settings.setupDone ? '/setup?s=1' : '/settings';
  if (!p) return go(back, true);
  const extraAvoid = (p.avoid || []).filter((a) => !DISLIKE_PICKS.some((d) => d.toLowerCase() === a.toLowerCase()));
  return {
    title: p.name, back, noTabs: !state.settings.setupDone,
    html: `
    <div class="card form">
      <label class="field"><span>Name</span><input class="input" id="pn" value="${attr(p.name)}"></label>
      <div class="field"><span>Portionsgröße</span><div class="seg" id="ppo">${PORTIONS.map(([v, l]) => `<button data-v="${v}" class="${(p.portion || 1) === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <label class="switch"><input type="checkbox" id="pu" ${p.usual ? 'checked' : ''}><span>Isst normalerweise mit</span></label>
      <p class="hint">Wer nicht „normalerweise“ mitisst, kann im Wochenplan pro Tag angetippt werden.</p>
    </div>
    <h2 class="sec">Ernährung</h2>
    <div class="card">
      <div class="chips" id="pd">${Object.entries(DIETS).map(([k, d]) => `<button class="chip toggle ${p.diet === k ? 'on' : ''}" data-k="${k}">${d.icon} ${esc(d.label)}</button>`).join('')}</div>
      <details id="pdet" ${p.diet === 'frei' ? 'open' : ''} style="margin-top:10px"><summary class="hint">Genauer einstellen</summary>
        <div class="field" style="margin-top:8px"><span>Isst …</span><div class="chips" id="pa">${Object.entries(PROTEINS).map(([k, x]) => `<button class="chip toggle ${p.allowed.includes(k) ? 'on' : ''}" data-k="${k}">${x.icon} ${x.label}</button>`).join('')}</div></div>
        <label class="switch"><input type="checkbox" id="pf" ${p.noFat ? 'checked' : ''}><span>Nur mageres Fleisch (nichts Fettes/Durchwachsenes)</span></label>
        <label class="switch"><input type="checkbox" id="ps" ${p.noPork ? 'checked' : ''}><span>Auch kein Schwein in Speck, Schinken, Wurst, Gelatine</span></label>
        <div class="field" style="margin-top:10px"><span>Nur selten</span><div class="chips" id="pr">${Object.entries(PROTEINS).filter(([k]) => k !== 'veg').map(([k, x]) => `<button class="chip toggle ${p.rarely?.includes(k) ? 'on' : ''}" data-k="${k}">${x.label}</button>`).join('')}</div></div>
      </details>
      <p class="hint">Wer das Fleisch eines Gerichts nicht isst, bekommt automatisch eine vegetarische Ersatz-Portion, wenn das Rezept eine hat – kein zweites Gericht nötig.</p>
    </div>
    <h2 class="sec">Allergien & Unverträglichkeiten</h2>
    <div class="card">
      <div class="chips" id="pal">${Object.entries(ALLERGENS).map(([k, a]) => `<button class="chip toggle ${p.allergies?.includes(k) ? 'on' : ''}" data-k="${k}">${esc(a.label)}</button>`).join('')}</div>
      <p class="hint">Bei Gluten und Laktose werden glutenfreie bzw. laktosefreie Produkte auf die Einkaufsliste gesetzt, bei Milcheiweiß und vegan pflanzliche Alternativen. Alles andere wird nicht vorgeschlagen. Bitte Zutatenlisten trotzdem selbst prüfen.</p>
    </div>
    <h2 class="sec">Mag nicht</h2>
    <div class="card">
      <div class="chips" id="pv">${DISLIKE_PICKS.map((d) => `<button class="chip toggle ${p.avoid?.some((a) => a.toLowerCase() === d.toLowerCase()) ? 'on' : ''}" data-k="${attr(d)}">${esc(d)}</button>`).join('')}</div>
      <label class="field" style="margin-top:10px"><span>Weitere Zutaten (mit Komma)</span><input class="input" id="pvx" value="${attr(extraAvoid.join(', '))}" placeholder="z. B. Rosinen, Blauschimmelkäse"></label>
      <label class="field"><span>Statt Kuhmilch</span><input class="input" id="pm" value="${attr(p.milk || '')}" placeholder="leer = normale Milch, z. B. Haferdrink"></label>
    </div>
    <button class="btn primary big block" id="save">Speichern</button>
    <button class="btn block danger" id="del" style="margin-top:10px">Person entfernen</button>`,
    mount(root) {
      let diet = p.diet;
      const setChips = (sel, list) => $$(sel + ' .chip', root).forEach((b) => b.classList.toggle('on', list.includes(b.dataset.k)));
      $$('#pd .chip', root).forEach((b) => b.addEventListener('click', () => {
        diet = b.dataset.k;
        $$('#pd .chip', root).forEach((x) => x.classList.toggle('on', x === b));
        const d = DIETS[diet];
        if (diet === 'frei') { $('#pdet', root).open = true; return; }
        setChips('#pa', d.allowed); $('#pf', root).checked = !!d.noFat; $('#ps', root).checked = !!d.noPork;
      }));
      $$('#pa .chip, #pr .chip, #pal .chip, #pv .chip', root).forEach((b) => b.addEventListener('click', () => {
        b.classList.toggle('on');
        if (b.closest('#pa')) { diet = 'frei'; $$('#pd .chip', root).forEach((x) => x.classList.toggle('on', x.dataset.k === 'frei')); }
      }));
      $$('#ppo button', root).forEach((b) => b.addEventListener('click', () => $$('#ppo button', root).forEach((x) => x.classList.toggle('on', x === b))));
      $('#save', root).addEventListener('click', async () => {
        p.name = $('#pn', root).value.trim() || p.name;
        p.usual = $('#pu', root).checked;
        p.portion = +($('#ppo button.on', root)?.dataset.v || 1);
        if (diet !== 'frei') applyDiet(p, diet);
        else p.diet = 'frei';
        p.allowed = $$('#pa .chip.on', root).map((b) => b.dataset.k);
        if (!p.allowed.length) p.allowed = ['veg'];
        p.noFat = $('#pf', root).checked;
        p.noPork = $('#ps', root).checked;
        p.rarely = $$('#pr .chip.on', root).map((b) => b.dataset.k);
        p.allergies = $$('#pal .chip.on', root).map((b) => b.dataset.k);
        p.avoid = [...$$('#pv .chip.on', root).map((b) => b.dataset.k), ...$('#pvx', root).value.split(',').map((x) => x.trim()).filter(Boolean)];
        p.milk = $('#pm', root).value.trim();
        await S.savePersons(); toast('Gespeichert'); go(back);
      });
      $('#del', root).addEventListener('click', async () => {
        if (!(await confirmDlg(`${p.name} entfernen?`, 'Entfernen', true))) return;
        state.persons = state.persons.filter((x) => x.id !== id);
        for (const plan of Object.values(state.plans)) plan.days.forEach((d) => { d.persons = d.persons.filter((x) => x !== id); });
        await S.savePersons(); go(back);
      });
    },
  };
});

// ---------- Vorrat: Was ist noch da? ----------
const PANTRY_PICKS = ['Kartoffeln', 'Reis', 'Nudeln', 'Zwiebeln', 'Eier', 'Sahne', 'Käse', 'Paprika', 'Zucchini', 'Tomaten', 'Möhren', 'Brokkoli', 'Champignons', 'Feta', 'Joghurt', 'Hähnchen', 'Hackfleisch', 'Brot', 'Kokosmilch', 'Kichererbsen', 'Linsen', 'Spinat', 'Mozzarella', 'Schmand'];
function pantrySummary() {
  const n = state.pantry.length, soon = state.pantry.filter((x) => x.soon).length;
  return n ? `${n} ${n === 1 ? 'Sache' : 'Sachen'} im Vorrat${soon ? ` · ${soon} muss bald weg` : ''}` : 'Eintragen, was noch da ist oder weg muss';
}
route('/pantry', () => {
  const groups = {};
  for (const x of state.pantry) (groups[x.soon ? 'soon' : category(x.name)] ||= []).push(x);
  const order = ['soon', ...CAT_ORDER];
  const have = new Set(state.pantry.map((x) => x.name.toLowerCase()));
  const usual = state.persons.filter((p) => p.usual);
  const ideas = state.pantry.length ? state.recipes.filter((r) => !state.dislikes.includes(r.id) && P.devicesOk(r) && P.fit(r, usual))
    .map((r) => { const hits = P.pantryHits(r); const soon = hits.filter((x) => x.soon).length; const missing = r.ing.filter((i) => !isPantry(i.name) && !P.pantryItemFor(i.name)).length; return { r, hits, sc: soon * 3 + hits.length * 1.5 - missing * 0.4 + (state.favs.includes(r.id) ? 1 : 0) + P.likePoints(r, usual) * 0.25, missing }; })
    .filter((x) => x.hits.length).sort((a, b) => b.sc - a.sc).slice(0, 12) : [];
  const row = (x) => `<div class="list-row" data-id="${x.id}"><span class="grow"><b>${esc(x.name)}</b>${x.qty != null ? `<small>${esc(fmtQty(x.qty, x.unit))}</small>` : ''}</span>
    <button class="icon-btn ${x.soon ? '' : 'dim'}" data-soon aria-label="Muss bald weg" title="Muss bald weg">⏰</button><button class="icon-btn" data-del aria-label="Entfernen">✕</button></div>`;
  return {
    title: 'Was ist noch da?', sub: pantrySummary(),
    menu: state.pantry.length ? [{ icon: '🗑️', label: 'Vorrat leeren', danger: true, onClick: async () => { if (await confirmDlg('Alle Einträge aus dem Vorrat löschen?', 'Leeren', true)) { state.pantry = []; await S.savePantry(); refresh(); } } }] : null,
    keepScroll: true,
    html: `
    <div class="card">
      <div class="row"><input class="input" id="pin" placeholder="z. B. 500 g Reis, halbe Zucchini …"><button class="btn primary" id="padd">＋</button></div>
      <label class="switch"><input type="checkbox" id="psoon"><span>⏰ Muss bald weg (Resteverwertung)</span></label>
      <div class="chips" style="margin-top:6px">${PANTRY_PICKS.filter((x) => !have.has(x.toLowerCase())).map((x) => `<button class="chip" data-pick="${attr(x)}">＋ ${esc(x)}</button>`).join('')}</div>
    </div>
    ${state.pantry.length ? order.filter((c) => groups[c]).map((c) => `<div class="shop-cat">${c === 'soon' ? '⏰ Muss bald weg' : esc(CAT_NAMES[c])}</div><div class="card" style="padding:0">${groups[c].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(row).join('')}</div>`).join('')
      : '<p class="empty">Noch nichts eingetragen. Was im Vorrat steht, wird bei den Vorschlägen bevorzugt und von der Einkaufsliste abgezogen.</p>'}
    ${ideas.length ? `<h2 class="sec">🍳 Daraus kochen</h2><div class="card" style="padding:0">${ideas.map(({ r, hits, missing }) => `<a class="list-row" href="#/recipe/${r.id}"><span class="ic">${emoji(r)}</span><span class="grow"><b>${esc(r.title)}</b><small>nutzt ${esc(hits.map((x) => x.name).join(', '))} · ${missing ? `${missing} Zutat${missing === 1 ? '' : 'en'} fehlen` : 'alles da'} · ⏱ ${r.time} Min</small></span><span class="chev">›</span></a>`).join('')}</div>
      <p class="hint center">Im Rezept über ⋯ → „In Wochenplan übernehmen“ einplanen. Beim nächsten „Woche neu vorschlagen“ werden diese Rezepte ohnehin bevorzugt.</p>` : ''}`,
    mount(root) {
      const add = async () => {
        const v = $('#pin', root).value.trim(); if (!v) return;
        for (const part of v.split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean)) {
          const i = parseIng(part.replace(/^halbe?s?\s+/i, '½ '));
          await S.addPantry(i.name || part, { qty: i.qty, unit: i.unit, soon: $('#psoon', root).checked });
        }
        refresh();
      };
      $('#padd', root).addEventListener('click', add);
      $('#pin', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
      $$('[data-pick]', root).forEach((b) => b.addEventListener('click', async () => { await S.addPantry(b.dataset.pick, { soon: $('#psoon', root).checked }); refresh(); }));
      $$('[data-id]', root).forEach((el) => {
        const x = state.pantry.find((y) => y.id === el.dataset.id);
        $('[data-soon]', el).addEventListener('click', async () => { x.soon = !x.soon; await S.savePantry(); refresh(); });
        $('[data-del]', el).addEventListener('click', async () => { await S.removePantry(x.id); refresh(); });
      });
    },
  };
});

/** Nach dem Kochen: Verbrauchtes aus dem Vorrat nehmen */
async function usePantry(recipeId) {
  const r = state.byId[recipeId];
  const hits = r ? P.pantryHits(r) : [];
  if (!hits.length) { toast('Als gekocht gespeichert'); return; }
  await new Promise((resolve) => modal({
    title: 'Aus dem Vorrat verbraucht?',
    body: `<p class="hint">Antippen, was jetzt aufgebraucht ist:</p><div class="chips">${hits.map((x) => `<button class="chip toggle on" data-id="${x.id}">${esc(x.name)}</button>`).join('')}</div>`,
    actions: [{ label: 'Nichts', onClick: () => resolve() }, {
      label: 'Entfernen', primary: true, onClick: async (w) => {
        const ids = $$('.chip.on', w).map((b) => b.dataset.id);
        state.pantry = state.pantry.filter((x) => !ids.includes(x.id)); await S.savePantry(); resolve();
      },
    }],
    onMount(w) { $$('.chip', w).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on'))); },
  }));
  toast('Gespeichert');
}

// ---------- Eigene Rezepte ----------
const fmtNum = (q) => String(Math.round(q * 100) / 100).replace('.', ',');
const ingLine = (i) => `${i.main ? '*' : ''}${i.qty != null ? fmtNum(i.qty) + ' ' : ''}${i.unit ? i.unit + ' ' : ''}${i.name}`;
function ownFormHtml(r, serv = 4) {
  const sel = (id, v, opts) => `<select class="input" id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `
  <div class="card form">
    <label class="field"><span>Name des Rezepts</span><input class="input" id="o-title" value="${attr(r?.title || '')}" placeholder="z. B. Omas Gulasch"></label>
    <div class="grid2">
      <label class="field"><span>Zeit (Minuten)</span><input class="input" id="o-time" type="number" min="5" step="5" value="${r?.time || 30}"></label>
      <label class="field"><span>Kosten</span>${sel('o-cost', r?.cost || 'm', Object.entries(COST_LABEL))}</label>
    </div>
    <div class="grid2">
      <label class="field"><span>Hauptzutat</span>${sel('o-prot', r?.protein || 'veg', Object.entries(PROTEINS).map(([k, x]) => [k, x.label]))}</label>
      <label class="field"><span>Rezept ist für … Personen</span><input class="input" id="o-serv" type="number" min="1" value="${serv}"></label>
    </div>
    <div class="field"><span>Geräte</span><div class="chips" id="o-dev">${Object.entries(DEVICES).map(([k, l]) => `<button class="chip toggle ${(r?.devices || ['herd']).includes(k) ? 'on' : ''}" data-k="${k}">${esc(l.replace(/ \(.*\)/, ''))}</button>`).join('')}</div></div>
    <div class="field"><span>Saison (nichts gewählt = ganzjährig)</span><div class="chips" id="o-sea">${Object.entries(SEASONS).map(([k, l]) => `<button class="chip toggle ${r?.seasons?.includes(k) ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div></div>
    <div class="field"><span>Passt zu …</span><div class="chips" id="o-tag">${['leicht', 'deftig', 'suppe', 'salat', 'nudeln', 'lowcarb', 'kinder', 'grill', 'fett'].map((k) => `<button class="chip toggle ${r?.tags?.includes(k) ? 'on' : ''}" data-k="${k}">${esc(TAGS[k])}</button>`).join('')}</div></div>
  </div>
  <div class="card form">
    <label class="field"><span>Zutaten – eine pro Zeile, z. B. „500 g Hähnchenbrust“. Fleisch/Fisch mit * davor.</span><textarea class="input" id="o-ing" rows="8">${esc((r?.ingLines || r?.ing?.map(ingLine) || []).join('\n'))}</textarea></label>
    <label class="field"><span>Zubereitung – ein Schritt pro Zeile</span><textarea class="input" id="o-steps" rows="7">${esc((r?.steps || []).join('\n'))}</textarea></label>
    <label class="field"><span>Vegetarische Ersatz-Portion für 1 Person (optional, Zutaten mit Komma)</span><input class="input" id="o-var" value="${attr(r?.variant ? r.variant.ing.map(ingLine).join(', ') : '')}" placeholder="z. B. 150 g Halloumi"></label>
    <label class="field"><span>Hinweis zur Ersatz-Portion</span><input class="input" id="o-varn" value="${attr(r?.variant?.note || '')}" placeholder="z. B. Statt Hähnchen Halloumi braten."></label>
    <label class="field"><span>Tipps (optional, einer pro Zeile)</span><textarea class="input" id="o-tips" rows="2">${esc((r?.tips || []).join('\n'))}</textarea></label>
  </div>`;
}
function ownFormText(root) {
  const v = (id) => $(id, root).value.trim();
  const title = v('#o-title'); if (!title) throw new Error('Bitte einen Namen eingeben');
  const f = 4 / Math.max(1, num(v('#o-serv'), 4));
  const lines = (t) => t.split('\n').map((x) => x.replace(/^[-•+]\s*/, '').trim()).filter(Boolean);
  const ing = lines(v('#o-ing')).map((l) => { const i = parseIng(l); return { ...i, qty: i.qty == null ? null : i.qty * f }; });
  if (!ing.length) throw new Error('Bitte Zutaten eintragen');
  const on = (id) => $$(id + ' .chip.on', root).map((b) => b.dataset.k);
  const devs = on('#o-dev'), sea = on('#o-sea');
  let t = `# ${title}\n@ ${Math.max(5, num(v('#o-time'), 30))} | ${v('#o-cost')} | ${v('#o-prot')} | ${devs.length ? devs.join(',') : '-'} | ${sea.length ? sea.join(',') : 'ganz'} | ${on('#o-tag').join(',')}\n`;
  t += ing.map((i) => '+ ' + ingLine(i)).join('\n') + '\n';
  t += lines(v('#o-steps')).map((x) => '- ' + x).join('\n') + '\n';
  if (v('#o-var')) t += `v ${v('#o-var').split(',').map((x) => x.trim()).filter(Boolean).join('; ')}${v('#o-varn') ? ' | ' + v('#o-varn') : ''}\n`;
  t += lines(v('#o-tips')).map((x) => '! ' + x).join('\n');
  return t.trim();
}
// Bilder eines Rezepts: klein anzeigen, antippen = groß
const photosHtml = (list, edit = false) => {
  const ok = (list || []).map((p, i) => [I.safePhoto(p), i]).filter(([p]) => p);
  return ok.length ? `<div class="photos">${ok.map(([p, i]) => `<div class="ph"><img src="${p}" alt="Bild zum Rezept" data-ph="${i}">${edit ? `<button data-ph-x="${i}" aria-label="Bild entfernen">✕</button>` : ''}</div>`).join('')}</div>` : '';
};
function bindPhotos(root) {
  $$('[data-ph]', root).forEach((i) => i.addEventListener('click', () => modal({ title: 'Bild', wide: true, body: `<img src="${i.src}" alt="Bild zum Rezept" style="width:100%;border-radius:12px">` })));
}
const MAX_PHOTOS = 4;

route('/own/:id', ({ id }) => {
  const own = id === 'new' ? null : state.own.find((o) => o.id === id);
  const r = own ? state.byId[own.id] : null;
  const textMode = query().text === '1';
  let photos = [...(own?.photos || [])];
  return {
    title: own ? 'Rezept bearbeiten' : 'Eigenes Rezept', back: own ? `/recipe/${id}` : '/recipes',
    menu: [{ icon: '📝', label: textMode ? 'Formular verwenden' : 'Im Textformat der App bearbeiten', onClick: () => go(`/own/${id}${textMode ? '' : '?text=1'}`, true) }],
    html: `
    ${textMode ? `<div class="card"><textarea class="input" id="txt" rows="16" style="font-family:ui-monospace,monospace;font-size:14px" placeholder="# Titel …">${esc(own ? own.text : '')}</textarea></div>
    <div class="card hint"><b>Textformat:</b> <code>#</code> Titel · <code>@</code> Minuten | Kosten g/m/t | Hauptzutat | Geräte | Saison | Tags · <code>+</code> Zutat für 4 Personen (<code>*</code> = Fleisch/Fisch) · <code>-</code> Schritt · <code>v</code> Ersatz für 1 Person · <code>!</code> Tipp. Mehrere Rezepte hintereinander gehen auch.</div>`
    : `${own ? '' : `<div class="card form">
      <h3>Rezept übernehmen</h3>
      <p class="hint" style="margin:4px 0 12px">Die App füllt das Formular aus, du prüfst und speicherst.</p>
      <label class="field"><span>🔗 Link zu einem Rezept</span><input class="input" id="im-url" type="text" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="https://www.chefkoch.de/rezepte/…"></label>
      <button class="btn primary block" id="im-go">🔗 Rezept vom Link holen</button>
      <div class="grid2"><button class="btn" id="im-photo">📷 Foto</button><button class="btn" id="im-text">📋 Text</button></div>
      <p class="hint" id="im-msg" role="status" style="margin:12px 0 0">Foto: Rezept aus Kochbuch oder Zeitschrift abfotografieren, der Text wird auf deinem Gerät ausgelesen. Oder einfach ein Bild vom Essen.<br>Link: Die Adresse geht zum Auslesen an den Dienst Jina Reader.</p>
    </div>`}
    <div id="own-form">${ownFormHtml(r)}</div>
    <div class="card form">
      <div class="field"><span>Bilder (bleiben auf deinem Gerät)</span><div id="o-photos"></div><button class="btn small" id="o-addph">📷 Bild hinzufügen</button></div>
      <label class="field"><span>Link zum Original (optional)</span><input class="input" id="o-url" type="text" inputmode="url" autocapitalize="off" autocorrect="off" value="${attr(own?.url || '')}" placeholder="https://…"></label>
    </div>`}
    <button class="btn primary big block" id="save">Speichern</button>
    ${own ? '<button class="btn block danger" id="del" style="margin-top:10px">Löschen</button>' : ''}`,
    mount(root) {
      const bindChips = () => $$('#o-dev .chip, #o-sea .chip, #o-tag .chip', root).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
      const drawPhotos = () => {
        const box = $('#o-photos', root); if (!box) return;
        box.innerHTML = photosHtml(photos, true); bindPhotos(box);
        $$('[data-ph-x]', box).forEach((b) => b.addEventListener('click', () => { photos.splice(+b.dataset.phX, 1); drawPhotos(); }));
        $('#o-addph', root).hidden = photos.length >= MAX_PHOTOS;
      };
      const addPhotos = async (files) => { for (const f of files.slice(0, MAX_PHOTOS - photos.length)) photos.push(await I.photoData(f)); drawPhotos(); };
      bindChips(); drawPhotos();

      // ----- Übernehmen aus Link, Foto oder Text -----
      const msg = (t, warn = false) => { const m = $('#im-msg', root); if (m) { m.className = warn ? 'banner warn' : 'hint'; m.textContent = t; } };
      const imBtns = ['#im-go', '#im-photo', '#im-text', '#save'].map((s) => $(s, root)).filter(Boolean);
      const busy = (on) => imBtns.forEach((b) => { b.disabled = on; });
      const touched = () => ['#o-title', '#o-ing', '#o-steps'].some((s) => $(s, root).value.trim());
      const mayReplace = async () => !touched() || confirmDlg('Die Eingaben im Formular werden ersetzt.', 'Ersetzen');
      const fill = (d) => {
        $('#own-form', root).innerHTML = ownFormHtml(d, d.serv); bindChips();
        const check = [!d.title && 'Name', !d.ingLines.length && 'Zutaten', !d.steps.length && 'Zubereitung', !d.timeKnown && 'Zeit', !d.servKnown && 'Personenzahl'].filter(Boolean);
        msg(`✅ Übernommen. Bitte kurz prüfen, vor allem die Hauptzutat${check.length ? `. Nicht gefunden: ${check.join(', ')}` : ''}.`, check.length > 0);
        $('#own-form', root).scrollIntoView({ behavior: 'smooth' });
      };
      $('#im-go', root)?.addEventListener('click', async () => {
        const url = I.findUrl($('#im-url', root).value);
        if (!url) return msg('Bitte einen Link einfügen, z. B. https://www.chefkoch.de/rezepte/…', true);
        if (!(await mayReplace())) return;
        $('#o-url', root).value = url;
        busy(true); msg('⏳ Rezept wird geholt … das kann bis zu einer halben Minute dauern.');
        try { const d = await I.fromUrl(url); if (root.isConnected) fill(d); }
        catch (e) { msg(`${e.message}. Der Link ist unten eingetragen. Tipp: Rezepttext auf der Seite kopieren und über „📋 Text“ einfügen.`, true); }
        busy(false);
      });
      $('#im-url', root)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#im-go', root).click(); } });
      $('#im-photo', root)?.addEventListener('click', async () => {
        const files = (await pickFiles('image/*')).slice(0, MAX_PHOTOS);
        if (!files.length) return;
        busy(true); msg('⏳ Bild wird vorbereitet …');
        try {
          await addPhotos(files);
          msg('⏳ Text wird gelesen … (beim ersten Mal werden ca. 5 MB geladen)');
          const text = await I.readPhotos(files, (p) => msg(`⏳ Text wird gelesen … ${Math.round(p * 100)} %`));
          const d = I.parsePlain(text);
          if (!root.isConnected) return;
          if (!d || (d.ingLines.length < 2 && !d.steps.length)) msg('Kein Rezepttext erkannt. Das Bild ist unten beim Rezept gespeichert, den Rest kannst du eintragen.', true);
          else if (await mayReplace()) fill(d);
          else msg('Bild hinzugefügt, Eingaben unverändert.');
        } catch (e) { msg(`${e.message}.${photos.length ? ' Das Bild ist unten beim Rezept.' : ''}`, true); }
        busy(false);
      });
      $('#im-text', root)?.addEventListener('click', () => modal({
        title: 'Rezepttext einfügen', body: '<textarea class="input" id="im-ta" rows="12" placeholder="Name, Zutaten und Zubereitung hier einfügen …"></textarea>',
        actions: [{ label: 'Abbrechen' }, { label: 'Übernehmen', primary: true, onClick: async (w) => {
          const d = I.parsePlain($('#im-ta', w).value);
          if (!d) { toast('Kein Rezept erkannt'); return false; }
          if (!(await mayReplace())) return false;
          fill(d);
        } }],
      }));
      $('#o-addph', root)?.addEventListener('click', async () => {
        const files = await pickFiles('image/*');
        try { await addPhotos(files); } catch (e) { toast(e.message); }
      });

      $('#save', root).addEventListener('click', async () => {
        try {
          if (textMode && !own) {
            const blocks = $('#txt', root).value.split(/\n(?=#\s)/).filter((b) => b.trim().startsWith('#'));
            if (!blocks.length) throw new Error('Kein Rezept gefunden (erste Zeile mit # beginnen)');
            let nid; for (const b of blocks) nid = await S.saveOwn(b.trim());
            toast(blocks.length > 1 ? `${blocks.length} Rezepte gespeichert` : 'Gespeichert'); go(`/recipe/${nid}`); return;
          }
          if (textMode) { await S.saveOwn($('#txt', root).value, own.id); toast('Gespeichert'); go(`/recipe/${own.id}`); return; }
          const link = $('#o-url', root).value.trim(), url = link ? I.findUrl(link) : '';
          if (url === null) throw new Error('Der Link zum Original stimmt nicht');
          const nid = await S.saveOwn(ownFormText(root), own?.id, { url, photos }); toast('Gespeichert'); go(`/recipe/${nid}`);
        } catch (e) { toast(e.message); }
      });
      $('#del', root)?.addEventListener('click', async () => { if (await confirmDlg('Rezept löschen?', 'Löschen', true)) { await S.deleteOwn(id); go('/recipes'); } });
    },
  };
});

// ---------- Backup ----------
async function exportBackup() {
  await S.setBackupDone();
  await shareFile(`${CONFIG.backupFile}_${todayKey()}.json`, JSON.stringify(S.backupData()), 'application/json', 'Backup der Rezept-App');
  toast('Backup erstellt'); refresh();
}
async function importBackup() {
  const f = await pickFile('.json,application/json');
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!(await confirmDlg('Backup einspielen? Die Daten auf diesem Gerät werden ersetzt.', 'Einspielen', true))) return;
    await S.restore(data); toast('Backup wiederhergestellt'); go(state.settings.setupDone ? '/week' : '/setup');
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
  navigator.serviceWorker.register('sw.js?c=' + encodeURIComponent(CONFIG.cache), { updateViaCache: 'none' }).then((reg) => {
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
