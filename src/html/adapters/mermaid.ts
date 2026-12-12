/**
 * Mermaid web adapter.
 *
 * Emits <pre class="mermaid">...</pre> for ```mermaid fences. The companion
 * loader imports a local module in hosted pages or a data URL in exports.
 * Only documents with diagrams need the runtime.
 *
 * The bundle itself is built once via scripts/bundle-mermaid.ts and lives
 * in src/html/assets/vendor/. The `with { type: "file" }` import lets
 * Bun resolve the path in dev and embed the file in compiled binaries.
 */

import { bundlePath } from "../assets/paths.js";
import type { CodeAdapter } from "./index.js";
import { escapeHtml } from "../../util/escape.js";

export type DiagramAppearance = "auto" | "paper";

export const MERMAID_BUNDLE_URL = "/_static/vendor/mermaid.bundle.mjs";

/**
 * Build the loader script. In auto mode the client decides the theme via
 * `matchMedia("(prefers-color-scheme: dark)")` and re-renders on changes —
 * mermaid SVGs are static, so toggling appearance otherwise leaves stale
 * dark diagrams on a light page.
 */
function buildLoader(appearance: DiagramAppearance, moduleUrl: string): string {
  const initLogic =
    appearance === "paper"
      ? `
    const theme = "default";
    mermaid.initialize({ startOnLoad: false, theme, securityLevel: "strict" });
    await mermaid.run({ querySelector: "pre.mermaid" });`
      : `
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const pickTheme = () => mq.matches ? "dark" : "default";
    // Cache original sources before first render — mermaid.run() replaces
    // the <pre>'s contents with an SVG, so re-renders need the source back.
    const blocks = Array.from(document.querySelectorAll("pre.mermaid"));
    const sources = blocks.map((el) => el.textContent);
    const render = async () => {
      mermaid.initialize({ startOnLoad: false, theme: pickTheme(), securityLevel: "strict" });
      blocks.forEach((el, i) => {
        el.removeAttribute("data-processed");
        el.textContent = sources[i] ?? "";
      });
      await mermaid.run({ nodes: blocks });
    };
    await render();
    mq.addEventListener("change", () => { render().catch((err) => console.warn("[mdv] mermaid re-render failed:", err)); });`;

  return `
  if (document.querySelector("pre.mermaid")) {
    try {
      const mermaid = (await import(${JSON.stringify(moduleUrl)})).default;${initLogic}
    } catch (err) {
      console.warn("[mdv] mermaid render failed:", err);
    }
  }
`.trim();
}

/** Base64 keeps arbitrary module bytes out of the HTML parser's script state. */
export async function inlineMermaidScript(appearance: DiagramAppearance): Promise<string> {
  const bytes = await Bun.file(bundlePath).bytes();
  return buildLoader(
    appearance,
    "data:text/javascript;base64," + Buffer.from(bytes).toString("base64"),
  );
}

export function createMermaidAdapter(appearance: DiagramAppearance = "auto"): CodeAdapter {
  return {
    langs: ["mermaid"],
    render(code) {
      // mermaid.run() reads textContent; angle brackets must be escaped to
      // keep the markup well-formed but mermaid will parse the source itself.
      return `<pre class="mermaid">${escapeHtml(code)}</pre>`;
    },
    bodyAssets: `<script type="module">\n${buildLoader(appearance, MERMAID_BUNDLE_URL)}\n</script>`,
    staticAssets: {
      [MERMAID_BUNDLE_URL]: bundlePath,
    },
  };
}
