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
import { createHighlighterInstance, loadFenceLanguages } from "../highlighting/shiki.js";
import { createReaderRenderer } from "../rendering/reader.js";
import { createMainContainer } from "../ui/container.js";
import { createStatusBar } from "../ui/statusbar.js";
import { createSidebar } from "../ui/sidebar.js";
import { TEST_COLORS } from "./helpers/render-harness.js";
import { parseDocument } from "../markdown.js";
import { MdvMarkdownRenderable } from "../ui/markdown.js";
import { createFocusManager } from "../input/focus.js";
import { setupPaneKeyboardHandler } from "../input/pane-keyboard.js";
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
  const document = parseDocument(content);
  await loadFenceLanguages(highlighter, document.tree);

  const r = await createTestRenderer({ width: WIDTH, height: HEIGHT });
  const cursor = createCursorManager(contentLines.length, () => {});
  const {
    container,
    scrollBox,
    setupHighlighting,
    reloadContent,
    isLineCursorable,
    getVisibleLine,
  } = createMainContainer(r.renderer, contentLines);
  const renderNode = createReaderRenderer(themeColors, highlighter, WIDTH - 2, new Map());
  const markdown = new MdvMarkdownRenderable(r.renderer, {
    id: "md",
    document,
    conceal: true,
    renderNode,
  });
  scrollBox.add(markdown);
  const search = new SearchManager(markdown.searchLabels);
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
  const feedback = createStatusBar(r.renderer, themeColors);
  container.add(feedback.statusBar);
  r.renderer.root.add(container);

  cursor.setCursorablePredicate(isLineCursorable);
  const state: KeyboardState = { lastKey: "", lastKeyTime: 0 };
  const copies: string[] = [];
  const contentOptions = {
    renderer: r.renderer,
    scrollBox,
    cursor,
    content,
    contentLines,
    search,
    showNotification: feedback.showNotification,
    copy: async (text: string) => {
      copies.push(text);
    },
    onSearchUpdate: () => feedback.setSearchInput(search.isInputActive ? search.inputBuffer : null),
    getContentLineY,
    getVisibleLine,
  };
  const fire = (name: string, ctrl = false) =>
    handleContentKey(
      {
        name,
        sequence: name,
        ctrl,
        shift: false,
        meta: false,
        raw: name,
      } as unknown as KeyEvent,
      contentOptions,
      state,
    );

  await r.renderOnce();
  await r.renderOnce();
  return {
    ...r,
    markdown,
    cursor,
    fire,
    search,
    scrollBox,
    getContentLineY,
    reloadContent,
    copies,
    feedback,
    contentOptions,
  };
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

describe("reading and selecting", () => {
  it("shows position and search only on demand without changing the viewport", async () => {
    const ctx = await setup("First\n\n" + "more\n\n".repeat(80));
    try {
      const initial = ctx.captureCharFrame();
      expect(initial).not.toContain("NORMAL");
      expect(initial).not.toContain("stdin");
      expect(ctx.scrollBox.viewport.height).toBe(HEIGHT);
      ctx.fire("=");
      await ctx.renderOnce();
      expect(ctx.captureCharFrame()).toContain("stdin  L1/");
      ctx.fire("/");
      ctx.fire("m");
      ctx.feedback.showNotification("ignored during search");
      await ctx.renderOnce();
      expect(ctx.captureCharFrame()).toContain("/m_");
      expect(ctx.scrollBox.viewport.height).toBe(HEIGHT);
      ctx.fire("escape");
      await ctx.renderOnce();
      expect(ctx.captureCharFrame()).toBe(initial);
      ctx.feedback.showNotification("brief", 1);
      await Bun.sleep(10);
      await ctx.renderOnce();
      expect(ctx.captureCharFrame()).toBe(initial);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("extends visual selection across pages and dismisses it without moving the viewport", async () => {
    const ctx = await setup(Array.from({ length: 100 }, (_, i) => `Line ${i}`).join("\n\n"));
    try {
      ctx.fire("V");
      ctx.fire("space");
      expect(ctx.cursor.anchorLine).toBe(0);
      expect(ctx.cursor.cursorLine).toBeGreaterThan(0);
      const top = ctx.scrollBox.scrollTop;
      ctx.fire("escape");
      expect(ctx.cursor.mode).toBe("reading");
      expect(ctx.scrollBox.scrollTop).toBe(top);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("pages within one wrapped line, then copies the original Markdown without scrolling", async () => {
    const paragraph = "**wrapped** ".repeat(1200);
    const ctx = await setup("First\n\n" + paragraph + "\n\nLast");
    try {
      const { scrollBox, cursor, fire } = ctx;
      const page = scrollBox.viewport.height - 1;
      const half = Math.floor(scrollBox.viewport.height / 2);
      const frame = ctx.captureSpans();
      const first = findRowContaining(frame, "First");
      expect(rowBg(frame, first)).toBe(rowBg(frame, first + 1));
      fire("down");
      expect(scrollBox.scrollTop).toBe(1);
      fire("up");
      expect(scrollBox.scrollTop).toBe(0);
      for (const [next, back] of [
        ["space", "b"],
        ["pagedown", "pageup"],
        ["f", "b"],
      ] as const) {
        fire(next, next === "f");
        expect(scrollBox.scrollTop).toBe(page);
        fire(back, next === "f");
        expect(scrollBox.scrollTop).toBe(0);
      }
      fire("d");
      expect(scrollBox.scrollTop).toBe(half);
      fire("u", true);
      expect(scrollBox.scrollTop).toBe(0);
      fire("space");
      expect(cursor.mode).toBe("reading");
      fire("V");
      expect(cursor.mode).toBe("visual");
      expect(cursor.anchorLine).toBe(2);
      fire("y");
      expect(ctx.copies).toEqual([paragraph]);
      expect(cursor.mode).toBe("reading");
      expect(scrollBox.scrollTop).toBe(page);
      fire("G");
      expect(scrollBox.scrollTop).toBe(scrollBox.scrollHeight - scrollBox.viewport.height);
      fire("g");
      fire("g");
      expect(scrollBox.scrollTop).toBe(0);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("anchors j/k and V at visible text after paging, not at a stale cursor", async () => {
    const md =
      "---\ntitle: Hidden\n---\n\n" +
      Array.from({ length: 90 }, (_, i) => `Line ${i}`).join("\n\n");
    const ctx = await setup(md);
    try {
      const { scrollBox, cursor, fire } = ctx;
      fire("j");
      expect(cursor.mode).toBe("cursor");
      expect(cursor.cursorLine).toBe(4);
      fire("j");
      expect(cursor.cursorLine).toBe(6);
      fire("space");
      expect(cursor.mode).toBe("reading");
      await ctx.renderOnce();
      const first = ctx.captureCharFrame().match(/Line (\d+)/)?.[1];
      expect(Number(first)).toBeGreaterThan(1);
      const top = scrollBox.scrollTop;
      fire("V");
      fire("j");
      fire("y");
      expect(ctx.copies).toEqual([`Line ${first}\n\nLine ${Number(first) + 1}`]);
      expect(scrollBox.scrollTop).toBe(top);
      fire("k");
      expect(cursor.cursorLine).toBe(4 + 2 * Number(first));
      fire("escape");
      expect(cursor.mode).toBe("reading");
      fire("y");
      fire("y");
      expect(ctx.copies[1]).toBe(md);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("selects from a search match and clears the cursor without losing the reading position", async () => {
    const ctx = await setup("match\n\n" + "other\n\n".repeat(55) + "**match**\n\nend");
    try {
      ctx.fire("space");
      for (const key of ["/", ..."match", "return"]) ctx.fire(key);
      expect(ctx.cursor.cursorLine).toBe(112);
      const top = ctx.scrollBox.scrollTop;
      ctx.fire("V");
      ctx.fire("down");
      ctx.fire("y");
      expect(ctx.copies).toEqual(["**match**\n\nend"]);
      expect(ctx.cursor.mode).toBe("reading");
      ctx.fire("escape");
      expect(ctx.search.matches).toHaveLength(0);
      expect(ctx.scrollBox.scrollTop).toBe(top);
    } finally {
      ctx.renderer.destroy();
    }
  });
});

describe("cursor row highlight", () => {
  it("matches visible deletion labels, not concealed prose syntax or unpadded cells", async () => {
    const source =
      "# ~~old~~ next\n\n~~old~~ next\n\n| key | value |\n|---|---|\n| ~~old~~ | next |";
    const ctx = await setup(source);
    try {
      const lines = source.split("\n");
      ctx.search.startInput();
      ctx.search.appendChar("next");
      expect(ctx.search.confirm(lines)).toBe(true);
      expect(ctx.search.matches.map((m) => m.line)).toEqual([0, 2, 6]);
      expect(ctx.search.matches[0]?.col).toBe(8);
      expect(ctx.search.matches[1]?.col).toBe(4);
      await ctx.renderOnce();
      const hits = () =>
        ctx
          .captureSpans()
          .lines.flatMap((line) => line.spans.filter((s) => s.text === "next" && s.bg.a === 1));
      expect(hits()).toHaveLength(3);
      ctx.search.firstMatchFrom(6);
      ctx.markdown.setRenderNode(createReaderRenderer(TEST_COLORS, undefined, 20));
      ctx.search.refresh(lines);
      await ctx.renderOnce();
      expect(ctx.search.currentMatch?.line).toBe(6);
      expect(ctx.search.currentMatch?.label).toBe(1);
      expect(ctx.search.currentMatch?.col).toBe("value: ".length);
      expect(hits()).toHaveLength(3);
      ctx.search.startInput();
      ctx.search.appendChar("value");
      ctx.search.confirm(lines);
      expect(ctx.search.matchCount).toBe(1);
    } finally {
      ctx.renderer.destroy();
    }
  });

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
      ctx.cursor.reset(3);
      ctx.cursor.setCursor(2);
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

  it("restores a hidden sidebar before dispatching keys to it", async () => {
    const ctx = await setup("First\n\nSecond");
    try {
      const { renderer, mockInput, contentOptions } = ctx;
      const entries = ["first.md", "second.md"].map((relativePath) => ({
        relativePath,
        path: "/docs/" + relativePath,
        depth: 0,
      }));
      let opened = "";
      const sidebar = createSidebar(
        renderer,
        { rootDir: "/docs", entries },
        TEST_COLORS,
        (path) => {
          opened = path;
        },
      );
      const focusManager = createFocusManager();
      const toggles: boolean[] = [];
      renderer.root.flexDirection = "row";
      renderer.root.add(sidebar.sidebarBox);
      setupPaneKeyboardHandler({
        renderer,
        sidebar,
        contentOptions,
        focusManager,
        sidebarSearch: sidebar.search,
        onSidebarToggle: (visible) => toggles.push(visible),
      });
      await ctx.renderOnce();
      const width = ctx.scrollBox.width;
      mockInput.pressKey("\\");
      await ctx.renderOnce();
      expect(ctx.scrollBox.width).toBeGreaterThan(width);
      mockInput.pressTab();
      await ctx.renderOnce();
      expect(ctx.captureCharFrame()).toContain("› DOCS");
      expect(ctx.scrollBox.width).toBe(width);
      mockInput.pressKey("j");
      mockInput.pressEnter();
      expect(opened).toBe("/docs/second.md");
      expect(focusManager.activePane).toBe("content");
      expect(ctx.cursor.mode).toBe("reading");
      mockInput.pressTab();
      mockInput.pressKey("\\");
      expect(focusManager.activePane).toBe("content");
      expect(toggles).toEqual([false, true, false]);
    } finally {
      ctx.renderer.destroy();
    }
  });

  it("reveals the starting file below the fold on initial layout", async () => {
    const ctx = await createTestRenderer({ width: 36, height: 8 });
    try {
      const entries = Array.from({ length: 30 }, (_, i) => ({
        relativePath: `page-${i}.md`,
        path: `/docs/page-${i}.md`,
        depth: 0,
      }));
      const tree = { rootDir: "/docs", entries };
      const sidebar = createSidebar(ctx.renderer, tree, TEST_COLORS, () => {});
      ctx.renderer.root.flexDirection = "row";
      sidebar.highlightEntry("/docs/page-25.md");
      ctx.renderer.root.add(sidebar.sidebarBox);
      await ctx.renderOnce();
      const frame = ctx.captureSpans();
      const selected = findRowContaining(frame, "page-25.md");
      expect(selected).toBeGreaterThan(1);
      expect(rowBg(frame, selected)).not.toBe(rowBg(frame, selected - 1));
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

  it("paints nested code and its interaction tints without coloring the quote rail", async () => {
    const source = "~~~\nouter\n~~~\n\n- list\n\n  ~~~\n  nested\n  ~~~\n\n> ~~~\n> quoted\n> ~~~";
    const ctx = await setup(source);
    try {
      const bg = (word: string) => {
        const frame = ctx.captureSpans();
        const row = frame.lines[findRowContaining(frame, word)];
        return row?.spans.find((s) => s.text.includes(word))?.bg.toInts();
      };
      const code = bg("outer");
      expect(code?.[3]).toBe(255);
      expect(bg("nested")).toEqual(code);
      expect(bg("quoted")).toEqual(code);
      expect(bg("list")?.[3]).toBe(0);
      expect(bg("│")?.[3]).toBe(0);

      ctx.cursor.setCursor(1);
      await ctx.renderOnce();
      const cursor = bg("outer");
      expect(cursor).not.toEqual(code);
      ctx.cursor.setCursor(11);
      await ctx.renderOnce();
      expect(bg("quoted")).toEqual(cursor);
      ctx.cursor.enterVisual();
      ctx.cursor.setCursor(1);
      await ctx.renderOnce();
      expect(bg("nested")).toEqual(bg("outer"));
      expect(bg("quoted")).toEqual(bg("outer"));
      expect(bg("quoted")).not.toEqual(bg("list"));
      expect(bg("quoted")).not.toEqual(cursor);

      ctx.cursor.dismiss();
      const next = "> ~~~\n> replacement\n> ~~~\n\nplain";
      ctx.reloadContent(parseDocument(next), next.split("\n"));
      await ctx.renderOnce();
      expect(bg("replacement")).toEqual(code);
      expect(bg("plain")?.[3]).toBe(0);
    } finally {
      ctx.renderer.destroy();
    }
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

    // Reveal the title, then move past the opening fence to the import.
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
