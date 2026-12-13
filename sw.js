// Service Worker: App offline verfügbar machen. Bei jeder Änderung VERSION erhöhen.
const VERSION = 'rezeptapp-v1.1.1';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/styles.js', 'js/nav.js', 'js/ui.js', 'js/db.js', 'js/store.js', 'js/recipes.js', 'js/planner.js', 'js/weather.js',
  'js/data/r1.js', 'js/data/r2.js', 'js/data/r3.js', 'js/data/r4.js', 'js/data/r5.js', 'js/data/r6.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' umgeht den Browser-Cache, sonst landen evtl. alte Dateien im neuen Cache
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Wetter immer live
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
