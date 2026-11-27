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
const { isBookSavedOffline, saveBookOffline, listSavedBooks, removeSavedBook } = require("../src/utils/Book/offlineBooks.ts");
const { loadBook } = require("../src/utils/Book/loadBook.ts");
const Button = require("../src/components/Book/OfflineBookButton.tsx").default;
const HeaderAction = require("../src/components/Book/BookOfflineAction.tsx").default;
const SavedBooks = require("../src/pages/SavedBooks.tsx").default;
const { MemoryRouter } = require("react-router-dom");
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
    delete: async (url) => entries.delete(url),
  };
  Object.defineProperty(window, "caches", { configurable: true, value: {
    has: async (name) => name === "bible-study-v152",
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

test("stored books list uses canonical names and includes damaged copies without claiming readability", async () => {
  await saveBookOffline("I Samuel", bible("I Samuel"));
  await saveBookOffline("Exodus", bible("Exodus"));
  entries.set("/books/John.json", new Response("broken", { headers: { "content-type": "application/json" } }));
  entries.set("/assets/app.js", new Response("script"));
  entries.set("/books/unknown.json", new Response("{}"));
  workers.getRegistration = () => assert.fail("management must not require a worker or download");
  assert.deepEqual(await listSavedBooks(), [
    { book: "Exodus", chapterCount: 2, readable: true },
    { book: "I Samuel", chapterCount: 2, readable: true },
    { book: "John", chapterCount: 0, readable: false },
  ]);
});

test("removing exactly one book preserves other books, shell, and unrelated assets and updates reader status", async () => {
  await saveBookOffline("Exodus", bible("Exodus"));
  await saveBookOffline("John", bible("John"));
  entries.set("/assets/app.js", new Response("script"));
  await render();
  assert.equal(document.querySelector("button").textContent, "Available offline");
  await act(async () => removeSavedBook("Exodus"));
  assert.equal(document.querySelector("button").textContent, "Save book offline");
  assert.deepEqual([...entries.keys()].sort(), ["/assets/app.js", "/books/John.json", "/index.html"]);
  await act(async () => removeSavedBook("Exodus")); // Already removed is safe and idempotent.
  await assert.rejects(removeSavedBook("../index.html"), /Unknown Bible book/);
  await click(); // The currently loaded book can be saved again without a download.
  assert.equal(await isBookSavedOffline("Exodus"), true);
});

test("absent cache remains absent, and denied storage or unsuccessful deletion is reported", async () => {
  window.caches.has = async () => false;
  const open = window.caches.open;
  window.caches.open = () => assert.fail("listing must not create a cache");
  assert.deepEqual(await listSavedBooks(), []);
  await removeSavedBook("Exodus");
  window.caches.has = async () => true;
  window.caches.open = open;
  await saveBookOffline("Exodus", bible("Exodus"));
  cache.delete = async () => false;
  await assert.rejects(removeSavedBook("Exodus"), /could not be removed/);
  assert.equal(await isBookSavedOffline("Exodus"), true);
  window.caches.has = async () => { throw new DOMException("Denied", "SecurityError"); };
  await assert.rejects(listSavedBooks(), /Denied/);
  await assert.rejects(removeSavedBook("Exodus"), /Denied/);
});

const renderManager = (preview = false) => act(async () => root.render(
  h(MemoryRouter, null, h(SavedBooks, { preview }))));
const buttonNamed = (text) => [...document.querySelectorAll("button")].find(button => button.textContent === text);

test("manager confirms removal, supports cancel and retry, and keeps other books", async () => {
  await saveBookOffline("Exodus", bible("Exodus"));
  await saveBookOffline("I Samuel", bible("I Samuel"));
  await renderManager();
  assert.match(document.body.textContent, /2 saved books/);
  assert.equal(document.querySelector('a[href="/Book/I%20Samuel"]').textContent, "I Samuel");
  const requestRemoval = () => act(async () =>
    document.querySelector('[aria-label="Remove saved copy of Exodus"]').click());
  await requestRemoval();
  assert.equal(document.activeElement, buttonNamed("Cancel"));
  assert.match(document.querySelector('[role="group"]').textContent, /bookmarks will stay/);
  await act(async () => buttonNamed("Cancel").click());
  assert.equal(await isBookSavedOffline("Exodus"), true);
  assert.equal(document.activeElement.getAttribute("aria-label"), "Remove saved copy of Exodus");
  await requestRemoval();
  const remove = cache.delete;
  cache.delete = async () => { throw new Error("Storage unavailable"); };
  await act(async () => buttonNamed("Remove saved copy").click());
  assert.match(document.querySelector('[role="alert"]').textContent, /Storage unavailable/);
  assert.equal(await isBookSavedOffline("Exodus"), true);
  cache.delete = remove;
  await act(async () => buttonNamed("Retry removal").click());
  assert.equal(await isBookSavedOffline("Exodus"), false);
  assert.equal(await isBookSavedOffline("I Samuel"), true);
  assert.match(document.body.textContent, /1 saved book/);
  assert.match(document.querySelector('[role="status"]').textContent, /Exodus was removed/);
});

test("manager exposes empty, error, and preview states without fake saved books", async () => {
  await renderManager();
  assert.match(document.body.textContent, /No books saved on this device/);
  const has = window.caches.has;
  window.caches.has = async () => { throw new DOMException("Denied", "SecurityError"); };
  await act(async () => buttonNamed("Refresh").click());
  assert.match(document.querySelector('[role="alert"]').textContent, /blocked offline storage/);
  window.caches.has = has;
  await act(async () => buttonNamed("Try again").click());
  assert.equal(document.querySelector('[role="alert"]'), null);
  window.caches.has = () => assert.fail("preview must not use book storage");
  await renderManager(true);
  assert.match(document.body.textContent, /not this development preview/);
  assert.equal(document.querySelector("button"), null);
});
