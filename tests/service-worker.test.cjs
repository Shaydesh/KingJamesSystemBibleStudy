const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function worker({ storageError = false, writeError = false, script } = {}) {
  const entries = new Map();
  const deleted = [];
  const events = {};
  const storedOrigins = new Map();
  const key = (request) => new URL(typeof request === "string" ? request : request.url,
    "https://reader.test").href;
  const cache = {
    async match(request, options = {}) {
      const response = entries.get(key(request));
      if (response?.headers.get("vary")?.toLowerCase().includes("origin") && !options.ignoreVary &&
        (storedOrigins.get(key(request)) || "") !== (request.headers?.get("origin") || "")) return undefined;
      return response?.clone();
    },
    async put(request, response) {
      if (writeError) throw new Error("Quota exceeded");
      entries.set(key(request), response.clone());
      storedOrigins.set(key(request), request.headers?.get("origin") || "");
    },
  };
  const context = vm.createContext({
    self: {
      location: { origin: "https://reader.test" },
      addEventListener: (name, callback) => { events[name] = callback; },
      skipWaiting() {},
      clients: { claim: async () => {} },
    },
    caches: {
      async open() { if (storageError) throw new Error("Storage blocked"); return cache; },
      async keys() { return ["bible-study-v151", "bible-study-v152", "unrelated-cache"]; },
      async delete(key) { deleted.push(key); },
    },
    fetch: async () => new Response('{"book":"Esther","chapters":[]}', {
      headers: { "content-type": "application/json" },
    }),
    URL, Response,
    console: { log() {}, warn() {} },
  });
  vm.runInContext(script || fs.readFileSync("public/serviceWorker.js", "utf8"), context);
  return { context, entries, events, deleted };
}
const request = () => new Request("https://reader.test/books/Esther.json");

test("blocked cache storage does not turn HTTP 200 into a rejected book fetch", async () => {
  const { context } = worker({ storageError: true });
  const response = await context.networkFirst(request());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).book, "Esther");
});

test("cache quota/write failure still returns the successful book response", async () => {
  const { context } = worker({ writeError: true });
  assert.equal((await context.networkFirst(request())).status, 200);
});

test("cached books and the reader shell remain available offline", async () => {
  const { context, entries } = worker();
  entries.set(request().url, await context.fetch());
  context.fetch = async () => new Response("<html>reader</html>", { headers: { "content-type": "text/html" } });
  await context.networkFirst({ url: "https://reader.test/Book/Esther", mode: "navigate" });
  context.fetch = async () => { throw new TypeError("Offline"); };
  assert.equal((await (await context.networkFirst(request())).json()).book, "Esther");
  const shell = await context.networkFirst({ url: "https://reader.test/Book/John?chapter=2", mode: "navigate" });
  assert.equal(await shell.text(), "<html>reader</html>");
});

test("transient HTTP server errors can use a previously cached book", async () => {
  const { context, entries } = worker();
  entries.set(request().url, await context.fetch());
  context.fetch = async () => new Response("Unavailable", { status: 503 });
  assert.equal((await context.networkFirst(request())).status, 200);
});

test("offline plus unavailable cache gives an explicit HTTP 503, not a rejected fetch", async () => {
  const { context } = worker({ storageError: true });
  context.fetch = async () => { throw new TypeError("Offline"); };
  assert.equal((await context.networkFirst(request())).status, 503);
  await context.precacheShell(); // No unhandled cache permission rejection.
});

test("HTML masquerading as a book is not cached", async () => {
  const { context, entries } = worker();
  context.fetch = async () => new Response("<html>not a book</html>", { headers: { "content-type": "text/html" } });
  await context.networkFirst(request());
  assert.equal(entries.size, 0);
});

test("development modules, worker scripts and other origins bypass the worker", () => {
  const { events } = worker();
  for (const path of ["/src/main.tsx", "/node_modules/.vite/deps/react.js?v=old",
    "/@vite/client", "/@react-refresh", "/.local/template/index.html", "/serviceWorker.js?update=1"]) {
    events.fetch({ request: new Request(`https://reader.test${path}`),
      respondWith: () => assert.fail(`${path} must bypass the worker`) });
  }
  events.fetch({ request: new Request("https://reader.test.other.example/book.json"),
    respondWith: () => assert.fail("origin comparison must be exact") });
});

test("activation only deletes outdated app caches and preserves other applications", async () => {
  const { events, deleted } = worker();
  let pending;
  events.activate({ waitUntil: (promise) => { pending = promise; } });
  await pending;
  assert.deepEqual(deleted, ["bible-study-v151"]);
});

const assets = ["/assets/reader-abcd.js", "/assets/reader-abcd.css", "/assets/font-abcd.ttf"];
const shellHtml = '<html><script type="module" src="/assets/reader-abcd.js"></script>' +
  '<link rel="stylesheet" href="/assets/reader-abcd.css"><div id="root"></div></html>';

async function productionWorker(options) {
  const { offlineShellPlugin } = await import("../scripts/offline-shell-plugin.js");
  let generated;
  offlineShellPlugin().generateBundle.handler.call({ emitFile: (file) => { generated = file; } },
    {}, Object.fromEntries(assets.map((path) => [path.slice(1), {}])));
  assert.equal(generated.fileName, "serviceWorker.js");
  for (const asset of assets) assert.ok(generated.source.includes(asset));
  return worker({ ...options, script: generated.source });
}

function productionFetch(url) {
  if (url === "/index.html") return Promise.resolve(new Response(shellHtml, {
    headers: { "content-type": "text/html" },
  }));
  if (assets.includes(url)) return Promise.resolve(new Response(`asset ${url}`, {
    headers: { "content-type": url.endsWith(".css") ? "text/css" : "application/octet-stream" },
  }));
  if (url.startsWith("/books/")) return Promise.resolve(new Response(JSON.stringify({
    book: url.split("/").at(-1).replace(".json", ""), chapters: [],
  }), { headers: { "content-type": "application/json" } }));
  throw new Error(`Unexpected fetch: ${url}`);
}

async function dispatch(events, name, data) {
  let pending;
  events[name]({ data, waitUntil: (promise) => { pending = promise; } });
  await pending;
}

test("uncontrolled first visit can reopen a reader and all build assets offline without an online reload", async () => {
  const { context, entries, events } = await productionWorker();
  assert.equal(entries.size, 0, "first visit happened before worker control; nothing was intercepted");
  const fetched = [];
  context.fetch = (url) => { fetched.push(url); return productionFetch(url); };
  await dispatch(events, "install");
  await dispatch(events, "activate");
  await dispatch(events, "message", "PREFETCH_BOOKS");
  await dispatch(events, "message", "PREPARE_OFFLINE_SHELL");
  assert.equal([...entries.keys()].filter((url) => url.includes("/books/")).length, 0);
  assert.equal(fetched.filter((url) => url.includes("/books/")).length, 0, "no unsolicited book downloads, including legacy messages");
  context.fetch = async () => { throw new TypeError("Offline"); };
  const page = await context.handleFetch({ url: "https://reader.test/Book/Esther?chapter=2&verse=3", mode: "navigate" });
  assert.equal(page.status, 200);
  assert.equal(await page.text(), shellHtml);
  for (const asset of assets) {
    const response = await context.handleFetch(new Request(`https://reader.test${asset}`));
    assert.equal(response.status, 200, asset);
    assert.equal(await response.text(), `asset ${asset}`);
  }
  const missing = await context.handleFetch(request());
  assert.equal(missing.status, 503);
  assert.equal(missing.headers.get("X-Offline-Book-Missing"), "1");
});

test("first-install storage failures are nonfatal and never block successful online reads", async () => {
  for (const options of [{ storageError: true }, { writeError: true }]) {
    const { context, events } = await productionWorker(options);
    context.fetch = productionFetch;
    await dispatch(events, "install");
    await dispatch(events, "activate");
    context.fetch = () => productionFetch("/books/Esther.json");
    assert.equal((await context.networkFirst(request())).status, 200);
  }
});

test("interrupted shell preparation keeps the previous offline shell and can retry without reloading", async () => {
  const { context, events, entries } = await productionWorker();
  entries.set("https://reader.test/index.html", new Response("previous reader"));
  context.fetch = (url) => url.endsWith(".css")
    ? Promise.resolve(new Response("Unavailable", { status: 503 })) : productionFetch(url);
  await dispatch(events, "install");
  assert.equal(await entries.get("https://reader.test/index.html").clone().text(), "previous reader");
  context.fetch = productionFetch;
  await dispatch(events, "message", "PREPARE_OFFLINE_SHELL");
  assert.equal(await entries.get("https://reader.test/index.html").clone().text(), shellHtml);
});

test("reading a book online neither saves it nor overwrites existing offline copies", async () => {
  const { context, entries } = worker();
  assert.equal((await context.networkFirst(request())).status, 200);
  assert.equal(entries.size, 0);
  entries.set(request().url, new Response("existing offline copy"));
  await context.networkFirst(request());
  assert.equal(await entries.get(request().url).text(), "existing offline copy");
});

test("offline module, stylesheet and font requests find precached assets despite Vary Origin", async () => {
  const { context, events } = await productionWorker();
  context.fetch = async (url) => {
    const response = await productionFetch(url);
    if (assets.includes(url)) response.headers.set("Vary", "Origin");
    return response;
  };
  await dispatch(events, "install");
  context.fetch = async () => { throw new TypeError("Offline"); };
  for (const path of assets) {
    const response = await context.handleFetch(new Request(`https://reader.test${path}`, {
      mode: "cors", headers: { Origin: "https://reader.test" },
    }));
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), `asset ${path}`);
  }
});
