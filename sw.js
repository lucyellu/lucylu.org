// Service worker: makes repeat visits to the homepage fast, even on a slow connection.
// It only handles the homepage and the files it needs; every other page and file goes straight to the network.
//   /vendor/*, /fonts/*  cache first (vendor names carry a content hash; fonts never change)
//   /audio/*, images     cached, refreshed in the background (stale-while-revalidate)
//   the homepage, ink.js, dither.js  network first, falling back to the cached copy when offline or after 4 s,
//                        so a new deploy shows up on the next visit
// To retire it: replace this file with one that calls self.registration.unregister().
const CACHE = 'lucylu-v2';

const isHome = (url) => url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/3d.html';
const route = (req, url) => {
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return null;
  if (req.mode === 'navigate') return isHome(url) ? 'network' : null;
  if (url.pathname.startsWith('/vendor/') || url.pathname.startsWith('/fonts/')) return 'cache';
  if (url.pathname.startsWith('/audio/') || url.pathname.startsWith('/assets/images/')
      || /^\/(favicon\.(svg|ico)|apple-touch-icon\.png)$/.test(url.pathname)) return 'swr';
  if (url.pathname === '/ink.js' || url.pathname === '/dither.js') return 'network';
  return null;
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function put(req, res) {
  if (!res || !res.ok || res.type !== 'basic') return;
  const c = await caches.open(CACHE), url = new URL(req.url);
  if (url.pathname.startsWith('/vendor/')) {   // a rebuilt bundle has a new name: drop the old ones
    for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith('/vendor/') && k.url !== req.url) await c.delete(k);
  }
  await c.put(req, res);
}

// Each strategy returns [response promise, background-work promise]; the fetch handler hands both to the
// event right away, so cache writes are never cut off when the page has its answer.
function cacheFirst(req) {
  const net = caches.match(req).then((hit) => hit ? [hit, null] : fetch(req).then((res) => [res, res.clone()]));
  return [net.then(([res]) => res), net.then(([, copy]) => copy && put(req, copy)).catch(() => {})];
}

function staleWhileRevalidate(req) {
  const fresh = fetch(req);
  const saved = fresh.then((res) => put(req, res.clone())).catch(() => {});
  const res = caches.match(req).then((hit) => hit || fresh);
  return [res, saved];
}

function networkFirst(req) {
  const fresh = fetch(req);
  const saved = fresh.then((res) => put(req, res.clone())).catch(() => {});
  const res = caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => {
    if (!hit) return fresh;
    return Promise.race([fresh.catch(() => hit), new Promise((ok) => setTimeout(() => ok(hit), 4000))]);
  });
  return [res, saved];
}

// The worker starts after the first visit has already downloaded everything, so the page sends the list of
// what it loaded and the worker copies it in (normally straight out of the browser's HTTP cache).
self.addEventListener('message', (e) => {
  const urls = (e.data && e.data.warm) || [];
  e.waitUntil(Promise.all(urls.map(async (u) => {
    const req = new Request(u), url = new URL(req.url);
    if (!route(req, url) && !isHome(url)) return;
    if (await caches.match(req)) return;
    try { await put(req, await fetch(req)); } catch {}
  })));
});

const STRATEGY = { cache: cacheFirst, swr: staleWhileRevalidate, network: networkFirst };
self.addEventListener('fetch', (e) => {
  const how = route(e.request, new URL(e.request.url));
  if (!how) return;
  const [res, later] = STRATEGY[how](e.request);
  e.respondWith(res);
  e.waitUntil(later);
});
