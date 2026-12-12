/** HTML presentation shared by hosted pages, print previews and file exports.
 * Own the expensive highlighter and grammar once, not once per HTTP request.
 * No document paths, routing, browser launch or watch lifecycle here.
 */
import type { Dialect } from "../dialect.js";
import { createHighlighterInstance, loadFenceLanguages } from "../highlighting/shiki.js";
import { resolveThemeSpec } from "../theme/index.js";
import { createMarkdown, type HtmlTarget } from "./markdown.js";
import { CodeAdapterRegistry } from "./adapters/index.js";
import { createShikiAdapter } from "./adapters/shiki.js";
import { createMermaidAdapter, type DiagramAppearance } from "./adapters/mermaid.js";

export interface HtmlOptions {
  dialect: Dialect;
  theme: string;
  noMermaid: boolean;
}

export async function createHtmlRenderer(
  { dialect, theme, noMermaid }: HtmlOptions,
  target: HtmlTarget = "hosted",
) {
  // Auto follows the viewer, not the machine running mdv.
  const spec = resolveThemeSpec(target === "print" ? "github-light" : theme);
  const primary = spec.kind === "dual" ? spec.light : spec.name;
  // Shiki interprets every key as a theme slot, including a leaked "kind".
  const dual = spec.kind === "dual" ? { light: spec.light, dark: spec.dark } : undefined;
  const instance = await createHighlighterInstance(dual ? [primary, dual.dark] : primary);

  const registry = new CodeAdapterRegistry();
  // A named syntax theme must not put a dark diagram on a light page.
  const mermaid: DiagramAppearance | null =
    dialect !== "extended" || noMermaid ? null : target === "print" ? "paper" : "auto";
  if (mermaid) registry.register(createMermaidAdapter(mermaid));
  const shiki = createShikiAdapter(instance, { dual });
  registry.register(shiki);
  const markdown = createMarkdown(registry, dialect, target, (tree) =>
    loadFenceLanguages(instance, tree, (lang) => registry.resolve(lang) === shiki),
  );

  return {
    themeLabel: dual ? `auto (${primary} / ${dual.dark})` : primary,
    mermaid,
    registry,
    async render(source: string) {
      return String(await markdown.process(source));
    },
    dispose() {
      instance.highlighter.dispose();
    },
  };
}

export type HtmlRenderer = Awaited<ReturnType<typeof createHtmlRenderer>>;
