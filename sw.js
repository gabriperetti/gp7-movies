// App files: network first, so updates show up; the saved copy is used offline.
// Posters: saved copy first. TMDB data calls (which carry the token) are never stored.
const SHELL = 'gp7-shell-1', IMAGES = 'gp7-images-1', MAX_IMAGES = 700;
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'core.js', 'header.jpg', 'icon-180.png', 'icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gp7-') && k !== SHELL && k !== IMAGES) await caches.delete(k);
  await self.clients.claim();
})()));
async function shell(req) {
  const cache = await caches.open(SHELL);
  const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(req, r.clone()); return r; });
  const saved = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('./') : undefined);
  if (!saved) return net;
  net.catch(() => {});
  return Promise.race([net.catch(() => saved), new Promise(r => setTimeout(() => r(saved), 3000))]);
}
async function image(req) {
  const cache = await caches.open(IMAGES), hit = await cache.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) {
    await cache.put(req, r.clone()).catch(() => {});
    if (Math.random() < 0.05) {
      const keys = await cache.keys();
      for (const k of keys.slice(0, Math.max(0, keys.length - MAX_IMAGES))) await cache.delete(k);
    }
  }
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(shell(e.request));
  else if (u.hostname === 'image.tmdb.org') e.respondWith(image(e.request));
});
