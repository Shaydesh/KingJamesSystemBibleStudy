const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { JSDOM } = require("jsdom");

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => module._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, fileName: filename,
    }).outputText, filename);
}
require.extensions[".css"] = (module) => { module.exports = {}; };
const dom = new JSDOM('<div id="root"></div>', { url: "https://reader.test" });
Object.assign(global, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
const React = require("react");
const { createRoot } = require("react-dom/client");
const act = React.act || require("react-dom/test-utils").act;
const h = React.createElement;
const { isBookSavedOffline, saveBookOffline } = require("../src/utils/Book/offlineBooks.ts");
const { loadBook } = require("../src/utils/Book/loadBook.ts");
const Button = require("../src/components/Book/OfflineBookButton.tsx").default;
const HeaderAction = require("../src/components/Book/BookOfflineAction.tsx").default;
const bible = (book) => ({ book, chapters: [
  { chapter: "1", verses: [{ verse: "1", text: "first chapter" }] },
  { chapter: "2", verses: [{ verse: "1", text: "second chapter" }] },
] });
let root, entries, cache, workers, written;
const originalFetch = global.fetch;

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById("root"));
  entries = new Map([["/index.html", new Response("<html>reader</html>")]]);
  written = [];
  cache = {
    match: async (url) => entries.get(url)?.clone(),
    put: async (url, response) => { written.push(url); entries.set(url, response.clone()); },
  };
  Object.defineProperty(window, "caches", { configurable: true, value: {
    open: async (name) => { assert.equal(name, "bible-study-v152"); return cache; },
  } });
  workers = new dom.window.EventTarget();
  workers.getRegistration = async () => ({ active: {
    scriptURL: "https://reader.test/serviceWorker.js",
    postMessage: (message) => assert.equal(message, "PREPARE_OFFLINE_SHELL"),
  } });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: workers });
  global.fetch = () => assert.fail("saving an already loaded book must not download it again");
});
afterEach(async () => {
  await act(async () => root.unmount());
  global.fetch = originalFetch;
});
const render = (book = "Exodus") => act(async () => {
  root.render(h(React.StrictMode, null, h(Button, { book, data: bible(book) })));
});
const click = () => act(async () => document.querySelector("button").click());

test("save button stores the whole selected book only and confirms persistence on remount", async () => {
  await render();
  assert.equal(document.querySelector("button").textContent, "Save book offline");
  assert.deepEqual(written, []);
  await click();
  assert.equal(document.querySelector("button").textContent, "Available offline");
  assert.deepEqual(written, ["/books/Exodus.json"]);
  const stored = await entries.get("/books/Exodus.json").clone().json();
  assert.equal(stored.chapters.length, 2);
  await render("John");
  assert.equal(document.querySelector("button").textContent, "Save book offline");
  await render("Exodus");
  assert.equal(document.querySelector("button").textContent, "Available offline");
});

test("existing downloads are recognized without rewriting or deleting them", async () => {
  entries.set("/books/Exodus.json", new Response(JSON.stringify(bible("Exodus")),
    { headers: { "content-type": "application/json" } }));
  await render();
  assert.equal(document.querySelector("button").textContent, "Available offline");
  assert.equal(written.length, 0);
});

test("quota failure reports an error and retry saves successfully", async () => {
  const put = cache.put;
  cache.put = async () => { throw new DOMException("Full", "QuotaExceededError"); };
  await render();
  await click();
  assert.match(document.querySelector('[role="status"]').textContent, /enough browser storage/);
  assert.equal(document.querySelector("button").textContent, "Retry offline saving");
  assert.equal(await isBookSavedOffline("Exodus"), false);
  cache.put = put;
  await click();
  assert.equal(document.querySelector("button").textContent, "Available offline");
});

test("saving disables duplicate clicks and a late completion cannot mark another book saved", async () => {
  let complete;
  const put = cache.put;
  cache.put = (url, response) => new Promise((resolve) => {
    complete = async () => { await put(url, response); resolve(); };
  });
  await render();
  await click();
  assert.equal(document.querySelector("button").disabled, true);
  assert.equal(document.querySelector("button").textContent, "Saving…");
  await click();
  await render("John");
  await act(async () => complete());
  assert.equal(document.querySelector("button").textContent, "Save book offline");
  assert.match(document.querySelector("button").getAttribute("aria-label"), /John/);
  assert.deepEqual(written, ["/books/Exodus.json"]);
});

test("removed or corrupt browser storage is not reported as available offline", async () => {
  await saveBookOffline("Exodus", bible("Exodus"));
  await render();
  entries.delete("/books/Exodus.json");
  await act(async () => window.dispatchEvent(new dom.window.Event("focus")));
  assert.equal(document.querySelector("button").textContent, "Save book offline");
  entries.set("/books/Exodus.json", new Response("not JSON", { headers: { "content-type": "application/json" } }));
  assert.equal(await isBookSavedOffline("Exodus"), false);
});

test("unavailable preview support recovers when a worker becomes ready; missing shell cannot claim success", async () => {
  const getRegistration = workers.getRegistration;
  workers.getRegistration = async () => undefined;
  await render();
  assert.match(document.querySelector('[role="status"]').textContent, /published app/);
  workers.getRegistration = getRegistration;
  await act(async () => workers.dispatchEvent(new dom.window.Event("controllerchange")));
  assert.equal(document.querySelector("button").textContent, "Save book offline");
  entries.delete("/index.html");
  await click();
  assert.match(document.querySelector('[role="status"]').textContent, /reader isn't ready/);
  assert.deepEqual(written, []);
});

test("storage denial never claims a saved book, and offline misses explain how to recover", async () => {
  window.caches.open = async () => { throw new DOMException("Denied", "SecurityError"); };
  await render();
  assert.match(document.querySelector('[role="status"]').textContent, /blocked offline storage/);
  global.fetch = async (_url, options) => {
    assert.equal(options.cache, "no-store");
    return new Response("Offline", { status: 503, headers: { "X-Offline-Book-Missing": "1" } });
  };
  await assert.rejects(loadBook("Exodus"), /isn't available offline.*Connect to the internet/);
});

test("reader action renders only in the header and preview never attempts offline storage", async () => {
  const slot = document.createElement("div");
  slot.id = "book-offline-action";
  slot.dataset.offlinePreview = "true";
  document.body.prepend(slot);
  workers.getRegistration = () => assert.fail("preview must not check production offline storage");
  await act(async () => root.render(h(HeaderAction, { book: "Exodus", data: bible("Exodus") })));
  assert.equal(document.getElementById("root").querySelector("button"), null);
  const button = slot.querySelector("button");
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.match(button.textContent, /Save book offline/);
  assert.match(slot.querySelector('[role="status"]').textContent, /published app, not development preview/);
  await act(async () => button.click());
  assert.deepEqual(written, []);
  await act(async () => root.render(null));
  assert.equal(slot.childElementCount, 0, "leaving the reader removes the header action");
});
