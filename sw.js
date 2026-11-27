// 14Salud37 — funciona sin conexión (la app; los datos se guardan en el aparato y se sincronizan con Google)
const CACHE = 's37-v1.0.1';
const FILES = ['./', 'index.html', 'css/styles.css', 'js/config.js', 'js/core.js', 'js/google.js', 'js/app.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('s37-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Primero la red (siempre la última versión); si no hay conexión, lo guardado.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
