/** Reproduce the five-view comparison without starting a browser. */
import { resolve } from "node:path";
import type { RGBA } from "@opentui/core";
import { captureTuiFrame } from "../src/__tests__/golden/tui-helper.js";
import { parseCliArgs } from "../src/cli.js";
import { createHighlighterInstance } from "../src/highlighting/shiki.js";
import { renderStandalone } from "../src/html/export.js";
import { startServer } from "../src/server/index.js";
import { renderStdout } from "../src/stdout.js";
import { extractThemeColors, resolveTheme } from "../src/theme/index.js";

const root = resolve(import.meta.dir, "../src/__tests__/fixtures/views");
const out = resolve(import.meta.dir, "../out/views");
const source = await Bun.file(resolve(root, "README.md")).text();
const options = parseCliArgs(["bun", "mdv", "--no-mermaid"]);
const save = (name: string, data: string) => Bun.write(resolve(out, name), data);

// A default terminal color is not an RGB value. Preserve the intent/slot
// alongside text and attributes so a theme regression is visible in a diff.
function ink(c: RGBA) {
  if (!c.a) return null;
  if (c.intent === "indexed") return c.slot;
  return c.intent === "default" ? "default" : c.toInts();
}

await save("pipe.txt", await renderStdout(source, options, 80, false, true));
for (const appearance of ["light", "dark"]) {
  process.env.MDV_APPEARANCE = appearance;
  const theme = resolveTheme("auto");
  const instance = await createHighlighterInstance(theme, { auto: true });
  try {
    instance.colors = extractThemeColors(instance.highlighter, theme);
    for (const width of [80, 120]) {
      const suffix = `${appearance}-${width}`;
      const { frame, text } = await captureTuiFrame(source, options.dialect, instance, width);
      const rows = frame.lines.map(({ spans }) =>
        spans.map(({ text, fg, bg, attributes }) => ({
          text,
          fg: ink(fg),
          bg: ink(bg),
          attributes,
        })),
      );
      await save(`tui-${suffix}.txt`, text);
      await save(`tui-${suffix}.json`, JSON.stringify(rows, null, 2));
      await save(`stdout-${suffix}.ansi`, await renderStdout(source, options, width, true));
    }
  } finally {
    instance.highlighter.dispose();
  }
}

await save("standalone.html", await renderStandalone(source, options));
// Freeze actual served pages and their styles for offline visual comparison.
// This fixed fixture needs no remote resources, KaTeX, or diagram assets.
for (const print of [false, true]) {
  const args = parseCliArgs([
    "bun",
    "mdv",
    "serve",
    "--quiet",
    "--no-mermaid",
    "--port",
    "0",
    root,
  ]);
  const server = await startServer({ ...args, print, open: false });
  try {
    const get = async (path: string) => {
      const response = await fetch(server.url + path);
      if (!response.ok) throw Error(`${path}: ${response.status}`);
      return response.text();
    };
    const name = print ? "print" : "hosted";
    await save(`${name}.css`, await get("/_static/app.css"));
    await save("client.js", await get("/_static/client.js"));
    const page = (await get("/README.md"))
      .replace('href="/_static/app.css"', `href="${name}.css"`)
      .replace('src="/_static/client.js"', 'src="client.js"')
      .replace(/<link rel="icon"[^>]*>/, "")
      .replace('<link rel="stylesheet" href="/_static/vendor/katex/katex.min.css">', "")
      .replace('href="/README.md"', `href="${name}.html"`);
    await save(`${name}.html`, page);
    if (print) {
      const collapsed = page.replace('class="mdv-sidebar" open', 'class="mdv-sidebar"');
      if (collapsed === page) throw Error("Missing print sidebar");
      await save("print-collapsed.html", collapsed);
    }
  } finally {
    server.stop();
  }
}
console.log(`Saved terminal captures and browser pages to ${out}`);
