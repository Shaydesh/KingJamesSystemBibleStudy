const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { JSDOM } = require("jsdom");

// Run the real TypeScript hooks with Node's test runner, without a second bundler.
for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}
require.extensions[".css"] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key });
};

const dom = new JSDOM("<!doctype html><html><body></body></html>");
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
Object.assign(global, {
  window: dom.window,
  document: dom.window.document,
  MutationObserver: dom.window.MutationObserver,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const React = require("react");
const { createRoot } = require("react-dom/client");
const act = React.act || require("react-dom/test-utils").act;
const h = React.createElement;
const { useScrollToVerse } = require("../src/hooks/useScrollToVerse.ts");
const { useBibleData } = require("../src/hooks/useBibleData.ts");
const { BookProvider, useBook } = require("../src/context/BookContext.tsx");
const { handleNextChapter } = require("../src/utils/Book/handleNextChapter.ts");
const { handlePreviousChapter } = require("../src/utils/Book/handlePreviousChapter.ts");
const { handleChapterChange } = require("../src/utils/Book/handleChapterChange.ts");
const { MemoryRouter } = require("react-router-dom");
// Etymology lookups use the small fixture below instead of the full dictionary.
const dictionaryPath = require.resolve("../src/data/strongsDictionary.ts");
require.cache[dictionaryPath] = { id: dictionaryPath, filename: dictionaryPath, loaded: true,
  exports: { findStrongsEntries: async (refs) => entries.filter((entry) => refs.includes(entry.k)) } };
const StrongsDefinitionModal = require("../src/components/Book/StrongsDefinitionModal.tsx").default;
const ChapterNavigationModal = require("../src/components/Book/ChapterNavigationModal.tsx").default;
const ChapterNavigator = require("../src/components/Book/ChapterNavigator.tsx").default;

let root, host, scrolls, frames, frameId, requests, reader, context;
const originalFetch = global.fetch;

beforeEach(() => {
  document.body.innerHTML = "<div id='test-root'></div>";
  host = document.getElementById("test-root");
  root = createRoot(host);
  scrolls = [];
  frames = new Map();
  frameId = 0;
  requests = [];
  global.requestAnimationFrame = (callback) => {
    frames.set(++frameId, callback);
    return frameId;
  };
  global.cancelAnimationFrame = (id) => frames.delete(id);
  dom.window.HTMLElement.prototype.scrollIntoView = function () {
    scrolls.push(this.id);
  };
  // Deliberately ignore cancellation to verify stale-result protection too.
  global.fetch = (url, options) => new Promise((resolve, reject) => {
    requests.push({ url, signal: options.signal, resolve, reject });
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  assert.equal(frames.size, 0, "pending scroll work is cleaned up");
  global.fetch = originalFetch;
});

async function render(element) {
  if (element?.type === BookProvider) {
    element = h(MemoryRouter, { initialEntries: ["/Book/Genesis"] }, element);
  }
  await act(async () => root.render(element));
}

async function flushFrames() {
  await act(async () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(0));
  });
}

function ScrollHarness({ book = "Genesis", chapter = 0, verse = 5, ready = true, requestId = 0, target = true }) {
  useScrollToVerse(book, chapter, verse, ready, requestId);
  return target ? h("div", { id: `${book}_${chapter + 1}_${verse}` }) : null;
}

function ReaderHarness() {
  context = useBook();
  const { book, chapter, verse, verseRequestId } = context;
  reader = useBibleData(book, chapter);
  const ready = !context.isPassagePending && !reader.isLoading && !reader.error &&
    reader.currentChapter === chapter && !!reader.bibleData?.chapters[chapter];
  useScrollToVerse(book, chapter, verse, ready, verseRequestId);
  return ready ? h("div", { id: `${book}_${chapter + 1}_${verse}` }, book) : h("p", null, "Loading");
}

function bibleData(book) {
  return {
    book,
    chapters: [1, 2, 3].map((chapter) => ({
      chapter: String(chapter),
      verses: [{ verse: "1", text: "test", v: [], k: 1 }],
    })),
  };
}

async function resolveBook(index, book) {
  await act(async () => {
    requests[index].resolve({ ok: true, headers: new Headers({ "content-type": "application/json" }), json: async () => bibleData(book) });
  });
}

test("same verse number scrolls in different books and chapters", async () => {
  await render(h(ScrollHarness));
  await flushFrames();
  await render(h(ScrollHarness, { chapter: 1 }));
  await flushFrames();
  await render(h(ScrollHarness, { book: "Exodus", chapter: 1 }));
  await flushFrames();
  assert.deepEqual(scrolls, ["Genesis_1_5", "Genesis_2_5", "Exodus_2_5"]);
});

test("identical references scroll again only for a fresh selection", async () => {
  await render(h(ScrollHarness));
  await flushFrames();
  await render(h(ScrollHarness));
  await flushFrames();
  assert.equal(scrolls.length, 1);
  await render(h(ScrollHarness, { requestId: 1 }));
  await flushFrames();
  assert.deepEqual(scrolls, ["Genesis_1_5", "Genesis_1_5"]);
});

test("waits for readiness instead of using an elapsed load delay", async () => {
  await render(h(ScrollHarness, { ready: false }));
  await flushFrames();
  assert.deepEqual(scrolls, []);
  await render(h(ScrollHarness, { ready: true }));
  await flushFrames();
  assert.deepEqual(scrolls, ["Genesis_1_5"]);
});

test("missing targets are retried when inserted into the DOM", async () => {
  await render(h(ScrollHarness, { target: false }));
  await flushFrames();
  assert.deepEqual(scrolls, []);
  await act(async () => {
    const target = document.createElement("div");
    target.id = "Genesis_1_5";
    host.appendChild(target);
  });
  assert.deepEqual(scrolls, ["Genesis_1_5"]);
});

test("a newer selection cancels a pending observer for the old target", async () => {
  await render(h(ScrollHarness, { target: false }));
  await flushFrames();
  await render(h(ScrollHarness, { book: "Exodus" }));
  await flushFrames();
  await act(async () => {
    const oldTarget = document.createElement("div");
    oldTarget.id = "Genesis_1_5";
    host.appendChild(oldTarget);
  });
  assert.deepEqual(scrolls, ["Exodus_1_5"]);
});

test("StrictMode cleanup does not lose or duplicate the scroll request", async () => {
  await render(h(React.StrictMode, null, h(ScrollHarness)));
  await flushFrames();
  assert.deepEqual(scrolls, ["Genesis_1_5"]);
});

test("rapid navigation cancels an old animation frame", async () => {
  await render(h(ScrollHarness));
  await render(h(ScrollHarness, { book: "Exodus" }));
  await flushFrames();
  assert.deepEqual(scrolls, ["Exodus_1_5"]);
});

test("reader owns history scrolling while mounted and restores browser behavior on exit", async () => {
  window.history.scrollRestoration = "auto";
  await render(h(React.StrictMode, null, h(ScrollHarness)));
  assert.equal(window.history.scrollRestoration, "manual");
  await flushFrames();
  await render(null);
  assert.equal(window.history.scrollRestoration, "auto");
  delete window.history.scrollRestoration;
});

test("book loading hides stale content and only the latest response can scroll", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await resolveBook(0, "Genesis");
  await flushFrames();
  assert.deepEqual(scrolls, ["Genesis_1_1"]);

  await act(async () => {
    context.setBookTheme("Exodus");
    context.setVerseContext(1);
  });
  assert.equal(reader.isLoading, true);
  assert.equal(reader.bibleData, null);
  await flushFrames();
  assert.equal(scrolls.length, 1);

  await act(async () => {
    context.setBookTheme("Leviticus");
    context.setVerseContext(1);
  });
  assert.equal(requests[1].signal.aborted, true);
  await resolveBook(2, "Leviticus");
  await flushFrames();
  await resolveBook(1, "Exodus");
  await flushFrames();
  assert.equal(reader.bibleData.book, "Leviticus");
  assert.deepEqual(scrolls, ["Genesis_1_1", "Leviticus_1_1"]);
  assert.equal(document.activeElement.id, "Leviticus_1_1", "focus waits for the latest book to load");
});

test("repeated context selection scrolls without refetching the same chapter", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await resolveBook(0, "Genesis");
  await flushFrames();
  await act(async () => context.setVerseContext(1));
  await flushFrames();
  await act(async () => context.setVerseContext((verse) => verse));
  await flushFrames();
  assert.equal(requests.length, 1);
  assert.deepEqual(scrolls, ["Genesis_1_1", "Genesis_1_1", "Genesis_1_1"]);
});

test("chapter controls scroll once, after the newly selected chapter renders", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await resolveBook(0, "Genesis");
  await flushFrames();
  const next = () => handleNextChapter(reader.currentChapter, reader.setCurrentChapter,
    context.setSelectedChapter, context.book, reader.bibleData, context.setVerseContext);
  await act(async () => next());
  await flushFrames();
  assert.equal(reader.currentChapter, 1);
  assert.equal(document.activeElement.id, "Genesis_2_1");
  await act(async () => handlePreviousChapter(reader.currentChapter, reader.setCurrentChapter,
    context.setSelectedChapter, context.book, context.setVerseContext));
  await flushFrames();
  assert.equal(document.activeElement.id, "Genesis_1_1");
  await act(async () => handleChapterChange(reader.currentChapter, reader.setCurrentChapter,
    context.setSelectedChapter, context.book, reader.bibleData, "3", () => {}, context.setVerseContext));
  await flushFrames();
  assert.equal(requests.length, 1, "all chapter controls reuse the loaded book");
  assert.equal(reader.currentChapter, 2);
  assert.equal(document.activeElement.id, "Genesis_3_1");
  assert.deepEqual(scrolls, ["Genesis_1_1", "Genesis_2_1", "Genesis_1_1", "Genesis_3_1"]);
});

test("chapter changes during a download still cancel it and ignore its late result", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await act(async () => context.selectPassage("Genesis", 2, 1));
  assert.equal(requests.length, 2);
  assert.equal(requests[0].signal.aborted, true);
  await resolveBook(0, "Genesis");
  await flushFrames();
  assert.equal(reader.bibleData, null);
  assert.deepEqual(scrolls, []);
  await resolveBook(1, "Genesis");
  await flushFrames();
  assert.equal(reader.currentChapter, 2);
  assert.deepEqual(scrolls, ["Genesis_3_1"]);
  assert.equal(document.activeElement.id, "Genesis_3_1");
  await act(async () => context.selectPassage("Genesis", 1, 1));
  await flushFrames();
  assert.equal(requests.length, 2);
  assert.equal(document.activeElement.id, "Genesis_2_1");
});

test("late canceled results cannot replace the reusable book or seed a later visit", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await act(async () => context.selectPassage("Exodus", 0, 1));
  await resolveBook(1, "Exodus");
  await resolveBook(0, "Genesis");
  await act(async () => context.selectPassage("Exodus", 1, 1));
  await flushFrames();
  assert.equal(requests.length, 2);
  assert.equal(reader.bibleData.book, "Exodus");
  assert.equal(document.activeElement.id, "Exodus_2_1");
  await act(async () => context.selectPassage("Genesis", 1, 1));
  assert.equal(requests.length, 3, "returning to a canceled book must download it");
  assert.equal(reader.bibleData, null);
  await resolveBook(2, "Genesis");
  await flushFrames();
  assert.equal(document.activeElement.id, "Genesis_2_1");
});

test("retry bypasses previously successful data and never reuses a failed result", async (t) => {
  t.mock.method(console, "error", () => {});
  await render(h(BookProvider, null, h(ReaderHarness)));
  await resolveBook(0, "Genesis");
  await act(async () => reader.retry());
  assert.equal(requests.length, 2);
  assert.equal(reader.bibleData, null);
  await act(async () => requests[1].reject(new TypeError("Failed to fetch")));
  assert.match(reader.error, /download was interrupted/);
  await act(async () => context.selectPassage("Genesis", 1, 1));
  assert.equal(requests.length, 3, "a chapter change after an error must try downloading again");
  assert.equal(reader.isLoading, true);
  await resolveBook(2, "Genesis");
  await act(async () => context.selectPassage("Genesis", 2, 1));
  await flushFrames();
  assert.equal(requests.length, 3);
  assert.equal(reader.error, null);
  assert.equal(document.activeElement.id, "Genesis_3_1");
});

test("unmount aborts loading and cleans up pending scroll work", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await render(null);
  assert.equal(requests[0].signal.aborted, true);
  await resolveBook(0, "Genesis");
  await flushFrames();
  assert.deepEqual(scrolls, []);
});

test("chapter picker rejects fractional chapters without changing the passage", () => {
  const oldAlert = global.alert;
  const errors = [];
  global.alert = (message) => errors.push(message);
  const unexpectedUpdate = () => assert.fail("invalid input must not navigate or close the picker");
  try {
    for (const input of ["1.5", "0", "-1", "NaN", "4"]) {
      handleChapterChange(0, unexpectedUpdate, unexpectedUpdate, "Genesis",
        bibleData("Genesis"), input, unexpectedUpdate, unexpectedUpdate);
    }
    assert.equal(errors.length, 5);
  } finally {
    global.alert = oldAlert;
  }
});

const definition = (key, etymology, reference) => ({
  k: key, v: ["word", "word", "word", [etymology], ["definition"], ["usage"], [reference], "1"],
});
const entries = [
  definition("H1", "From H2", "Genesis 1:1"),
  definition("H2", "root", "2 Kings 2:3"),
];

function DefinitionHarness() {
  const [open, setOpen] = React.useState(false);
  const [data, setData] = React.useState([]);
  const [index, setIndex] = React.useState(0);
  const { book, chapter, verse, verseRequestId, isPassagePending } = useBook();
  useScrollToVerse(book, chapter, verse, !isPassagePending, verseRequestId);
  return h(React.Fragment, null,
    h("button", { id: "opener", onClick: () => { setData([entries[0]]); setOpen(true); } }, "Open"),
    h("div", { id: `${book}_${chapter + 1}_${verse}` }),
    h(StrongsDefinitionModal, {
      strongsModalOpen: open, setStrongsModalOpen: setOpen,
      strongsData: data, setStrongsData: setData,
      currentStrongsIndex: index, setCurrentStrongsIndex: setIndex,
      selectedVerse: null, openBookmarkModal: () => {},
    }));
}

async function click(element) {
  assert.ok(element, "control exists");
  await act(async () => { element.focus(); element.click(); });
}

async function key(key, shiftKey = false) {
  await act(async () => document.activeElement.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true })));
}

function button(text) {
  return [...host.querySelectorAll("button")].find((element) => element.textContent.trim() === text);
}

test("Strong’s dialog enters focus, cycles Tab, restores opener, and removes focus listeners", async () => {
  await render(h(React.StrictMode, null, h(MemoryRouter, null, h(BookProvider, null, h(DefinitionHarness)))));
  await click(document.getElementById("opener"));
  const dialog = host.querySelector('[role="dialog"]');
  assert.equal(dialog.getAttribute("aria-modal"), "true");
  assert.equal(document.activeElement, dialog);
  await key("Tab", true);
  assert.equal(document.activeElement, button("Close"));
  await key("Tab");
  assert.equal(document.activeElement.getAttribute("aria-label"), "Close Strong’s definition");
  await key("Escape");
  assert.equal(host.querySelector('[role="dialog"]'), null);
  assert.equal(document.activeElement.id, "opener");
  const outside = document.createElement("button");
  host.appendChild(outside);
  outside.focus();
  assert.equal(document.activeElement, outside, "closed modal no longer captures focus");
});

test("etymology replacement retains dialog focus and reference navigation focuses the correct verse", async () => {
  await render(h(MemoryRouter, null, h(BookProvider, null, h(DefinitionHarness))));
  await flushFrames();
  await click(document.getElementById("opener"));
  assert.equal(button("H2").type, "button");
  await click(button("H2"));
  assert.ok(host.querySelector('[role="dialog"]').contains(document.activeElement));
  assert.ok(button("Back (1)"));
  await click(button("Back (1)"));
  assert.ok(button("H2"));
  await click(button("H2"));
  await click(button("2 Kings 2:3"));
  await flushFrames();
  assert.equal(host.querySelector('[role="dialog"]'), null);
  assert.equal(scrolls.at(-1), "II Kings_2_3");
  assert.equal(document.activeElement.id, "II Kings_2_3");
  assert.equal(document.activeElement.tabIndex, -1);
  document.getElementById("opener").focus();
  assert.equal(document.activeElement.id, "opener");
});

test("reopening the same first-appears reference closes and focuses the verse each time", async () => {
  await render(h(MemoryRouter, null, h(BookProvider, null, h(DefinitionHarness))));
  await flushFrames();
  for (let i = 0; i < 2; i++) {
    await click(document.getElementById("opener"));
    await click(button("Genesis 1:1"));
    await flushFrames();
    assert.equal(document.activeElement.id, "Genesis_1_1");
    assert.equal(host.querySelector('[role="dialog"]'), null);
  }
  assert.deepEqual(scrolls, ["Genesis_1_1", "Genesis_1_1", "Genesis_1_1"]);
});

function ChapterHarness() {
  const [open, setOpen] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [chapter, setChapter] = React.useState(0);
  const close = () => setOpen(false);
  const load = () => { setChapter(Number(input) - 1); close(); };
  const props = {
    currentChapter: chapter, setCurrentChapter: setChapter, setSelectedChapter: () => {},
    book: "Genesis", bibleData: bibleData("Genesis"), setVerseContext: () => {},
  };
  return h(React.Fragment, null,
    h(ChapterNavigator, { ...props, setModalOpen: setOpen }),
    h(ChapterNavigationModal, {
      ...props, modalOpen: open, closeModal: close,
      inputChapter: input, setInputChapter: setInput, handleChapterChange: load,
      handleKeyDown: (event) => { if (event.key === "Enter") load(); },
    }));
}

test("chapter picker uses a native button, focuses the input, and restores heading on dismissal", async () => {
  await render(h(ChapterHarness));
  const opener = host.querySelector('h2 button');
  assert.equal(opener.type, "button");
  await click(opener);
  assert.equal(document.activeElement.getAttribute("aria-label"), "Chapter number");
  await key("Escape");
  assert.equal(document.activeElement, opener);
  assert.equal(host.querySelector('[role="dialog"]'), null);
  await click(opener);
  await click(host.querySelector('button[aria-label="Close chapter selection"]'));
  assert.equal(document.activeElement, opener);
});
