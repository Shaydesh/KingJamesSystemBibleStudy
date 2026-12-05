// The Strong's dialog offers "Show … on the map" for the place a word names in the tapped verse.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { JSDOM } = require("jsdom");

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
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
  window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const React = require("react");
const { createRoot } = require("react-dom/client");
const act = React.act || require("react-dom/test-utils").act;
const h = React.createElement;

const root = path.join(__dirname, "..");
const data = JSON.parse(fs.readFileSync(path.join(root, "src/data/Strong_Dict.json"), "utf8"));
const byNumber = new Map(data.dictionary.map((entry) => [entry.k, entry]));
const books = {};
/** A real KJV verse object, as the reader passes it to the dialog. */
const verseOf = (file, chapter, verse) => {
  books[file] ??= JSON.parse(fs.readFileSync(path.join(root, "public/books", `${file}.json`), "utf8"));
  return books[file].chapters[chapter - 1].verses.find((v) => v.verse === String(verse));
};

// Etymology links look entries up in the real dictionary data, without loading it through Vite.
const dictionaryPath = require.resolve("../src/data/strongsDictionary.ts");
require.cache[dictionaryPath] = { id: dictionaryPath, filename: dictionaryPath, loaded: true,
  exports: { findStrongsEntries: async (refs) => refs.flatMap((ref) => byNumber.get(ref) ?? []) } };
const StrongsDefinitionModal = require("../src/components/Book/StrongsDefinitionModal.tsx").default;
const { BookProvider } = require("../src/context/BookContext.tsx");
const { MemoryRouter, useLocation } = require("react-router-dom");
const places = require("../src/utils/places.ts");

let reactRoot, seen;
beforeEach(() => {
  document.body.innerHTML = "<div id='test-root'></div>";
  reactRoot = createRoot(document.getElementById("test-root"));
  seen = null;
});
afterEach(async () => {
  await act(async () => reactRoot.unmount());
});

function Probe() {
  const location = useLocation();
  seen = location.pathname + location.search;
  return null;
}

function Harness({ entries, verse }) {
  const [open, setOpen] = React.useState(true);
  const [shown, setShown] = React.useState(entries);
  const [index, setIndex] = React.useState(0);
  return h(StrongsDefinitionModal, {
    strongsModalOpen: open, strongsData: shown, setCurrentStrongsIndex: setIndex, setStrongsModalOpen: setOpen,
    setStrongsData: setShown, currentStrongsIndex: index, selectedVerse: verse, openBookmarkModal: () => {},
  });
}

async function openDialog(url, entries, verse) {
  await act(async () => reactRoot.render(
    h(MemoryRouter, { initialEntries: [url] }, h(BookProvider, null, h(Harness, { entries, verse }), h(Probe)))));
}
const mapButtons = () => [...document.querySelectorAll("[role=dialog] button")]
  .filter((button) => /on the map$/.test(button.getAttribute("aria-label") || ""));
const click = (element) => act(async () => element.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));

test("a place word links to the map, and Back will return to the tapped verse", async () => {
  // The reader's address still says verse 5; the word was tapped in verse 1.
  await openDialog("/Book/Exodus?chapter=3&verse=5", [byNumber.get("H2722")], verseOf("Exodus", 3, 1));
  const [horeb] = mapButtons();
  assert.equal(horeb.textContent, "Show Horeb on the map");
  await click(horeb);
  const params = new URLSearchParams(seen.split("?")[1]);
  assert.equal(seen.split("?")[0], "/Map");
  assert.deepEqual([params.get("place"), params.get("name"), params.get("from")],
    ["a9bb03e", "Horeb", "/Book/Exodus?chapter=3&verse=1"]);
  assert.equal(document.querySelector("[role=dialog]"), null, "the dialog closes");
});

test("the same Hebrew word is the Red Sea in Exodus 13:18 but not the reeds of Exodus 2:3", async () => {
  await openDialog("/Book/Exodus?chapter=2&verse=3", [byNumber.get("H5488")], verseOf("Exodus", 2, 3));
  assert.deepEqual(mapButtons(), []);
  assert.ok(!document.querySelector("[role=dialog]").textContent.includes("Map:"), "no empty Map row");
  await act(async () => reactRoot.unmount());
  reactRoot = createRoot(document.getElementById("test-root"));
  await openDialog("/Book/Exodus?chapter=13&verse=18", [byNumber.get("H5488")], verseOf("Exodus", 13, 18));
  assert.deepEqual(mapButtons().map((b) => b.textContent), ["Show Red Sea on the map"]);
});

test("Dan the son of Jacob gets no map link; the city of Dan does", async () => {
  await openDialog("/Book/Genesis?chapter=30&verse=6", [byNumber.get("H1835")], verseOf("Genesis", 30, 6));
  assert.deepEqual(mapButtons(), []);
  await act(async () => reactRoot.unmount());
  reactRoot = createRoot(document.getElementById("test-root"));
  await openDialog("/Book/Genesis?chapter=14&verse=14", [byNumber.get("H1835")], verseOf("Genesis", 14, 14));
  assert.deepEqual(mapButtons().map((b) => b.textContent), ["Show Dan on the map"]);
});

test("after an etymology link, every place the entry names is offered once, told apart by modern site", async () => {
  const leadsToBethlehem = { k: "H99999", v: ["א", "a", "a", ["from H1035"], ["a test entry"], ["test"], ["Genesis 1:1"], 1] };
  await openDialog("/Book/Micah?chapter=5&verse=2", [leadsToBethlehem], verseOf("Micah", 5, 2));
  assert.deepEqual(mapButtons(), [], "the test entry names no place");
  const etymology = [...document.querySelectorAll("[role=dialog] button")].find((b) => b.textContent === "H1035");
  await click(etymology);
  // The KJV here spells it "Beth-lehem" (Micah 5:2: "But thou, Beth-lehem Ephratah").
  assert.deepEqual(mapButtons().map((b) => [b.textContent, b.getAttribute("aria-label")]), [
    ["Beth-lehem", "Show Beth-lehem on the map"],
    ["Beth-lehem (Beit Lahm)", "Show Beth-lehem (Beit Lahm) on the map"],
  ], "Bethlehem of Judah, and the two OpenBible Bethlehems at Beit Lahm shown once");
});

test("from Sacred Times, Back returns to the Sacred Times page", async () => {
  await openDialog("/SacredTimes", [byNumber.get("H4714")], verseOf("Exodus", 34, 18));
  const [egypt] = mapButtons();
  assert.equal(egypt.textContent, "Show Egypt on the map");
  await click(egypt);
  assert.equal(new URLSearchParams(seen.split("?")[1]).get("from"), "/SacredTimes");
});

test("place helpers: safe return paths, labels and wording", () => {
  assert.equal(places.safeReturnPath("/Book/Exodus?chapter=3&verse=1"), "/Book/Exodus?chapter=3&verse=1");
  for (const unsafe of ["//evil.example/x", "https://evil.example", "javascript:alert(1)", "/\\evil.example", "", null]) {
    assert.equal(places.safeReturnPath(unsafe), null, `${unsafe} is refused`);
  }
  assert.equal(places.returnLabel("/Book/II%20Kings?chapter=5&verse=12"), "Back to II Kings 5:12");
  assert.equal(places.returnLabel("/SacredTimes"), "Back");
  assert.equal(places.namesDiffer("Dan", "Laish"), true);
  assert.equal(places.namesDiffer("Horeb", "Mount Horeb"), false);
  assert.equal(places.placeCertainty({ score: 465 }), "Confidence: 47%");
  assert.equal(places.placeCertainty({ score: -91 }), "Confidence: 0%");
  assert.equal(places.placeCertainty({ score: 4, preferred: "arabia" }), "Arabian location");
  assert.equal(places.placeKind({ type: "settlement" }), "Town or city");
  assert.equal(places.placeKind({ type: "mountain" }), "Mountain");
  assert.equal(places.placeSite({ site: "Jabal al Lawz", country: "Saudi Arabia" }), "Jabal al Lawz, Saudi Arabia");
  assert.equal(places.placeSite({ site: "Malta", country: "Malta" }), "Malta");
  assert.equal(places.placeMapUrl({ id: "a1", name: "Red Sea" }, "/x?y=1"), "/Map?place=a1&name=Red+Sea&from=%2Fx%3Fy%3D1");
});
