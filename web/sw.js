// Cache only named public shell files. Never cache records, unknown paths, or other origins.
const PREFIX = "school-app-shell-";
const CACHE = PREFIX + "school-modern-registrar-v7";
const PATHS = ["./", "index.html", "privacy.html", "terms.html", "legal.css", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "install.js", "styles.css", "app.mjs", "model.mjs"];
const URLS = PATHS.map(path => new URL(path, self.registration.scope).href);
const ALLOWED = new Set(URLS);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(URLS.map(url => new Request(url, {cache:'reload', credentials:'same-origin'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  // Fragment-only routes (#students, #library, #overview) share the same
  // public shell; retain strict matching for the path, query and origin.
  const url = new URL(request.url);
  url.hash = '';
  const key = url.href;
  if (request.method !== 'GET' || !ALLOWED.has(key)) return;
  event.respondWith((async () => {
    // Prefer the current deployment when online. Existing installed apps
    // receive normal web updates even if the worker itself has not changed.
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected && response.type === 'basic') {
        // Quota or storage denial must not prevent using the live version.
        try { await (await caches.open(CACHE)).put(key, response.clone()); } catch {}
      }
      return response;
    } catch (error) {
      const saved = await (await caches.open(CACHE)).match(key);
      if (saved) return saved;
      throw error;
    }
  })());
});
