/* Travaux Riviera Secrets : fichiers de l'appli gardés sur le téléphone pour qu'elle s'ouvre sans réseau.
   Les données (serveur Google) ne passent jamais par ce cache. */
const V = 'rs-travaux-1.1.1';
const FILES = ['./', 'index.html', 'app.css?v=1.1.1', 'config.js?v=1.1.1', 'app.js?v=1.1.1', 'manifest.webmanifest',
  'logo-rs.png', 'villa-bg.jpg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon-32.png',
  'jost-latin-400-normal.woff2', 'jost-latin-500-normal.woff2', 'jost-latin-600-normal.woff2', 'jost-latin-700-normal.woff2',
  'cormorant-garamond-latin-500-normal.woff2', 'cormorant-garamond-latin-500-italic.woff2', 'cormorant-garamond-latin-600-normal.woff2', 'cormorant-garamond-latin-600-italic.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rs-travaux-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(V).then(c => c.put('index.html', cp)); return res; }).catch(() => caches.match('index.html', {ignoreSearch: true})));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; })));
});
