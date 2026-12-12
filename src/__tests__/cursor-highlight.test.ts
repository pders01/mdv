/**
 * Cursor / code-bg / search-highlight tests.
 *
 * Golden char-frame snapshots strip all styling and only capture text, so
 * every regression that's a misplaced colored overlay (cursor row tint
 * landing on the wrong line, code background spilling past a fence,
 * search highlight at the wrong column) sailed past the test suite until
 * now. This file mirrors the user-perceived breakages directly by
 * capturing the rendered bg spans and asserting which row owns each tint.
 */

import { describe, it, expect } from "bun:test";
import { createTestRenderer } from "@opentui/core/testing";
import type { BundledTheme } from "shiki";
import type { KeyEvent } from "@opentui/core";

import { extractThemeColors, resolveTheme } from "../theme/index.js";
import { createHighlighterInstance, loadLangsForContent } from "../highlighting/shiki.js";
import { createSpecRenderer } from "../rendering/index.js";
import { createMainContainer } from "../ui/container.js";
import { createSidebar } from "../ui/sidebar.js";
import { TEST_COLORS } from "./helpers/render-harness.js";
import { parseDocument } from "../markdown.js";
import { MdvMarkdownRenderable } from "../ui/markdown.js";
import { createCursorManager } from "../input/cursor.js";
import { SearchManager } from "../input/search.js";
import { handleContentKey, type KeyboardState } from "../input/keyboard.js";

const WIDTH = 80;
const HEIGHT = 40;

async function setup(content: string) {
  const contentLines = content.split("\n");
  const theme = resolveTheme("github-dark");
  const highlighter = await createHighlighterInstance(theme);
  const themeColors = extractThemeColors(highlighter.highlighter, theme as BundledTheme);
  highlighter.colors = themeColors;
  await loadLangsForContent(highlighter, content);

  const r = await createTestRenderer({ width: WIDTH, height: HEIGHT });
  const cursor = createCursorManager(contentLines.length, () => {});
  const search = new SearchManager();
  const { container, scrollBox, setupHighlighting, reloadContent } = createMainContainer(
    r.renderer,
    contentLines,
  );
  const renderNode = createSpecRenderer(themeColors, highlighter, WIDTH - 2, new Map());
  const markdown = new MdvMarkdownRenderable(r.renderer, {
    id: "md",
    document: parseDocument(content),
    conceal: true,
    renderNode,
  });
  scrollBox.add(markdown);
  const { getContentLineY } = setupHighlighting(
    () => ({
      mode: cursor.mode,
      cursorLine: cursor.cursorLine,
      selectionStart: cursor.selectionStart,
      selectionEnd: cursor.selectionEnd,
      searchMatches: search.matches,
    }),
    themeColors.cyan,
    themeColors.yellow,
    themeColors.codeBg,
    themeColors.orange,
    themeColors.bg,
    markdown,
  );
  r.renderer.root.add(container);

  const state: KeyboardState = { lastKey: "", lastKeyTime: 0 };
  const fire = (name: string) =>
    handleContentKey(
      {
        name,
        sequence: name,
        ctrl: false,
        shift: false,
        meta: false,
        raw: name,
      } as unknown as KeyEvent,
      {
        renderer: r.renderer,
        scrollBox,
        cursor,
        content,
        contentLines,
        showNotification: () => {},
        search,
        onSearchUpdate: () => {},
        getContentLineY,
      },
      state,
    );

  await r.renderOnce();
  await r.renderOnce();
  return { ...r, cursor, fire, search, scrollBox, getContentLineY, reloadContent };
}

function rowBg(
  frame: ReturnType<Awaited<ReturnType<typeof setup>>["captureSpans"]>,
  y: number,
): string {
  const line = frame.lines[y];
  if (!line || line.spans.length === 0) return "transparent";
  // Pick the dominant bg from the longest span (excludes random 1-cell gaps).
  const span = line.spans.reduce((a, b) => (a.width >= b.width ? a : b));
  const { r, g, b } = span.bg;
  const hex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function findRowContaining(
  frame: ReturnType<Awaited<ReturnType<typeof setup>>["captureSpans"]>,
  needle: string,
): number {
  for (let y = 0; y < frame.lines.length; y++) {
    const text = frame.lines[y]!.spans.map((s) => s.text).join("");
    if (text.includes(needle)) return y;
  }
  return -1;
}

describe("cursor row highlight", () => {
  it("paints search matches and visual selection without replacing the text", async () => {
    const md = "First\n\nSecond\n\nFind needle here";
    const ctx = await setup(md);
    try {
      ctx.cursor.enterVisual();
      ctx.cursor.setCursor(2);
      ctx.search.startInput();
      ctx.search.appendChar("needle");
      expect(ctx.search.confirm(md.split("\n"))).toBe(true);
      await ctx.renderOnce();
      const frame = ctx.captureSpans();
      const first = findRowContaining(frame, "First");
      const second = findRowContaining(frame, "Second");
      const third = findRowContaining(frame, "Find needle here");
      expect(Math.min(first, second, third)).toBeGreaterThanOrEqual(0);
      expect(rowBg(frame, first)).toBe(rowBg(frame, second));
      expect(rowBg(frame, second)).not.toBe(rowBg(frame, third));
      const match = frame.lines[third]?.spans.find((span) => span.text === "needle");
      expect(match?.bg.a).toBe(1);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("tracks document rows through scrolling and reload", async () => {
    const md = Array.from({ length: 60 }, (_, i) => `Paragraph ${i}.`).join("\n\n");
    const ctx = await setup(md);
    try {
      const line = 90;
      const before = ctx.getContentLineY(line);
      expect(before).not.toBeNull();
      ctx.cursor.setCursor(line);
      ctx.scrollBox.scrollTo((before ?? 0) - 5);
      await ctx.renderOnce();
      expect(ctx.scrollBox.scrollTop).toBeGreaterThan(0);
      expect(ctx.getContentLineY(line)).toBe(before);
      const frame = ctx.captureSpans();
      const y = findRowContaining(frame, "Paragraph 45.");
      expect(y).toBeGreaterThan(0);
      const tint = rowBg(frame, y);
      expect(tint).not.toBe(rowBg(frame, y - 1));

      const next = "First\n\nSecond";
      ctx.reloadContent(parseDocument(next), next.split("\n"));
      ctx.cursor.reset(3, 2);
      await ctx.renderOnce();
      const updated = ctx.captureSpans();
      const second = findRowContaining(updated, "Second");
      expect(second).toBeGreaterThan(0);
      expect(rowBg(updated, second)).toBe(tint);
      expect(ctx.scrollBox.scrollTop).toBe(0);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("paints the sidebar cursor on files, skipping directory headers", async () => {
    const ctx = await createTestRenderer({ width: 30, height: 8 });
    try {
      const entries = ["first.md", "docs/second.md"].map((relativePath) => ({
        relativePath,
        path: "/root/" + relativePath,
        depth: relativePath.includes("/") ? 1 : 0,
      }));
      const tree = { rootDir: "/root", entries };
      const sidebar = createSidebar(ctx.renderer, tree, TEST_COLORS, () => {});
      ctx.renderer.root.add(sidebar.sidebarBox);
      await ctx.renderOnce();
      const frame = ctx.captureSpans();
      const first = findRowContaining(frame, "first.md");
      const second = findRowContaining(frame, "second.md");
      expect(first).toBeGreaterThanOrEqual(0);
      expect(second).toBe(first + 2);
      const tint = rowBg(frame, first);
      expect(tint).not.toBe(rowBg(frame, second));
      sidebar.highlightEntry("/root/docs/second.md");
      await ctx.renderOnce();
      const moved = ctx.captureSpans();
      expect(rowBg(moved, second)).toBe(tint);
      expect(rowBg(moved, second - 1)).not.toBe(tint);
      expect(rowBg(moved, first)).not.toBe(tint);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("paints exactly one row's worth of tint for a single-source-line block", async () => {
    const md = `# Title

Some paragraph.

Another paragraph here.
`;
    const ctx = await setup(md);

    // Clicking must not activate OpenTUI's built-in j/k viewport scrolling;
    // mdv owns keyboard movement through CursorManager.
    expect(ctx.scrollBox.focusable).toBe(false);

    // Move cursor to "Another paragraph here." (cursorLine 4 in source).
    while (ctx.cursor.cursorLine < 4) ctx.fire("j");
    await ctx.renderOnce();

    const frame = ctx.captureSpans();
    const targetY = findRowContaining(frame, "Another paragraph");
    expect(targetY).toBeGreaterThan(-1);

    const cursorBg = rowBg(frame, targetY);
    const neighborBg = rowBg(frame, targetY - 1);
    expect(cursorBg).not.toBe(neighborBg);

    const twoAboveBg = rowBg(frame, targetY - 2);
    // The row above the cursor must NOT also carry the cursor tint —
    // that's the "double-row highlight" regression.
    expect(twoAboveBg === cursorBg).toBe(false);
  });

  it("keeps cursor tint inside the code block when cursor is on a content line that wraps", async () => {
    // 80-wide viewport, content width = 78 - 2 padding = 76. The long import
    // line is > 76 cells so it wraps to 2 rows. The next source line
    // ("const renderer = ...") must NOT get tinted when the cursor is on
    // the import line.
    const md = `# Title

\`\`\`ts
import { BoxRenderable, TextRenderable, InputRenderable, createCliRenderer, type RenderContext } from "@opentui/core"
const renderer = await createCliRenderer()
\`\`\`

After.
`;
    const ctx = await setup(md);

    // Cursor 0 is "# Title" (line 0). j → line 2 (open fence, cursorable),
    // j → line 3 (import line).
    while (ctx.cursor.cursorLine < 3) ctx.fire("j");
    await ctx.renderOnce();

    const frame = ctx.captureSpans();
    const importY = findRowContaining(frame, "import {");
    const constY = findRowContaining(frame, "const renderer");
    expect(importY).toBeGreaterThan(-1);
    expect(constY).toBeGreaterThan(-1);

    const importBg = rowBg(frame, importY);
    const constBg = rowBg(frame, constY);

    // The const-renderer row must not share the cursor-tint bg of the
    // import row — that's exactly the wrap-bleed regression the screenshot
    // exposed.
    expect(constBg).not.toBe(importBg);
  });
});
