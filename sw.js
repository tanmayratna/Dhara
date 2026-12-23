// Offline support when the site is on its own hosting (GitHub Pages, Cloudflare Pages, Netlify).
// Caches the app shell and fonts; data/laws.bin is also kept in IndexedDB by js/db.js.
// Bump CACHE when files change, and the ?v= numbers here, in index.html and at the top of js/app.js.
const CACHE = "dhara-v11";
const SHELL = ["./", "index.html", "style.css?v=11", "icon.svg", "icons/icon-192.png", "icons/icon-512.png", "manifest.webmanifest", "js/app.js?v=11", "js/db.js?v=11", "js/reader.js?v=11", "js/hindi.js?v=11", "js/k.js",
  "vendor/sql-wasm.js", "vendor/sql-wasm.wasm", "data/laws.bin"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "no-cache" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (!e.request.url.startsWith(self.location.origin) && !/fonts\.(googleapis|gstatic)\.com/.test(e.request.url)) return;
  // network first for our own files so updates arrive; cache when offline. Fonts: cache first.
  const font = /fonts\.(googleapis|gstatic)\.com/.test(e.request.url);
  e.respondWith(font
    ? caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return res; }))
    // no-cache: ask the server each time, so a new page never runs with last visit's styles or scripts
    : fetch(e.request.url, { cache: "no-cache" }).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
