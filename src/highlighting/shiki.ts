/**
 * Shiki syntax highlighter setup and token conversion
 */

import type { Highlighter, BundledLanguage, BundledTheme, LanguageInput } from "shiki";
import type { Root } from "mdast";
import { walkCodeFences } from "../util/markdown.js";
import type { TextChunk, ThemeColors } from "../types.js";
import { escapeHtml } from "../util/escape.js";

// =============================================================================
// Highlighter Instance
// =============================================================================

/**
 * Highlighter instance holder for module-level access.
 *
 * `colors` is filled in by the caller after construction, by passing the
 * highlighter through `extractThemeColors`. It's `undefined` until then —
 * Shiki's own highlighting paths (codeToHtml, codeToTokens) don't need it,
 * only the TUI chunk converter does.
 *
 * `theme` is the primary theme — used for `codeToTokens` (TUI) and as the
 * single-theme HTML target. `themes` lists every theme actually loaded so
 * dual-theme HTML rendering can verify both names are available.
 */
export interface HighlighterInstance {
  highlighter: Highlighter;
  theme: string;
  themes: string[];
  colors: ThemeColors | undefined;
  auto?: boolean;
}

// Adjust low-contrast GitHub tokens on automatic code surfaces only. Named
// themes keep their own colors, even when they are one of the GitHub pair.
const autoColors = {
  "github-light": {
    "#6a737d": "#596573",
    "#22863a": "#187436",
    "#d73a49": "#c3263a",
    "#e36209": "#aa4907",
  },
  "github-dark": { "#6a737d": "#9ba8b5" },
};

/**
 * Create a Shiki highlighter instance.
 *
 * Pass an array to load multiple themes at once — the first is the primary
 * (used by the TUI chunk converter and `shikiToHtml`); the rest are
 * available to `shikiToHtmlDual` for `prefers-color-scheme` rendering.
 *
 * No languages are preloaded. Call loadFenceLanguages with the parsed
 * document before passing the highlighter to synchronous block renderers.
 */
export async function createHighlighterInstance(
  theme: string | string[],
  { auto = false } = {},
): Promise<HighlighterInstance> {
  const themes = Array.isArray(theme) ? theme : [theme];
  // Plain stdout uses the Spec factories without loading Shiki or its grammars.
  const { createHighlighter } = await import("shiki");
  const highlighter = await createHighlighter({
    themes: themes as BundledTheme[],
    langs: [],
  });

  return { highlighter, theme: themes[0]!, themes, colors: undefined, auto };
}

/**
 * Shiki supplies the catalog with the highlighter. Looking up an import
 * does not execute it, and aliases share the same import. Never interpolate
 * a document's info string into a module path. Unknown labels stay plain.
 */
export async function loadFenceLanguages(
  { highlighter }: HighlighterInstance,
  tree: Root,
  shouldHighlight?: (lang: string) => boolean,
): Promise<void> {
  const bundled: Readonly<Record<string, LanguageInput>> = highlighter.getBundledLanguages();
  const missing = new Set<LanguageInput>();
  const loaded = new Set<string>(highlighter.getLoadedLanguages());
  walkCodeFences(tree, ({ lang }) => {
    if (!lang || (shouldHighlight && !shouldHighlight(lang))) return;
    const name = lang.toLowerCase();
    if (loaded.has(name) || !Object.hasOwn(bundled, name)) return;
    missing.add(bundled[name]!);
  });
  if (missing.size) await highlighter.loadLanguage(...missing);
}

// =============================================================================
// Token Conversion
// =============================================================================

/** Only public grammar names and aliases are valid fence labels. Embedded
 * grammars loaded as side effects must not change how later files render. */
function loadedLanguage(highlighter: Highlighter, label: string): BundledLanguage | undefined {
  const name = label.toLowerCase();
  if (
    Object.hasOwn(highlighter.getBundledLanguages(), name) &&
    highlighter.getLoadedLanguages().includes(name)
  ) {
    return name as BundledLanguage;
  }
}

/** Keep Shiki colors as hex strings until a terminal backend consumes them. */
export function shikiToChunks(
  instance: HighlighterInstance,
  code: string,
  lang: string,
): TextChunk[] {
  const { highlighter, theme, colors } = instance;
  const resolved = loadedLanguage(highlighter, lang);
  // Caller (TUI) always populates colors via extractThemeColors before
  // chunking — fall back to Shiki's default light fg if it ever doesn't.
  const fallbackFg = colors?.fg ?? "#E1E4E8";

  if (!resolved) {
    return [{ text: code, fg: fallbackFg }];
  }

  try {
    const result = highlighter.codeToTokens(code, {
      lang: resolved,
      theme: theme as BundledTheme,
      colorReplacements: instance.auto ? autoColors : undefined,
    });

    return themedTokensToChunks(result.tokens);
  } catch (error) {
    // Log error in debug mode to aid troubleshooting
    if (process.env.DEBUG) {
      console.error(`Syntax highlighting failed for language '${lang}':`, error);
    }
    return [{ text: code, fg: fallbackFg }];
  }
}

/** Preserve Shiki token colors, style bits and line breaks in terminal Specs. */
export function themedTokensToChunks(
  lines: { content: string; color?: string; fontStyle?: number }[][],
): TextChunk[] {
  const chunks: TextChunk[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    for (const token of line) {
      const chunk: TextChunk = {
        text: token.content,
        fg: token.color || "#E1E4E8",
      };
      if (token.fontStyle) {
        if (token.fontStyle & 1) chunk.italic = true;
        if (token.fontStyle & 2) chunk.bold = true;
      }
      chunks.push(chunk);
    }
    if (i < lines.length - 1) {
      chunks.push({ text: "\n" });
    }
  }
  return chunks;
}

// Match Shiki’s focusable scroll region for unsupported or unlabelled fences.
function plainCodeHtml(code: string): string {
  return `<pre class="shiki" tabindex="0"><code>${escapeHtml(code)}</code></pre>`;
}

/**
 * Render a code block to themed HTML using the same highlighter the TUI uses.
 * Falls back to a plain <pre><code> on unsupported language or highlighter
 * error so the server route never 500s on a bad fence.
 */
export function shikiToHtml(instance: HighlighterInstance, code: string, lang: string): string {
  const { highlighter, theme } = instance;
  const resolved = loadedLanguage(highlighter, lang);
  if (!resolved) return plainCodeHtml(code);

  try {
    return highlighter.codeToHtml(code, { lang: resolved, theme });
  } catch {
    return plainCodeHtml(code);
  }
}

/**
 * Render a code block with both light and dark themes inlined as CSS vars.
 *
 * Output uses `--shiki-light` and `--shiki-dark` custom properties; the page
 * stylesheet picks one based on `prefers-color-scheme`. `defaultColor: false`
 * disables Shiki's default-theme injection so neither variant wins until the
 * stylesheet decides — that's what lets the browser drive the swap without
 * a server roundtrip.
 */
export function shikiToHtmlDual(
  instance: HighlighterInstance,
  code: string,
  lang: string,
  themes: { light: string; dark: string },
): string {
  const { highlighter } = instance;
  const resolved = loadedLanguage(highlighter, lang);
  if (!resolved) return plainCodeHtml(code);

  try {
    return highlighter.codeToHtml(code, {
      lang: resolved,
      themes,
      defaultColor: false,
      colorReplacements: autoColors,
    });
  } catch {
    return plainCodeHtml(code);
  }
}
