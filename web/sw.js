// Cache only named public shell files. Never cache records, unknown paths, or other origins.
const PREFIX = "school-app-shell-";
const CACHE = PREFIX + "e10183e84bc1";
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
  if (request.method !== 'GET' || !ALLOWED.has(request.url)) return;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).then(saved => saved || fetch(request)));
});
