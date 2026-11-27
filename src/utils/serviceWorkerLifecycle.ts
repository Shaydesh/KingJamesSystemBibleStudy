const APP_CACHE_PREFIX = "bible-study-";

function isAppWorker(worker: ServiceWorker | null): boolean {
  if (!worker) return false;
  const url = new URL(worker.scriptURL);
  return url.origin === window.location.origin && url.pathname === "/serviceWorker.js";
}

export function startServiceWorkerLifecycle(development: boolean): () => void {
  if (!("serviceWorker" in navigator)) return () => {};
  const workers = navigator.serviceWorker;
  let disposed = false;
  let interval: ReturnType<typeof setInterval> | undefined;
  let registration: ServiceWorkerRegistration | undefined;
  let reloading = false;
  const wasControlled = isAppWorker(workers.controller);
  let hasController = wasControlled;

  const report = (error: unknown) => console.warn("Offline support unavailable:", error);
  const onControllerChange = () => {
    // A first install already has fresh code. Reloading it interrupts book requests.
    if (disposed || !isAppWorker(workers.controller) || reloading) return;
    if (!hasController) {
      hasController = true;
      return;
    }
    reloading = true;
    window.location.reload();
  };
  const checkForUpdate = () => {
    if (!disposed && document.visibilityState === "visible") {
      registration?.update().catch(report);
    }
  };
  const prefetch = () => {
    workers.ready.then((ready) => {
      if (!disposed && isAppWorker(ready.active)) ready.active?.postMessage("PREPARE_OFFLINE_SHELL");
    }).catch(report);
  };

  if (development) {
    // Remove only this app's worker and disposable offline files, never IndexedDB
    // (bookmarks), localStorage, or workers/caches belonging to something else.
    void (async () => {
      const registrations = await workers.getRegistrations();
      if (disposed) return;
      let removed = false;
      for (const candidate of registrations) {
        if ([candidate.active, candidate.waiting, candidate.installing].some(isAppWorker)) {
          removed = (await candidate.unregister()) || removed;
        }
      }
      try {
        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.filter((key) => key.startsWith(APP_CACHE_PREFIX))
            .map((key) => window.caches.delete(key)));
        }
      } catch (error) {
        report(error); // Cache permissions must not stop loading or recovery.
      }
      // Unregistering doesn't release the current tab until it navigates.
      if (!disposed && removed && wasControlled) window.location.reload();
    })().catch(report);
  } else {
    workers.addEventListener("controllerchange", onControllerChange);
    workers.register("/serviceWorker.js", { updateViaCache: "none" })
      .then((result) => {
        if (disposed) return;
        registration = result;
        interval = setInterval(checkForUpdate, 60_000);
        document.addEventListener("visibilitychange", checkForUpdate);
        if (document.readyState === "complete") prefetch();
        else window.addEventListener("load", prefetch, { once: true });
      }).catch(report);
  }

  return () => {
    disposed = true;
    clearInterval(interval);
    workers.removeEventListener("controllerchange", onControllerChange);
    document.removeEventListener("visibilitychange", checkForUpdate);
    window.removeEventListener("load", prefetch);
  };
}
