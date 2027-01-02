const PREFIX = "find-my-hub-phone-";
const CACHE = PREFIX + "v14";
const ASSETS = [
  "./",
  "./index.html",
  "./config.js?v=14",
  "./manifest.webmanifest",
  "./static/app.css?v=14",
  "./static/places.js",
  "./static/views.js",
  "./static/app.js?v=14",
  "./static/hub.js",
  "./static/sync.js",
  "./static/icons.js",
  "./static/map.js",
  "./static/styles.js",
  "./static/vendor/geist.css",
  "./static/vendor/maplibre-gl.css",
  "./static/vendor/maplibre-gl.js",
  "./static/icons/icon-192.png",
  "./static/icons/icon-512.png",
  "./apple-touch-icon.png",
];
// Install one complete, matching set of scripts and markup. Leave the previous
// shell working until the entire new version is on disk.
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((path) => new Request(path, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then(async (cache) => (await cache.match(req.mode === "navigate" ? "./" : req)) || fetch(req)),
  );
});
