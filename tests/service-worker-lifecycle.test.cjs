const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
};
const { startServiceWorkerLifecycle } = require("../src/utils/serviceWorkerLifecycle.ts");
class Target extends EventTarget {
  listeners = new Set();
  addEventListener(type, callback, options) {
    this.listeners.add(callback);
    super.addEventListener(type, callback, options);
  }
  removeEventListener(type, callback) {
    this.listeners.delete(callback);
    super.removeEventListener(type, callback);
  }
}
let workers, registration, reloads, registered, prefetched, removed, deleted, intervals;
let cleanups;
const originalSet = global.setInterval, originalClear = global.clearInterval;
const appWorker = { scriptURL: "https://reader.test/serviceWorker.js", postMessage: (message) => {
  assert.equal(message, "PREPARE_OFFLINE_SHELL", "never request a whole-Bible download");
  prefetched++;
} };
beforeEach(() => {
  reloads = registered = prefetched = removed = 0;
  deleted = [];
  cleanups = [];
  intervals = new Set();
  global.setInterval = (callback) => { intervals.add(callback); return callback; };
  global.clearInterval = (callback) => intervals.delete(callback);
  workers = new Target();
  registration = { active: appWorker, update: async () => {},
    unregister: async () => { removed++; return true; } };
  Object.assign(workers, {
    controller: null,
    register: async () => { registered++; return registration; },
    getRegistrations: async () => [registration],
    ready: Promise.resolve(registration),
  });
  Object.defineProperty(global, "navigator", { value: { serviceWorker: workers }, configurable: true });
  global.document = Object.assign(new Target(), { visibilityState: "visible", readyState: "complete" });
  global.window = Object.assign(new Target(), {
    location: { origin: "https://reader.test", reload: () => reloads++ },
    caches: { keys: async () => ["bible-study-v152", "other-app"],
      delete: async (key) => { deleted.push(key); return true; } },
  });
});
afterEach(() => {
  cleanups.forEach((cleanup) => cleanup());
  assert.equal(intervals.size, 0);
  assert.equal(workers.listeners.size, 0);
  assert.equal(document.listeners.size, 0);
  assert.equal(window.listeners.size, 0);
  global.setInterval = originalSet;
  global.clearInterval = originalClear;
});
const settle = () => new Promise((resolve) => setImmediate(resolve));
function start(dev) {
  const cleanup = startServiceWorkerLifecycle(dev);
  cleanups.push(cleanup);
  return cleanup;
}

test("preview removes only the app worker and app caches, then releases its controller", async () => {
  workers.controller = appWorker;
  const otherWorker = { active: { scriptURL: "https://reader.test/other-worker.js" },
    unregister: () => assert.fail("must preserve unrelated registration") };
  workers.getRegistrations = async () => [registration, otherWorker];
  start(true);
  await settle();
  assert.equal(registered, 0);
  assert.equal(removed, 1);
  assert.deepEqual(deleted, ["bible-study-v152"]);
  assert.equal(reloads, 1);
  assert.equal(intervals.size, 0);
});

test("a fresh preview neither installs a worker nor reloads", async () => {
  workers.getRegistrations = async () => [];
  start(true);
  await settle();
  assert.equal(registered, 0);
  assert.equal(reloads, 0);
});

test("first production install does not interrupt a book download by reloading", async () => {
  start(false);
  await settle();
  workers.controller = appWorker;
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(registered, 1);
  assert.equal(prefetched, 1);
  assert.equal(reloads, 0);
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(reloads, 1, "a later update in that same session still reloads");
});

test("production updates reload an already controlled tab once and clean up listeners", async () => {
  workers.controller = appWorker;
  const cleanup = start(false);
  await settle();
  workers.dispatchEvent(new Event("controllerchange"));
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(reloads, 1);
  cleanup();
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(reloads, 1);
});

test("StrictMode cleanup prevents late registration from leaving update timers or listeners", async () => {
  const cleanup = start(false);
  cleanup();
  await settle();
  assert.equal(intervals.size, 0);
  assert.equal(prefetched, 0);
});
