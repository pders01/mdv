/** HTML presentation shared by hosted pages, print previews and file exports.
 * Own the expensive highlighter and grammar once, not once per HTTP request.
 * No document paths, routing, browser launch or watch lifecycle here.
 */
import type { Dialect } from "../dialect.js";
import { createHighlighterInstance, loadLangsForContent } from "../highlighting/shiki.js";
import { extractThemeColors, resolveThemeSpec } from "../theme/index.js";
import { createMarkdown, type HtmlTarget } from "./markdown.js";
import { themeColorsToCss, themeColorsToCssDual } from "./theme-vars.js";
import { CodeAdapterRegistry } from "./adapters/index.js";
import { createShikiAdapter } from "./adapters/shiki.js";
import { createMermaidAdapter } from "./adapters/mermaid.js";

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
  const spec = resolveThemeSpec(theme);
  const primary = spec.kind === "dual" ? spec.light : spec.name;
  // Shiki interprets every key as a theme slot, including a leaked "kind".
  const dual = spec.kind === "dual" ? { light: spec.light, dark: spec.dark } : undefined;
  const instance = await createHighlighterInstance(dual ? [primary, dual.dark] : primary);
  const colors = extractThemeColors(instance.highlighter, primary);
  instance.colors = colors;
  const themeCss = dual
    ? themeColorsToCssDual(colors, extractThemeColors(instance.highlighter, dual.dark))
    : themeColorsToCss(colors);

  const registry = new CodeAdapterRegistry();
  const mermaid =
    dialect === "extended" && !noMermaid ? { themeName: primary, dual: !!dual } : null;
  if (mermaid) registry.register(createMermaidAdapter(mermaid));
  registry.register(createShikiAdapter(instance, { dual }));
  const markdown = createMarkdown(registry, dialect, target);

  return {
    themeCss,
    themeLabel: dual ? `auto (${primary} / ${dual.dark})` : primary,
    mermaid,
    registry,
    async render(source: string) {
      // The fence adapters run synchronously. Load grammars before conversion.
      await loadLangsForContent(instance, source);
      return String(markdown.processSync(source));
    },
    dispose() {
      instance.highlighter.dispose();
    },
  };
}

export type HtmlRenderer = Awaited<ReturnType<typeof createHtmlRenderer>>;
