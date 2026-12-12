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

export interface MermaidAdapterOptions {
  /** Shiki theme name; used to pick a matching mermaid theme. */
  themeName: string;
  /**
   * When set, the loader picks the mermaid theme on the client based on
   * `prefers-color-scheme` and re-renders if the system preference flips.
   * `themeName` is ignored in dual mode.
   */
  dual?: boolean;
}

type MermaidTheme = "dark" | "default";

/**
 * Map a Shiki theme name to a mermaid theme key. Mermaid only ships a few
 * named themes, so we collapse the long tail of Shiki themes into "dark"
 * (anything mentioning "dark", "night", "dracula", etc.) or "default".
 */
function pickMermaidTheme(themeName: string): MermaidTheme {
  const lower = themeName.toLowerCase();
  if (lower.includes("light") || lower.includes("day")) return "default";
  if (
    lower.includes("dark") ||
    lower.includes("night") ||
    lower.includes("dracula") ||
    lower.includes("monokai") ||
    lower.includes("nord") ||
    lower.includes("tokyo")
  ) {
    return "dark";
  }
  return "default";
}

export const MERMAID_BUNDLE_URL = "/_static/vendor/mermaid.bundle.mjs";

/**
 * Build the loader script. In dual mode the client decides the theme via
 * `matchMedia("(prefers-color-scheme: dark)")` and re-renders on changes —
 * mermaid SVGs are static, so toggling appearance otherwise leaves stale
 * dark diagrams on a light page.
 */
function buildLoader(opts: MermaidAdapterOptions, moduleUrl: string): string {
  const staticTheme = opts.dual ? null : pickMermaidTheme(opts.themeName);
  const initLogic = staticTheme
    ? `
    const theme = ${JSON.stringify(staticTheme)};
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
export async function inlineMermaidScript(opts: MermaidAdapterOptions): Promise<string> {
  const bytes = await Bun.file(bundlePath).bytes();
  return buildLoader(opts, "data:text/javascript;base64," + Buffer.from(bytes).toString("base64"));
}

export function createMermaidAdapter(opts: MermaidAdapterOptions): CodeAdapter {
  return {
    langs: ["mermaid"],
    render(code) {
      // mermaid.run() reads textContent; angle brackets must be escaped to
      // keep the markup well-formed but mermaid will parse the source itself.
      return `<pre class="mermaid">${escapeHtml(code)}</pre>`;
    },
    bodyAssets: `<script type="module">\n${buildLoader(opts, MERMAID_BUNDLE_URL)}\n</script>`,
    staticAssets: {
      [MERMAID_BUNDLE_URL]: bundlePath,
    },
  };
}
