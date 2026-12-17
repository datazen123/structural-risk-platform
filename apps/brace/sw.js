// Offline-first (C2). Cache the shell on install, serve cache-first, refresh
// in the background. Versioned cache: scripts/build-pages-brace.sh stamps the
// git commit into V, and activate deletes this app's older caches only.
const PREFIX = 'brace-';
const V = PREFIX + 'dev';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './src/main.js', './src/game.js', './src/district.js', './src/risk.js', './src/evac.js',
  './src/triage.js', './src/cam.js', './src/view.js', './src/skins.js', './src/tele.js', './src/config.js', './src/adapt.js',
  './src/reveal.js', './src/deck.js', './src/debrief.js',
  '../game/src/rng.js'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(req, { ignoreSearch: true }).then(hit => {
    const net = fetch(req).then(res => {
      if (res && res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    }).catch(() => hit || Response.error());
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  })));
});
