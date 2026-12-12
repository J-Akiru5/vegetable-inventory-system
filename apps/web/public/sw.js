// Vegetable Inventory service worker.
// Shell precache + offline fallback, network-first API reads, cache-first static assets.
// Mutations are never cached: they go through the Dexie outbox in the app.
// API responses are never written to CacheStorage either; tenant data lives in
// the org-scoped Dexie cache, not in the service worker page cache.

const VERSION = "vis-v5";
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;

const SHELL_ASSETS = [
  "/offline",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        SHELL_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: "reload" })).catch(() => undefined),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

async function networkFirstApi(request) {
  try {
    return await fetch(request);
  } catch {
    // The app owns offline data in Dexie; the worker must not present a
    // cached stock number as a fresh server answer.
    return new Response(
      JSON.stringify({
        error: {
          code: "offline",
          message: "No network. Use the data cached on this device.",
        },
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }
}

async function networkFirstPage(request) {
  const pageCache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response?.ok && response.type === "basic" && !response.redirected) {
      // A server-side redirect to /login (for example after the Supabase
      // session expires) must not be cached under the protected page URL.
      pageCache.put(request, response.clone()).catch(() => undefined);
    }
    if (response && response.status >= 500) {
      // The local server is down: prefer the last page or the offline shell
      // over a gateway error page.
      const cachedPage = await pageCache.match(request, { ignoreSearch: true });
      if (cachedPage) return cachedPage;
      const shell = await caches.open(SHELL_CACHE);
      const offline = await shell.match("/offline");
      if (offline) return offline;
    }
    return response;
  } catch {
    const cached = await pageCache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const shell = await caches.open(SHELL_CACHE);
    const offline = await shell.match("/offline");
    if (offline) return offline;
    return new Response("Offline", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response?.ok) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/_next/image") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/favicon.ico" ||
    url.pathname.startsWith("/icon") ||
    /\.(?:css|js|mjs|woff2?|ttf|otf|png|svg|ico|webp|avif)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirstApi(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
  }
});
