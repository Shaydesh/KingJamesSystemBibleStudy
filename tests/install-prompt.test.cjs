const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const { JSDOM } = require("jsdom");

require.extensions[".tsx"] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename);
require.extensions[".css"] = (module) => { module.exports = {}; };
const dom = new JSDOM('<div id="root"></div>', { url: "https://reader.test" });
Object.assign(global, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(global, "navigator", { configurable: true, value: dom.window.navigator });
const React = require("react");
const { createRoot } = require("react-dom/client");
const act = React.act || require("react-dom/test-utils").act;
const InstallPrompt = require("../src/pages/InstallPrompt.tsx").default;

test("install arrow has a keyboard-accessible tooltip and still opens the device install prompt", async () => {
  const root = createRoot(document.getElementById("root"));
  try {
    await act(async () => root.render(React.createElement(InstallPrompt)));
    assert.equal(document.querySelector("button"), null);
    let prompted = 0;
    const event = new dom.window.Event("beforeinstallprompt", { cancelable: true });
    event.prompt = () => { prompted++; return Promise.resolve(); };
    event.userChoice = Promise.resolve({ outcome: "dismissed" });
    await act(async () => window.dispatchEvent(event));
    assert.equal(event.defaultPrevented, true);
    const button = document.querySelector("button");
    const tooltip = document.querySelector('[role="tooltip"]');
    assert.equal(button.type, "button");
    assert.equal(button.getAttribute("aria-label"), "Install app on your device");
    assert.equal(button.getAttribute("aria-describedby"), tooltip.id);
    assert.equal(tooltip.textContent, "Install app on your device");
    await act(async () => button.focus());
    assert.equal(document.activeElement, button);
    await act(async () => button.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    assert.equal(button.parentElement.dataset.tooltipDismissed, "true");
    await act(async () => { button.blur(); button.focus(); });
    assert.equal(button.parentElement.dataset.tooltipDismissed, "false");
    await act(async () => button.click());
    assert.equal(prompted, 1);
    assert.equal(document.querySelector("button"), null);
  } finally {
    await act(async () => root.unmount());
  }
});
