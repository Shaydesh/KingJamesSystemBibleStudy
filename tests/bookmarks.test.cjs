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
// Class names map to themselves, so overlay checks like classList.contains(styles.modal) work.
require.extensions[".css"] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key });
};
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://reader.test/" });
Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
Object.assign(global, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const React = require("react");
const h = React.createElement;
const { createRoot } = require("react-dom/client");
const act = React.act || require("react-dom/test-utils").act;
const { MemoryRouter, useLocation } = require("react-router-dom");

// IndexedDB stand-in, so tests can make storage fail on demand.
let stored, saved, failDelete, failSave;
const dbPath = require.resolve("../src/DB.ts");
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  initDB: async () => {},
  getAllBookmarks: async () => stored.slice(),
  getDistinctTopics: async () => [],
  deleteBookmark: async (id) => {
    if (failDelete) throw new Error("Storage blocked");
    stored = stored.filter((bookmark) => bookmark.id !== id);
    return id;
  },
  saveBookmark: async (book, chapter, verse, topic, verseId) => {
    if (failSave) throw new Error("Quota exceeded");
    const bookmark = { id: saved.length + 1, book, chapter, verse, topic, verseId, date: new Date() };
    saved.push(bookmark);
    return bookmark;
  },
} };
const { BookProvider, useBook } = require("../src/context/BookContext.tsx");
const Bookmarks = require("../src/pages/Bookmarks.tsx").default;
const SaveBookmarkModal = require("../src/components/Book/SaveBookmarkModal.tsx").default;

let root, host, reader, location;

beforeEach(() => {
  document.body.innerHTML = "<div id='root'></div>";
  host = document.getElementById("root");
  root = createRoot(host);
  stored = [{ id: 1, book: "Genesis", chapter: 2, verse: "7", topic: "Creation", verseId: "Genesis_2_7", date: new Date() }];
  saved = [];
  failDelete = false;
  failSave = false;
});

afterEach(async () => {
  await act(async () => root.unmount());
});

function Probe() {
  reader = useBook();
  location = useLocation();
  return null;
}

async function renderBookmarks() {
  await act(async () => root.render(h(MemoryRouter, { initialEntries: ["/BookMarks"] },
    h(BookProvider, null, h(Probe), h(Bookmarks)))));
  await act(async () => {}); // Let the bookmark list load.
}

const dialog = () => host.querySelector('[role="dialog"]');
const button = (text) => [...host.querySelectorAll("button")].find((element) => element.textContent.trim() === text);
const bookmarkLink = () => [...host.querySelectorAll("a")].find((a) => a.textContent === "Genesis - Chapter 2, Verse 7");

async function click(element) {
  assert.ok(element, "control exists");
  await act(async () => { element.focus(); element.click(); });
}

async function key(name, shiftKey = false) {
  await act(async () => document.activeElement.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true })));
}

test("the bookmark menu shows that bookmark's verse and only moves the reader on Navigate", async () => {
  await renderBookmarks();
  const link = bookmarkLink();
  await click(link);
  assert.match(dialog().textContent, /Genesis, Chapter 2, Verse 7/);
  assert.equal(document.activeElement, dialog(), "focus moves into the menu");
  assert.equal(reader.verse, 1, "opening the menu leaves the reader's passage alone");
  await key("Escape");
  assert.equal(dialog(), null);
  assert.equal(document.activeElement, link, "focus returns to the bookmark");
  await click(link);
  await click(button("Navigate to"));
  assert.equal(location.pathname + location.search, "/Book/Genesis?chapter=2&verse=7");
});

test("a failed delete keeps the menu open with a message; a retry that works removes the bookmark", async () => {
  failDelete = true;
  await renderBookmarks();
  await click(bookmarkLink());
  await click(button("Delete"));
  assert.ok(dialog(), "the menu stays open");
  assert.equal(host.querySelector('[role="alert"]').textContent,
    "The bookmark could not be deleted. Please try again.");
  assert.equal(button("Delete").disabled, false, "the reader can try again");
  failDelete = false;
  await click(button("Delete"));
  assert.match(dialog().textContent, /Bookmark Deleted/);
  assert.match(host.textContent, /No bookmarks found/);
  await click(button("Ok"));
  assert.equal(dialog(), null);
});

const verse = { verse: "1", text: "In the beginning God created the heaven and the earth.", k: 1, v: [] };

function SaveHarness() {
  const [open, setOpen] = React.useState(false);
  const [topic, setTopic] = React.useState("");
  const [filteredTopics, setFilteredTopics] = React.useState([]);
  const [topics, setTopics] = React.useState(["Creation"]);
  const [confirmed, setConfirmed] = React.useState(false);
  return h(React.Fragment, null,
    h("button", { id: "opener", onClick: () => setOpen(true) }, "1"),
    h(SaveBookmarkModal, {
      bookmarkModalOpen: open, selectedVerse: verse, closeBookmarkModal: () => setOpen(false),
      book: "Genesis", currentChapter: 0, topic, setTopic, topics, setTopics,
      filteredTopics, setFilteredTopics, setConfirmBookmarkSavedModalOpen: setConfirmed,
    }),
    confirmed ? h("p", { id: "confirmed" }, "Bookmark Saved") : null);
}

test("a failed save keeps the bookmark dialog open with a message; a retry that works saves it", async () => {
  failSave = true;
  await act(async () => root.render(h(SaveHarness)));
  await click(document.getElementById("opener"));
  await click(button("Yes, Save"));
  assert.ok(dialog(), "the dialog stays open");
  assert.equal(host.querySelector('[role="alert"]').textContent,
    "The bookmark could not be saved. Please try again.");
  assert.equal(button("Yes, Save").disabled, false, "the reader can try again");
  failSave = false;
  await click(button("Yes, Save"));
  assert.equal(dialog(), null);
  assert.ok(document.getElementById("confirmed"));
  assert.deepEqual(saved.map((bookmark) => [bookmark.book, bookmark.chapter, bookmark.verse]), [["Genesis", 1, "1"]]);
});

test("the bookmark dialog works from the keyboard: topic focus, suggestions, Tab, Escape", async () => {
  await act(async () => root.render(h(SaveHarness)));
  const opener = document.getElementById("opener");
  await click(opener);
  const input = document.activeElement;
  assert.equal(input.getAttribute("aria-label"), "Bookmark topic", "focus starts in the topic box");

  const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set;
  await act(async () => {
    setValue.call(input, "Cre");
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 350)); // suggestion debounce
  });
  assert.equal(button("Creation").type, "button", "suggestions are buttons");
  await click(button("Creation"));
  assert.equal(input.value, "Creation");

  const close = host.querySelector('button[aria-label="Close bookmark dialog"]');
  assert.equal(close.type, "button");
  button("No, Cancel").focus();
  await key("Tab");
  assert.equal(document.activeElement, close, "Tab wraps to the first control");
  await key("Tab", true);
  assert.equal(document.activeElement, button("No, Cancel"), "Shift+Tab wraps to the last control");
  await key("Escape");
  assert.equal(dialog(), null);
  assert.equal(document.activeElement, opener, "focus returns to where it was");
});
