const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { JSDOM } = require("jsdom");

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}
require.extensions[".css"] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key });
};
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://reader.test/" });
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
Object.assign(global, {
  window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const React = require("react");
const h = React.createElement;
const { createRoot } = require("react-dom/client");
const act = React.act || require("react-dom/test-utils").act;
const { BrowserRouter, useLocation, useNavigate } = require("react-router-dom");
const { BookProvider, useBook } = require("../src/context/BookContext.tsx");
const { passageUrl, readPassageUrl, passageBoundsError } = require("../src/utils/Book/passageUrl.ts");
// The reader's bookmark-topic lookup is unrelated to URL navigation.
const topicsPath = require.resolve("../src/hooks/useBookmarkTopics.ts");
require.cache[topicsPath] = { id: topicsPath, filename: topicsPath, loaded: true,
  exports: { useBookmarkTopics: () => ({ topics: [], setTopics: () => {} }) } };
const Book = require("../src/pages/Book.tsx").default;
const TableOfContents = require("../src/pages/TableOfContents.tsx").default;

let root, host, context, location, navigate, frames, scrolls, requests;
const originalFetch = global.fetch;
const data = (book) => ({
  book,
  chapters: [1, 2, 3].map((chapter) => ({
    chapter: String(chapter),
    verses: [1, 2, 3, 4, 5].map((verse) => ({
      verse: String(verse), text: `${book} ${chapter}:${verse}`, v: [], k: chapter * 100 + verse,
    })),
  })),
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  document.body.innerHTML = '<div id="test-root"></div>';
  host = document.getElementById("test-root");
  root = createRoot(host);
  frames = new Map();
  let frameId = 0;
  scrolls = [];
  requests = [];
  global.requestAnimationFrame = (callback) => { frames.set(++frameId, callback); return frameId; };
  global.cancelAnimationFrame = (id) => frames.delete(id);
  dom.window.HTMLElement.prototype.scrollIntoView = function () { scrolls.push(this.id); };
  global.fetch = (url, options) => new Promise((resolve, reject) =>
    requests.push({ url, signal: options.signal, resolve, reject }));
});

afterEach(async () => {
  await act(async () => root.unmount());
  assert.equal(frames.size, 0);
  global.fetch = originalFetch;
});

function Harness() {
  context = useBook();
  location = useLocation();
  navigate = useNavigate();
  return location.pathname.startsWith("/Book/") ? h(Book) : h(TableOfContents);
}

async function mount(url, strict = false) {
  window.history.replaceState(null, "", url);
  const app = h(BrowserRouter, null, h(BookProvider, null, h(Harness)));
  await act(async () => root.render(strict ? h(React.StrictMode, null, app) : app));
}

async function finishLoad(book, index = requests.length - 1) {
  await act(async () => requests[index].resolve({ ok: true, headers: new Headers({ "content-type": "application/json" }), json: async () => data(book) }));
  await flushFrames();
}

async function flushFrames() {
  await act(async () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(0));
  });
}

async function go(delta) {
  await act(async () => {
    const popped = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
    window.history.go(delta);
    await popped;
  });
}

async function click(text) {
  const button = [...host.querySelectorAll("button")].find((node) => node.textContent.trim() === text);
  assert.ok(button, `${text} control exists`);
  await act(async () => button.click());
}

test("passage URLs encode book names, keep zero-based context internal, and default old links to 1:1", () => {
  for (const book of ["John", "I Samuel", "II Kings", "III John", "Song of Solomon"]) {
    const url = new URL(passageUrl(book, 2, 5), "https://reader.test");
    assert.deepEqual(readPassageUrl(url.pathname, url.search), {
      book, chapter: 2, verse: 5, passageError: null,
    });
  }
  assert.deepEqual(readPassageUrl("/Book/Exodus", ""), {
    book: "Exodus", chapter: 0, verse: 1, passageError: null,
  });
  assert.equal(readPassageUrl("/Book/John", "?verse=5").chapter, 0);
  assert.equal(readPassageUrl("/Book/John", "?chapter=3").verse, 1);
  assert.equal(readPassageUrl("/BookMarks", ""), null);
});

test("rejects unknown books, malformed names, duplicate and unsafe numeric parameters", () => {
  for (const book of ["NotABook", "constructor", "__proto__", "toString", "%E0%A4%A"]) {
    assert.ok(readPassageUrl(`/Book/${book}`, "").passageError, book);
  }
  for (const value of ["0", "-1", "1.5", "1x", "", "NaN", "Infinity", "1e2", "9007199254740992"]) {
    for (const key of ["chapter", "verse"]) {
      assert.ok(readPassageUrl("/Book/John", `?${key}=${value}`).passageError, `${key}=${value}`);
    }
  }
  assert.ok(readPassageUrl("/Book/John", "?chapter=2&chapter=3").passageError);
  assert.ok(readPassageUrl("/Book/John", "?verse=2&verse=3").passageError);
  assert.match(passageBoundsError(data("John"), 3, 1), /Chapter 4/);
  assert.match(passageBoundsError(data("John"), 0, 6), /Verse 6/);
});

test("cold shared link loads only its book, scrolls when ready, and does not steal initial focus", async () => {
  await mount("/Book/II%20Kings?chapter=2&verse=3");
  assert.equal(context.book, "II Kings");
  assert.deepEqual(requests.map((request) => request.url), ["/books/2Kings.json"]);
  assert.equal(host.querySelector("h1").textContent, "II Kings");
  await flushFrames();
  assert.deepEqual(scrolls, []);
  await finishLoad("II Kings");
  assert.deepEqual(scrolls, ["II Kings_2_3"]);
  assert.notEqual(document.activeElement.id, "II Kings_2_3");
  assert.equal(location.search, "?chapter=2&verse=3");
});

test("book-only links ignore remembered chapter/verse and use the named book on initial load and later visits", async () => {
  await mount("/Book/Exodus");
  await finishLoad("Exodus");
  await act(async () => context.selectPassage("John", 2, 5));
  await finishLoad("John");
  await act(async () => navigate("/Book/Exodus"));
  assert.deepEqual([context.book, context.chapter, context.verse], ["Exodus", 0, 1]);
  await finishLoad("Exodus");
  assert.equal(scrolls.at(-1), "Exodus_1_1");
});

test("chapter controls and explicit selection update URLs; repeated references scroll without extra history or fetching", async () => {
  await mount("/Book/John?chapter=1&verse=5");
  await finishLoad("John");
  await click("Next");
  assert.equal(window.location.search, "?chapter=2&verse=1");
  await flushFrames();
  await click("Prev");
  assert.equal(window.location.search, "?chapter=1&verse=1");
  await flushFrames();
  await act(async () => context.selectPassage("John", 0, 3));
  await flushFrames();
  const historyLength = window.history.length;
  const requestCount = requests.length;
  await act(async () => context.selectPassage("John", 0, 3));
  await flushFrames();
  assert.equal(window.location.search, "?chapter=1&verse=3");
  assert.equal(window.history.length, historyLength);
  assert.equal(requests.length, requestCount);
  assert.equal(requests.length, 1, "chapter and verse selections need only the initial download");
  assert.deepEqual(scrolls, ["John_1_5", "John_2_1", "John_1_1", "John_1_3", "John_1_3"]);
  assert.equal(document.activeElement.id, "John_1_3");
});

test("same-book back/forward restores chapter content and focus without another download", async () => {
  await mount("/Book/John?chapter=1&verse=1");
  await finishLoad("John");
  await act(async () => context.selectPassage("John", 2, 4));
  await flushFrames();
  const historyLength = window.history.length;
  assert.ok(document.getElementById("John_3_4"));
  assert.equal(document.getElementById("John_1_1"), null);
  await go(-1);
  await flushFrames();
  assert.equal(window.location.search, "?chapter=1&verse=1");
  assert.equal(document.activeElement.id, "John_1_1");
  assert.equal(document.getElementById("John_3_4"), null);
  await go(1);
  await flushFrames();
  assert.equal(window.location.search, "?chapter=3&verse=4");
  assert.equal(document.activeElement.id, "John_3_4");
  assert.equal(requests.length, 1);
  assert.equal(window.history.length, historyLength);
  assert.deepEqual(scrolls, ["John_1_1", "John_3_4", "John_1_1", "John_3_4"]);
});

test("browser back/forward restores verses, chapters, and books without replacing history", async () => {
  await mount("/Book/John?chapter=1&verse=1");
  await finishLoad("John");
  await act(async () => context.selectPassage("John", 0, 3));
  await flushFrames();
  await act(async () => context.selectPassage("Exodus", 1, 5));
  await finishLoad("Exodus");
  const historyLength = window.history.length;
  await go(-1);
  await finishLoad("John");
  assert.deepEqual([context.book, context.chapter, context.verse], ["John", 0, 3]);
  await go(-1);
  await flushFrames();
  assert.equal(context.verse, 1);
  await go(1);
  await flushFrames();
  assert.equal(context.verse, 3);
  await go(1);
  await finishLoad("Exodus");
  assert.deepEqual([context.book, context.chapter, context.verse], ["Exodus", 1, 5]);
  assert.equal(window.history.length, historyLength);
  assert.deepEqual(scrolls, ["John_1_1", "John_1_3", "Exodus_2_5", "John_1_3", "John_1_1", "John_1_3", "Exodus_2_5"]);
});

test("a fresh reader instance restores the copied URL without context memory", async () => {
  await mount("/");
  await act(async () => context.selectPassage("Song of Solomon", 2, 4));
  await finishLoad("Song of Solomon");
  const sharedUrl = window.location.pathname + window.location.search;
  await act(async () => root.unmount());
  root = createRoot(host);
  scrolls = [];
  requests = [];
  await mount(sharedUrl, true);
  assert.deepEqual([context.book, context.chapter, context.verse], ["Song of Solomon", 2, 4]);
  assert.ok(requests.every((request) => request.url === "/books/SongofSolomon.json"));
  await finishLoad("Song of Solomon");
  assert.deepEqual(scrolls, ["Song of Solomon_3_4"]);
});

test("invalid or missing passages show an error and recovery link, never content or a phantom scroll", async () => {
  await mount("/Book/constructor?chapter=1&verse=1");
  assert.match(host.querySelector('[role="alert"]').textContent, /Unknown Bible book/);
  assert.equal(requests.length, 0);
  assert.equal(host.querySelector('[role="alert"] a').getAttribute("href"), "/");
  await act(async () => navigate("/Book/John?chapter=-1&verse=2"));
  await finishLoad("John");
  assert.match(host.querySelector('[role="alert"]').textContent, /positive whole number/);
  await act(async () => navigate("/Book/John?chapter=999&verse=1"));
  await flushFrames();
  assert.match(host.querySelector('[role="alert"]').textContent, /Chapter 999/);
  await act(async () => navigate("/Book/John?chapter=2&verse=999"));
  await flushFrames();
  assert.match(host.querySelector('[role="alert"]').textContent, /Verse 999/);
  assert.equal(host.querySelector('[role="alert"] a').getAttribute("href"), "/Book/John?chapter=1&verse=1");
  assert.deepEqual(scrolls, []);
  await act(async () => host.querySelector('[role="alert"] a').click());
  await flushFrames();
  assert.equal(requests.length, 1);
  assert.equal(host.querySelector('[role="alert"]'), null);
  assert.equal(scrolls.at(-1), "John_1_1");
});

test("table of contents selects a shareable 1:1 link without carrying a prior passage", async () => {
  await mount("/Book/John?chapter=3&verse=5");
  await finishLoad("John");
  await act(async () => navigate("/"));
  const exodus = [...host.querySelectorAll("[role='button'],button,a")].find((node) => /Exodus/.test(node.textContent));
  assert.ok(exodus);
  await act(async () => exodus.click());
  await finishLoad("Exodus");
  assert.equal(window.location.pathname + window.location.search, "/Book/Exodus?chapter=1&verse=1");
});

test("failed book download offers a working retry without changing the selected passage or history", async (t) => {
  t.mock.method(console, "error", () => {});
  await mount("/Book/Esther?chapter=2&verse=3");
  const historyLength = window.history.length;
  await act(async () => requests[0].reject(new TypeError("Failed to fetch")));
  assert.match(host.querySelector('[role="alert"]').textContent, /download was interrupted/);
  await click("Retry loading Esther");
  assert.equal(host.querySelector('[role="alert"]'), null);
  assert.match(host.querySelector('[role="status"]').textContent, /Loading Esther/);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].signal.aborted, true);
  await finishLoad("Esther");
  assert.deepEqual(scrolls, ["Esther_2_3"]);
  assert.equal(window.location.search, "?chapter=2&verse=3");
  assert.equal(window.history.length, historyLength);
  await click("Next");
  await flushFrames();
  assert.equal(requests.length, 2, "a successful retry is reused for later chapters");
  assert.equal(document.activeElement.id, "Esther_3_1");
});

test("HTTP and invalid response errors stay actionable and recover on retry", async (t) => {
  t.mock.method(console, "error", () => {});
  await mount("/Book/Esther");
  await act(async () => requests[0].resolve(new Response("Unavailable", { status: 503 })));
  assert.match(host.querySelector('[role="alert"]').textContent, /HTTP 503/);
  await click("Retry loading Esther");
  await act(async () => requests[1].resolve(new Response("<html>unexpected</html>", {
    headers: { "content-type": "text/html" },
  })));
  assert.match(host.querySelector('[role="alert"]').textContent, /did not return Bible data/);
  await click("Retry loading Esther");
  await act(async () => requests[2].resolve(new Response('{"book":"Esther"}', {
    headers: { "content-type": "application/json" },
  })));
  assert.match(host.querySelector('[role="alert"]').textContent, /not a valid Bible book/);
  await click("Retry loading Esther");
  await finishLoad("Esther");
  assert.ok(document.getElementById("Esther_1_1"));
});

test("an obsolete retry cannot replace a more recent book selection", async (t) => {
  t.mock.method(console, "error", () => {});
  await mount("/Book/Esther");
  await act(async () => requests[0].reject(new TypeError("Failed to fetch")));
  await click("Retry loading Esther");
  await act(async () => context.selectPassage("John", 1, 3));
  await finishLoad("John", 2);
  await finishLoad("Esther", 1);
  assert.equal(host.querySelector("h1").textContent, "John");
  assert.deepEqual(scrolls, ["John_2_3"]);
  assert.equal(host.querySelector('[role="alert"]'), null);
});
