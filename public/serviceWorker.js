const CACHE_NAME = "bible-study-v152";
const CACHE_PREFIX = "bible-study-";
// Filled by the production build; an empty list deliberately skips dev modules.
const SHELL_ASSETS = [];

// The first page loaded before this worker existed. Save its shell and compiled
// dependencies explicitly; no reload is needed to make that first visit offline-ready.
self.addEventListener("install", (event) => {
  console.log("[SW] Installing:", CACHE_NAME);
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

async function precacheShell() {
  if (!SHELL_ASSETS.length) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const shell = await fetch("/index.html", { cache: "reload" });
    if (!shell.ok || !shell.headers.get("content-type")?.includes("text/html")) {
      throw new Error("Reader shell download failed");
    }
    const html = await shell.clone().text();
    const references = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)];
    if (!references.length || references.some((match) => !SHELL_ASSETS.includes(match[1]))) {
      throw new Error("Reader shell and offline worker are from different builds");
    }
    await Promise.all(SHELL_ASSETS.map(async (url) => {
      if ((await cache.match(url))?.ok) return;
      const response = await fetch(url);
      if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
        throw new Error(`Reader asset download failed: ${url}`);
      }
      await cache.put(url, response);
    }));
    // Do not replace a working offline shell until all its dependencies are saved.
    await cache.put("/index.html", shell);
  } catch (error) {
    console.warn("[SW] Offline reader preparation unavailable:", error);
  }
}

// Activate: Clean old caches, take control
self.addEventListener("activate", (event) => {
  console.log("[SW] Activating:", CACHE_NAME);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => {
          console.log("[SW] Removing old cache:", k);
          return caches.delete(k);
        })
      ))
      .catch((error) => console.warn("[SW] Cache cleanup unavailable:", error))
      .then(() => self.clients.claim())
  );
});

// Fetch: Network-first, cache as fallback for offline
self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Only handle GET requests
  if (request.method !== "GET") return;

  // Skip service worker file - must not cache itself
  const url = new URL(request.url);
  if (url.pathname === '/serviceWorker.js') return;

  // Skip cross-origin requests
  if (url.origin !== self.location.origin) return;

  // Never retain Vite modules or workspace tooling in the offline cache.
  if (["/src/", "/node_modules/", "/@vite/", "/@fs/", "/.local/", "/.agents/"]
    .some((prefix) => url.pathname.startsWith(prefix)) || url.pathname === "/@react-refresh") return;

  event.respondWith(handleFetch(request));
});

async function handleFetch(request) {
  const url = new URL(request.url);

  // Hashed assets are immutable - cache-first is safe
  if (url.pathname.startsWith("/assets/")) {
    return cacheFirst(request);
  }

  // Everything else: network-first
  return networkFirst(request);
}

// Network-first: Always try live version, cache for offline
async function networkFirst(request) {
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    return (await offlineResponse(request)) || new Response("Offline", {
      status: 503,
      headers: new URL(request.url).pathname.startsWith("/books/")
        ? { "X-Offline-Book-Missing": "1" } : {},
    });
  }

  if (response.status >= 500) {
    const cached = await offlineResponse(request);
    if (cached) return cached;
  }
  // Storage is optional: a cache error must never discard a good download.
  if (response.ok) await cacheResponse(request, response);
  return response;
}

async function cachedResponse(request) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const url = new URL(typeof request === "string" ? request : request.url, self.location.origin);
    // These public, content-hashed files have identical bytes for all origins.
    // Some hosts add Vary: Origin, but module/style tags and install-time fetches
    // send different Origin headers. Do not let that hide a saved asset offline.
    const immutableAsset = url.origin === self.location.origin && url.pathname.startsWith("/assets/");
    const response = await cache.match(request, { ignoreVary: immutableAsset });
    return response?.ok ? response : undefined;
  } catch (error) {
    console.warn("[SW] Cache read unavailable:", error);
    return undefined;
  }
}

async function offlineResponse(request) {
  const cached = await cachedResponse(request);
  if (cached) return cached;
  // Persist the shell explicitly, so even a previously unvisited passage opens offline.
  if (request.mode === "navigate") return cachedResponse("/index.html");
}

async function cacheResponse(request, response) {
  try {
    const url = new URL(request.url);
    // Reading a book does not opt it into offline storage. Only the reader's
    // explicit Save book offline action writes books; existing copies stay usable.
    if (url.pathname.startsWith("/books/")) return;
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
    if (request.mode === "navigate" && response.headers.get("content-type")?.includes("text/html")) {
      await cache.put("/index.html", response.clone());
    }
  } catch (error) {
    console.warn("[SW] Cache write unavailable; using network response:", error);
  }
}

// Retry only shell setup. Old open tabs may still send PREFETCH_BOOKS:
// deliberately ignore it rather than starting a whole-Bible download.
let shellPreparation;
self.addEventListener("message", (event) => {
  if (event.data === "PREPARE_OFFLINE_SHELL") {
    if (!shellPreparation) {
      shellPreparation = precacheShell()
        .finally(() => { shellPreparation = undefined; });
    }
    event.waitUntil(shellPreparation);
  }
});

// Cache-first: For immutable hashed assets only
async function cacheFirst(request) {
  const cached = await cachedResponse(request);
  if (cached) return cached;
  return networkFirst(request);
}
