// Retired service worker. The old 3D homepage installed one that kept a copy of the homepage on the device and
// showed that copy whenever the network took more than 4 seconds, so returning visitors (on phone data especially)
// could keep seeing an old version of the site. This replacement deletes those copies, removes itself, and reloads
// any open lucylu.org tab once so it shows the live site. Browsers check this file on every visit, so each device
// that has the old worker picks this up the next time it opens the site.
// Keep this file in place for a few months, then it can be deleted.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) await caches.delete(key);
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: 'window' })) {
    try { client.navigate(client.url); } catch (e) {}
  }
})()));
