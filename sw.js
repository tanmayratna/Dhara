// Dhara needs the internet. This only avoids downloading the same thing twice, and lets phones install the site.
// Bump CACHE when files change, and the ?v= numbers in index.html, js/app.js and js/db.js.
const CACHE = "dhara-v12", DATA = "dhara-data";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const kept = (name, req) => caches.open(name).then(c => c.match(req).then(r => r || fetch(req).then(res => { if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; })));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (!font && u.origin !== self.location.origin) return;
  // data parts carry a hash of their content in the name, so a stored one is never out of date
  if (font) e.respondWith(kept(CACHE, e.request));
  else if (u.pathname.includes("/data/")) e.respondWith(kept(DATA, e.request));
  // our own pages, styles and scripts: ask the server each time, so a new page never runs with last visit's files
  else e.respondWith(fetch(e.request.url, { cache: "no-cache" }).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return res; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
