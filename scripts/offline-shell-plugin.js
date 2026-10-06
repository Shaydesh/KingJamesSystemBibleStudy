import { readFileSync } from "node:fs";

// Embed the build's complete asset list in the worker. Changing any hashed
// dependency also changes the worker bytes, so browsers detect new builds.
export function offlineShellPlugin() {
  return {
    name: "offline-reader-shell",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const assets = Object.keys(bundle)
          .filter((name) => name.startsWith("assets/") && !name.endsWith(".map"))
          .map((name) => `/${name}`).sort();
        if (!assets.some((name) => name.endsWith(".js"))) {
          throw new Error("Offline reader build has no application JavaScript");
        }
        const source = readFileSync(new URL("../public/serviceWorker.js", import.meta.url), "utf8");
        this.emitFile({
          type: "asset",
          fileName: "serviceWorker.js",
          source: source.replace("const SHELL_ASSETS = [];",
            `const SHELL_ASSETS = ${JSON.stringify(assets)};`),
        });
      },
    },
  };
}
