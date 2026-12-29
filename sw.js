/* KARBAL AI — service worker (app shell hors ligne, réseau d'abord pour les pages) */
const VERSION = "karbal-pwa-v1";
const CACHE = VERSION;

const PAGES = [
  "/",
  "/index.html",
  "/boutique.html",
  "/produit.html",
  "/paiement.html",
  "/mon-ebook.html",
  "/fondateur.html",
  "/comment-ca-marche.html",
  "/confiance.html",
  "/offline.html"
];

const ASSETS = [
  "/assets/styles.css",
  "/assets/pwa.css",
  "/assets/chat.css",
  "/assets/catalog.js",
  "/assets/chat.js",
  "/assets/app.js",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/manifest.webmanifest",
  "/og-karbal.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        PAGES.concat(ASSETS).map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isAsset(url) {
  return (
    url.pathname.indexOf("/assets/") === 0 ||
    url.pathname.indexOf("/icons/") === 0 ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/og-karbal.jpg"
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // même origine uniquement ; jamais /api/, ni /media/ (vidéos), ni /img/
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/api/") === 0) return;
  if (url.pathname.indexOf("/media/") === 0) return;
  if (url.pathname.indexOf("/img/") === 0) return;

  const isPage =
    req.mode === "navigate" ||
    url.pathname === "/" ||
    url.pathname === "" ||
    /^\/(boutique|produit|paiement|mon-ebook|fondateur|comment-ca-marche|confiance|configurer|admin)?$/.test(url.pathname) ||
    /\.html$/.test(url.pathname);

  if (isPage) {
    // réseau d'abord, puis cache de la page, puis page hors ligne
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: false })
            .then((hit) => hit || caches.match(url.pathname) || caches.match("/offline.html"))
        )
    );
    return;
  }

  if (isAsset(url)) {
    // cache d'abord, puis réseau (et on met en cache)
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }
});
