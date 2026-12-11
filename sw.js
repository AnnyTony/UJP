// Tăng phiên bản khi đổi tài nguyên thuộc phần lõi.
const VERSION = "3.9.13";
const SCOPE = self.registration.scope;
const PREFIX = "ujp-usj:" + new URL(SCOPE).pathname + ":";
const SHELL = PREFIX + "shell-" + VERSION;
const CDN = PREFIX + "leaflet-" + VERSION;
const LEAFLET = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
const CDN_URLS = new Set([LEAFLET + "leaflet.js", LEAFLET + "leaflet.css"]);
const SHELL_URLS = new Set([
  "index.html", "styles.css", "stats.css", "app.js", "stops.js", "walkways.js", "live.js", "schedule.js", "stats.js", "weather.js", "manifest.json",
  "icons/usj-192.png", "icons/usj-512.png", "map/usj.webp", "assets/usj-noel-globe.webp", "assets/usj-mario-luigi.webp",
  "vendor/leaflet.js", "vendor/leaflet.css", "vendor/images/layers.png",
  "vendor/images/layers-2x.png", "vendor/images/marker-icon.png",
  "vendor/images/marker-icon-2x.png", "vendor/images/marker-shadow.png"
].map(path => new URL(path, SCOPE).href));
const INDEX = new URL("index.html", SCOPE).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL).then(cache => {
    return cache.addAll([...SHELL_URLS].map(url => new Request(url, { cache: "reload" })));
  }).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== SHELL && key !== CDN)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function fromShell(request, key) {
  const cache = await caches.open(SHELL);
  return (await cache.match(key)) || fetch(request);
}

function staleWhileRevalidate(event) {
  const request = event.request;
  const cache = caches.open(CDN);
  const stored = cache.then(opened => opened.match(request.url));
  const refreshed = fetch(request).then(async response => {
    if (response.ok && response.type !== "opaque") {
      await (await cache).put(request.url, response.clone()).catch(() => {});
    }
    return response;
  });
  event.waitUntil(refreshed.then(() => {}, () => {}));
  return stored.then(response => response || refreshed);
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && (url.origin + url.pathname === SCOPE || url.origin + url.pathname === INDEX)) {
    event.respondWith(fromShell(request, INDEX));
  } else if (SHELL_URLS.has(url.href)) {
    event.respondWith(fromShell(request, url.href));
  } else if (CDN_URLS.has(url.href)) {
    event.respondWith(staleWhileRevalidate(event));
  }
  // Tile OSM dùng HTTP cache của trình duyệt, theo chính sách của tile.openstreetmap.org.
});
