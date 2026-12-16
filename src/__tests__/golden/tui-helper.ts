/**
 * TUI snapshot helper.
 *
 * Mirrors `scripts/bench-scroll.ts` setup but renders a single frame and
 * captures the char buffer via OpenTUI's TestRenderer. Output is plain text
 * (no ANSI), 80×40 viewport — cell-grid view of what the user would see at
 * top-of-document, before any scrolling.
 *
 * Theme is fixed to `github-dark` so snapshots stay deterministic across
 * machines and CI. Code-block syntax colors don't reach this surface
 * (`captureCharFrame` strips styles), so the snapshot reflects layout +
 * conceal + wrap behavior, not theme palettes.
 *
 * Highlighter is created lazily and reused — Shiki cold-start is ~150ms
 * per call, so sharing across snapshots keeps the test suite fast.
 */

import { parseDocument } from "../../markdown.js";
import type { Dialect } from "../../dialect.js";
import { createTestRenderer } from "@opentui/core/testing";
import type { BundledTheme } from "shiki";
import { extractThemeColors } from "../../theme/index.js";
import {
  createHighlighterInstance,
  loadFenceLanguages,
  type HighlighterInstance,
} from "../../highlighting/shiki.js";
import { createReaderRenderer } from "../../rendering/reader.js";
import { createMainContainer } from "../../ui/container.js";
import { MdvMarkdownRenderable } from "../../ui/markdown.js";

export const TUI_VIEWPORT_WIDTH = 80;
export const TUI_VIEWPORT_HEIGHT = 40;
export const TUI_THEME = "github-dark";

let sharedHighlighter: Promise<HighlighterInstance> | null = null;

export function getSharedHighlighter(): Promise<HighlighterInstance> {
  if (!sharedHighlighter) {
    sharedHighlighter = (async () => {
      const h = await createHighlighterInstance(TUI_THEME);
      h.colors = extractThemeColors(h.highlighter, TUI_THEME as BundledTheme);
      return h;
    })();
  }
  return sharedHighlighter;
}

export async function renderTuiSnapshot(content: string, dialect?: Dialect): Promise<string> {
  const frame = await captureTuiFrame(content, dialect, await getSharedHighlighter());
  return frame.text;
}

/** Capture both the painted characters and the native styles for view comparisons. */
export async function captureTuiFrame(
  content: string,
  dialect: Dialect | undefined,
  highlighter: HighlighterInstance,
  width = TUI_VIEWPORT_WIDTH,
) {
  const document = parseDocument(content, dialect);
  await loadFenceLanguages(highlighter, document.tree);

  await using ctx = await createTestRenderer({
    width,
    height: TUI_VIEWPORT_HEIGHT,
  });

  const { renderer, renderOnce, captureCharFrame, captureSpans } = ctx;
  const contentLines = content.split("\n");
  const { container, scrollBox, setupHighlighting } = createMainContainer(renderer, contentLines);
  const colors = highlighter.colors!;
  const renderNode = createReaderRenderer(colors, highlighter, width - 2, new Map());
  const markdown = new MdvMarkdownRenderable(renderer, {
    id: "markdown-content",
    document,
    conceal: true,
    renderNode,
  });
  scrollBox.add(markdown);
  // Code surfaces are painted by the container, not the text renderable.
  setupHighlighting(
    () => ({
      mode: "reading",
      cursorLine: 0,
      selectionStart: 0,
      selectionEnd: 0,
      searchMatches: [],
    }),
    colors.cyan,
    colors.yellow,
    colors.codeBg,
    colors.orange,
    colors.bg,
    markdown,
  );
  renderer.root.add(container);

  // Capture a settled frame after the initial layout pass.
  await renderOnce();
  await renderOnce();

  return { text: captureCharFrame(), frame: captureSpans() };
}
