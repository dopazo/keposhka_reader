// Service worker template. `scripts/precache-plugin.ts` fills in the version and the file list below at build time and
// writes the result to dist/sw.js. Plain JS on purpose: it is not part of the app bundle.
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__; // paths relative to the SW scope (the folder the site is served from)
const CACHE = `keposhka-${VERSION}`;

// Large files are cached the first time they are requested (cache-first afterwards).
const RUNTIME_CACHED = /\/(wasm|models)\//;

self.addEventListener('install', (event) => {
  // addAll fails as a whole if any file fails, so a half-cached version is never activated.
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(PRECACHE.map((p) => new URL(p, self.registration.scope).href));
      await carryOver(cache);
    })(),
  );
});

/**
 * An update must not take offline reading away: the large files an older version had already downloaded are brought
 * into the new cache. `no-cache` revalidates with the server, so an unchanged file is not downloaded again.
 */
async function carryOver(cache) {
  const urls = new Set();
  for (const key of await caches.keys()) {
    if (!key.startsWith('keposhka-') || key === CACHE) continue;
    for (const req of await (await caches.open(key)).keys()) {
      if (RUNTIME_CACHED.test(new URL(req.url).pathname)) urls.add(req.url);
    }
  }
  await Promise.all([...urls].map((url) => cache.add(new Request(url, { cache: 'no-cache' }))));
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('keposhka-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

// The page asks to take over once the user agrees to reload into the new version.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // only our own files; nothing else is fetched anyway
  event.respondWith(
    (async () => {
      const cached = await caches.match(req, { ignoreVary: true });
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok && RUNTIME_CACHED.test(url.pathname)) (await caches.open(CACHE)).put(req, res.clone());
        return res;
      } catch (e) {
        // Offline navigation to an address we do not have (e.g. `index.html` vs `/`): serve the app shell.
        if (req.mode === 'navigate') {
          const shell = await caches.match(new URL('./', self.registration.scope).href);
          if (shell) return shell;
        }
        throw e;
      }
    })(),
  );
});
