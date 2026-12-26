// Offline support for the web build. `scripts/build.ts` fills in the three constants.
const VERSION = "dev";
const PRECACHE = [];
// The app shell is inlined, so that it does not depend on how the host serves HTML files.
const SHELL = "";
// Deployment settings, served at run time: fresh when online, the last copy when offline.
const CONFIG = "/app-config.js";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll([...PRECACHE, CONFIG])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Never cache API calls or other origins: that would store private data.
  if (request.method !== "GET" || url.origin !== location.origin) return;

  if (request.mode === "navigate") {
    // Fresh server rendering when online, the app shell when offline.
    event.respondWith(
      fetch(request).catch(
        () => new Response(SHELL, { headers: { "content-type": "text/html; charset=utf-8" } }),
      ),
    );
  } else if (url.pathname === CONFIG) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          if (copy.ok) caches.open(VERSION).then((cache) => cache.put(CONFIG, copy));
          return response;
        })
        .catch(() => caches.match(CONFIG)),
    );
  } else if (PRECACHE.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
  }
});
