// A ogni modifica di un file dell'app cambia VERSION: l'iPhone scarica la nuova
// versione e la propone. I dati stanno in IndexedDB e qui non vengono mai toccati.
const VERSION = '5.0.0';
const PREFIX = 'allenamenti-app-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', './index.html', './style.css', './app.js', './logic.js', './plan.js', './catalog.js', './db.js', './chart.js', './level.js', './food.js', './foods.js', './scan.js',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' evita di salvare copie vecchie rimaste nel browser
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'attiva') self.skipWaiting();
  if (e.data === 'stato') {
    e.waitUntil((async () => {
      const c = await caches.open(CACHE);
      const found = await Promise.all(FILES.map((f) => c.match(f)));
      e.ports[0].postMessage({ version: VERSION, ready: found.every(Boolean) });
    })());
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request.mode === 'navigate' ? './index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
