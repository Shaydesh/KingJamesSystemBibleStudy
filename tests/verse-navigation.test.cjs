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
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}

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
  const ready = !reader.isLoading && !reader.error &&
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
    requests[index].resolve({ ok: true, json: async () => bibleData(book) });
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
  assert.equal(scrolls.length, 1);
  await resolveBook(1, "Genesis");
  await flushFrames();
  assert.equal(reader.currentChapter, 1);
  await act(async () => handlePreviousChapter(reader.currentChapter, reader.setCurrentChapter,
    context.setSelectedChapter, context.book, context.setVerseContext));
  await resolveBook(2, "Genesis");
  await flushFrames();
  await act(async () => handleChapterChange(reader.currentChapter, reader.setCurrentChapter,
    context.setSelectedChapter, context.book, reader.bibleData, "3", () => {}, context.setVerseContext));
  await resolveBook(3, "Genesis");
  await flushFrames();
  assert.deepEqual(scrolls, ["Genesis_1_1", "Genesis_2_1", "Genesis_1_1", "Genesis_3_1"]);
});

test("unmount aborts loading and cleans up pending scroll work", async () => {
  await render(h(BookProvider, null, h(ReaderHarness)));
  await render(null);
  assert.equal(requests[0].signal.aborted, true);
  await resolveBook(0, "Genesis");
  await flushFrames();
  assert.deepEqual(scrolls, []);
});
