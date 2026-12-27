// Network first, so readers always get the newest edition; the cache is for offline.
const CACHE = 'halftone-5';
const SHELL = ['./', 'style.css', 'app.js', 'art.js', 'map.js', 'tags.js', 'geo.js', 'player.js', 'tools.js', 'facts.js', 'threads.js', 'tools.css', 'theme.js', 'fonts/inter.woff2', 'icons/icon.svg'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('halftone-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.url.endsWith('.woff2')) { const hit = await cache.match(request); if (hit) return hit; }
    try {
      const r = await fetch(request);
      if (r.ok) e.waitUntil(cache.put(request, r.clone()));
      return r;
    } catch (err) {
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
