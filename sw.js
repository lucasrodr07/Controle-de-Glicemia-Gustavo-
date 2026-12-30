/* Glicemia Gustavo — CALIBRE II offline-first.
   Cache do app shell e fontes; Firebase/Firestore sempre pela rede (tempo real). */
const CACHE = "glicemia-v4";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./js/app.js",
  "./js/ui.js",
  "./js/store.js",
  "./js/firebase.js",
  "./js/metrics.js",
  "./js/charts.js",
  "./js/utils.js",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const CACHEABLE_EXTERNAL = ["gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;

  /* SDK do Firebase e Google Fonts: cache com atualização em segundo plano */
  if (CACHEABLE_EXTERNAL.some(host => url.hostname.endsWith(host))) {
    event.respondWith(
      caches.open(CACHE).then(async cache => {
        const cached = await cache.match(event.request);
        const network = fetch(event.request).then(res => {
          if (res.ok || res.type === "opaque") cache.put(event.request, res.clone());
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  /* Firestore / APIs externas: sempre direto na rede */
  if (url.origin !== self.location.origin) return;

  /* App shell: cache primeiro, atualiza em segundo plano */
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cached => {
      const network = fetch(event.request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => cached || caches.match("./index.html"));
      return cached || network;
    })
  );
});
