#!/usr/bin/env bun
/**
 * Bundle mermaid into a single self-contained ESM module that the server can
 * embed and serve from /_static/mermaid.bundle.mjs.
 *
 * Use the package entry rather than the prebuilt mermaid.esm.min.mjs:
 * the latter embeds its own DOMPurify instead of the lockfile version.
 * Bundle dynamic diagram imports into one lazy-loaded browser asset.
 * Regenerate after changing Mermaid or its transitive dependencies.
 *
 * The output is committed so the package builds without an install-time
 * postinstall step.
 */

import { join } from "path";

const root = join(import.meta.dir, "..");
const entry = require.resolve("mermaid", { paths: [root] });
const outDir = join(root, "src/server/assets/vendor");

const result = await Bun.build({
  entrypoints: [entry],
  outdir: outDir,
  naming: "mermaid.bundle.mjs",
  target: "browser",
  format: "esm",
  splitting: false,
  minify: true,
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const out = result.outputs[0];
if (!out) {
  console.error("Bun.build produced no outputs");
  process.exit(1);
}

const sizeKb = (out.size / 1024).toFixed(1);
console.log(`Bundled mermaid → ${out.path} (${sizeKb} KB)`);
