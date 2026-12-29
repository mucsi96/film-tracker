// Builds the unpacked extension into dist/: the manifest, the options page, five bundles and the
// license, which the release zip has to carry.
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

const common = { bundle: true, target: "chrome126", outdir: "dist", logLevel: "warning" };

await rm("dist", { recursive: true, force: true });
await build({
  ...common,
  entryPoints: { background: "src/background.ts", options: "src/options/options.ts" },
  format: "esm",
});
// Injected into the page as a classic script, whose value is that of its last expression: the
// collector's promise, which chrome.scripting.executeScript resolves for the service worker.
await build({
  ...common,
  entryPoints: { collector: "src/capture/collector.ts" },
  format: "iife",
  globalName: "filmTrackerCollector",
  footer: { js: "filmTrackerCollector.collect();" },
});
// Run in RTL+ pages as content scripts, classic scripts too.
await build({
  ...common,
  entryPoints: { watcher: "src/capture/watcher.ts", badges: "src/badges/badges.ts" },
  format: "iife",
});
await cp("manifest.json", "dist/manifest.json");
await cp("src/options/options.html", "dist/options.html");
await cp("../LICENSE", "dist/LICENSE.md");
