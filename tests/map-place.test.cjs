// The Map page shows the place a Strong's link points to: its name, details, a way back, and the place drawn.
const { test, before, beforeEach, afterEach } = require("node:test");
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

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/data/Strong_Dict.json"), "utf8"));
const idOf = (openbible) => Object.keys(data.locations).find((id) => data.locations[id].openbible === openbible);

// Place lookups come from the real place data; `failNext` makes the next lookup fail like a lost connection.
let failNext = false;
const dictionaryPath = require.resolve("../src/data/strongsDictionary.ts");
require.cache[dictionaryPath] = { id: dictionaryPath, filename: dictionaryPath, loaded: true, exports: {
  findPlace: async (id) => {
    if (failNext) { failNext = false; throw new Error("offline"); }
    return data.locations[id];
  },
} };
// d3 is an ES module, and Node 20 before 20.19 can't require() one. Import it first and hand it to
// the map's require("d3") through the cache, so these tests also pass on Replit's Node 20.
let BibleMap;
before(async () => {
  const d3 = await import("d3");
  const d3Path = require.resolve("d3");
  require.cache[d3Path] = { id: d3Path, filename: d3Path, loaded: true, exports: d3 };
  BibleMap = require("../src/pages/Map.tsx").default;
});
const { MemoryRouter } = require("react-router-dom");

let reactRoot;
const originalError = console.error;
beforeEach(() => {
  document.body.innerHTML = "<div id='test-root'></div>";
  reactRoot = createRoot(document.getElementById("test-root"));
});
afterEach(async () => {
  await act(async () => reactRoot.unmount());
  console.error = originalError;
});

const settle = () => act(async () => {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
});
async function showMap(url) {
  await act(async () => reactRoot.render(h(MemoryRouter, { initialEntries: [url] }, h(BibleMap))));
  await settle();
}
const mapUrl = (params) => `/Map?${new URLSearchParams(params)}`;
const text = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent.trim());

test("a town: the name as read, its other name, details, a way back, and a dot on a full base map", async () => {
  const dan = data.locations[idOf("Dan")];
  await showMap(mapUrl({ place: idOf("Dan"), name: "Laish", from: "/Book/Judges?chapter=18&verse=7" }));
  const heading = document.querySelector("h1");
  assert.equal(heading.textContent, "Laish");
  assert.equal(document.activeElement, heading, "focus starts on the place's name");
  assert.deepEqual(text("section p"), [`Town or city · Tel Dan · Also called Dan · Confidence: ${Math.round(dan.score / 10)}%`],
    "one line of details; no country label in Israel or the Palestinian territories");
  assert.match(document.querySelector(".mapContainer").style.height, /^\d+px$/, "the map is sized to fill the screen");
  const back = document.querySelector("section a");
  assert.equal(back.getAttribute("href"), "/Book/Judges?chapter=18&verse=7");
  assert.equal(back.textContent, "← Back to Judges 18:7");
  const svg = document.querySelector("svg");
  assert.equal(svg.getAttribute("aria-label"), "Map showing Laish: Tel Dan");
  assert.ok(document.querySelectorAll("path.country").length > 50, "the regional base map is drawn");
  assert.equal(document.querySelectorAll("path.water").length, 6, "lakes and rivers for orientation");
  assert.equal(document.querySelectorAll("circle.place-marker").length, 1);
  assert.equal(document.querySelector("text.place-label").textContent, "Laish");
  assert.match(document.querySelector("svg > g").getAttribute("transform"), /scale\((\d|\.)+\)/, "zoomed to the place");
});

test("a river is drawn as a line, an island as a shaded shape, with credit for OpenStreetMap shapes", async () => {
  await showMap(mapUrl({ place: idOf("Abana"), name: "Abana" }));
  let shape = document.querySelector("path.place-shape");
  assert.equal(shape.getAttribute("fill"), "none", "a line, not a filled area");
  assert.ok(shape.getAttribute("d").length > 20);
  assert.equal(document.querySelectorAll("circle.place-marker").length, 0);
  assert.ok(text("p").some((p) => p.includes("OpenStreetMap contributors (ODbL)")));
  assert.ok(text("p").some((p) => p.includes("OpenBible.info") && p.includes("CC BY 4.0")));
  assert.equal(document.querySelector("section a"), null, "no Back link without a page to return to");

  await act(async () => reactRoot.unmount());
  reactRoot = createRoot(document.getElementById("test-root"));
  await showMap(mapUrl({ place: idOf("Malta"), name: "Melita" }));
  shape = document.querySelector("path.place-shape");
  assert.notEqual(shape.getAttribute("fill"), "none", "an island is shaded");
  assert.ok(text("section p")[0].startsWith("Island · Malta · "));
});

test("an uncertain region is shaded in bands, outlined only at its widest", async () => {
  await showMap(mapUrl({ place: idOf("Egypt"), name: "Egypt" }));
  const bands = [...document.querySelectorAll("g.place-bands path")];
  assert.equal(bands.length, 9);
  assert.deepEqual(bands.map((b) => b.getAttribute("stroke")),
    [bands[0].getAttribute("fill"), ...Array(8).fill("none")], "only the outermost band is outlined");
  assert.equal(document.querySelector("p.legend").textContent, "Darker shading: where it most likely was",
    "the shading note sits on the map, not in the heading");
});

test("Mount Horeb is shown at its Arabian location", async () => {
  await showMap(mapUrl({ place: idOf("Mount Horeb"), name: "Horeb", from: "/Book/Exodus?chapter=3&verse=1" }));
  assert.equal(document.querySelector("h1").textContent, "Horeb");
  assert.deepEqual(text("section p"), ["Mountain · Jabal al Lawz, Saudi Arabia · Arabian location"],
    "Horeb and Mount Horeb are the same name, so no 'Also called'");
});

test("a link can never send the reader off the site", async () => {
  for (const from of ["//evil.example/x", "https://evil.example", "javascript:alert(1)"]) {
    await showMap(mapUrl({ place: idOf("Dan"), name: "Dan", from }));
    assert.equal(document.querySelector("section a"), null, `${from} is ignored`);
  }
});

test("an unknown place and a failed load each explain themselves; Try again recovers", async () => {
  await showMap(mapUrl({ place: "a0000000", name: "Nowhere" }));
  assert.match(document.querySelector("[role=alert]").textContent, /That place isn’t in the map data/);
  assert.equal(document.querySelector("[role=alert] a").getAttribute("href"), "/Map");

  await act(async () => reactRoot.unmount());
  reactRoot = createRoot(document.getElementById("test-root"));
  console.error = () => {}; // the failure is logged on purpose
  failNext = true;
  await showMap(mapUrl({ place: idOf("Dan"), name: "Dan" }));
  const alert = document.querySelector("[role=alert]");
  assert.match(alert.textContent, /couldn’t be loaded/);
  await act(async () => alert.querySelector("button").dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  await settle();
  assert.equal(document.querySelector("h1").textContent, "Dan");
});

test("without a place, the map shows the Bible lands with Jerusalem marked", async () => {
  await showMap("/Map");
  assert.equal(document.querySelector("svg").getAttribute("aria-label"), "Map of the Bible lands with Jerusalem marked");
  assert.equal(document.querySelector("text.place-label").textContent, "Jerusalem");
  assert.equal(document.querySelector("h1"), null);
});
