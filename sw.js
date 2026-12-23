// Offline support when the site is on its own hosting (GitHub Pages, Cloudflare Pages, Netlify).
// Caches the app shell and fonts; data/laws.bin is also kept in IndexedDB by js/db.js.
// Bump CACHE when files change.
const CACHE = "dhara-v3";
const SHELL = ["./", "index.html", "style.css", "icon.svg", "icons/icon-192.png", "icons/icon-512.png", "manifest.webmanifest", "js/app.js", "js/db.js", "js/reader.js", "js/k.js",
  "vendor/sql-wasm.js", "vendor/sql-wasm.wasm", "data/laws.bin"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  // network first for our own files so updates arrive; cache when offline. Fonts: cache first.
  const font = /fonts\.(googleapis|gstatic)\.com/.test(e.request.url);
  e.respondWith(font
    ? caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return res; }))
    : fetch(e.request).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
