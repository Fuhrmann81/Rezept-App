// Service Worker: App offline verfügbar machen. Bei jeder Änderung VERSION erhöhen.
// Präfix kommt aus js/config.js (sw.js?c=…), damit sw.js in beiden Apps identisch bleibt.
// Ohne Parameter (ältere Registrierung) wird er aus dem Pfad der App abgeleitet.
const PREFIX = new URL(self.location).searchParams.get('c') || (/familie/i.test(self.registration.scope) ? 'rezeptapp-familie-' : 'rezeptapp-v');
const VERSION = PREFIX + '2.3.0';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/config.js', 'js/diet.js', 'js/styles.js', 'js/nav.js', 'js/ui.js', 'js/db.js', 'js/store.js', 'js/recipes.js', 'js/import.js', 'js/planner.js', 'js/weather.js',
  'js/data/r1.js', 'js/data/r2.js', 'js/data/r3.js', 'js/data/r4.js', 'js/data/r5.js', 'js/data/r6.js', 'js/data/r7.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' umgeht den Browser-Cache, sonst landen evtl. alte Dateien im neuen Cache
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Wetter immer live
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
