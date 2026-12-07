const CACHE = "rafeek-v6";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./app.js", "./corpus.js",
  "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png", "./favicon-32.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isDoc = req.mode === "navigate";
  e.respondWith(
    fetch(isDoc ? new Request(req.url, { cache: "no-store", credentials: "same-origin" }) : req)
      .then((r) => { if (r && r.ok) caches.open(CACHE).then((c) => c.put(req, r.clone())).catch(() => {}); return r; })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
  );
});
