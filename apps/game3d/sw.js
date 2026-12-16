// Offline-first (C2) for the 3D client. Cache the shell on install, serve
// cache-first, refresh in the background. After one visit the game runs with
// no network at all.
//
// The 3D client imports the shared sim from ../game/src/, so those modules are
// part of its shell. The cache name is versioned: scripts/build-pages.sh stamps
// the git commit into it, so each deploy gets a fresh cache and old ones are
// deleted on activate. Only this client's own caches are touched.
const PREFIX = 'rubble-run-3d-';
const V = PREFIX + 'dev';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './src/main3d.js', './src/render3d.js', './src/cloud.js',
  '../game/src/level.js', '../game/src/sim.js', '../game/src/input.js',
  '../game/src/tele.js', '../game/src/rng.js'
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
