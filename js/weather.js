// Wetter von Open-Meteo (kostenlos, ohne Anmeldung). Wird 3 Stunden zwischengespeichert.
import { state, setWeather } from './store.js';

const ICONS = [[0, '☀️', 'sonnig'], [2, '🌤️', 'heiter'], [3, '☁️', 'bewölkt'], [48, '🌫️', 'Nebel'], [57, '🌦️', 'Niesel'], [67, '🌧️', 'Regen'], [77, '🌨️', 'Schnee'], [82, '🌧️', 'Schauer'], [86, '🌨️', 'Schneeschauer'], [99, '⛈️', 'Gewitter']];
export function wxIcon(code) { const f = ICONS.find(([max]) => code <= max); return f ? f[1] : '🌡️'; }
export function wxText(code) { const f = ICONS.find(([max]) => code <= max); return f ? f[2] : ''; }

export async function refreshWeather(force = false) {
  const w = state.weather, p = state.settings.place;
  if (!p) return null;
  const fresh = w && w.lat === p.lat && w.lon === p.lon && Date.now() - w.fetched < 3 * 3600e3;
  if (fresh && !force) return w;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const j = await res.json();
    const d = j.daily;
    const days = d.time.map((date, i) => ({ date, code: d.weather_code[i], tmax: Math.round(d.temperature_2m_max[i]), tmin: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i] ?? 0 }));
    await setWeather({ fetched: Date.now(), lat: p.lat, lon: p.lon, days });
    return state.weather;
  } catch (e) {
    console.warn('Wetter nicht verfügbar', e);
    return w;
  }
}

export async function geocode(name) {
  const plz = /^\d{4,5}$/.test(name);
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=de&format=json${plz ? '' : '&countryCode=DE'}`);
  const j = await res.json();
  let list = j.results || [];
  if (plz) list = list.filter((r) => ['DE', 'AT', 'CH'].includes(r.country_code)).sort((a, b) => (b.country_code === 'DE') - (a.country_code === 'DE'));
  return list.map((r) => ({ name: `${plz ? name + ' ' : ''}${r.name}${r.admin3 && r.admin3 !== r.name ? ' (' + r.admin3 + ')' : r.admin2 && r.admin2 !== r.name ? ' (' + r.admin2 + ')' : ''}`, lat: +r.latitude.toFixed(3), lon: +r.longitude.toFixed(3) }));
}
