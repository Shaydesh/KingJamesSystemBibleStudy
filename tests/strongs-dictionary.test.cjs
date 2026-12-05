const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    fileName: filename,
  }).outputText, filename);
};
const { findStrongsEntries, loadStrongsEntries, lookupStrongsWord } = require("../src/data/strongsDictionary.ts");

test("Strong's lookups load the whole dictionary once, keep the word's order and skip unknown numbers", async () => {
  const entries = await findStrongsEntries(["H430", "G99999999", "H7225"]);
  assert.deepEqual(entries.map((entry) => entry.k), ["H430", "H7225"]);
  assert.equal(await loadStrongsEntries(), await loadStrongsEntries(), "one shared index");
  assert.equal((await loadStrongsEntries()).size, 14197);
  assert.deepEqual(await findStrongsEntries([]), [], "words without numbers need no lookup");
  const word = await lookupStrongsWord(["G2316"]);
  assert.deepEqual([word.error, word.entries.map((entry) => entry.k)], [null, ["G2316"]]);
});
