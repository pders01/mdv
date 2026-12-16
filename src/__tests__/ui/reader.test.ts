import { expect, test } from "bun:test";
import { TextAttributes } from "@opentui/core";
import { createTestRenderer } from "@opentui/core/testing";
import { measureBlockLine } from "../../render/measure-block.js";
import { parseDocument } from "../../markdown.js";
import { createReaderRenderer, PROSE_COLUMNS } from "../../rendering/reader.js";
import { createMainContainer } from "../../ui/container.js";
import { MdvMarkdownRenderable } from "../../ui/markdown.js";
import { TEST_COLORS as colors } from "../helpers/render-harness.js";

test("the terminal owns prose color while code still follows the chosen theme", async () => {
  const ctx = await createTestRenderer({ width: 90, height: 45 });
  try {
    const source = [
      "[hidden]: https://example.org",
      "# Title",
      "## Section",
      "Plain **bold** *em* [link](https://site.test) `inline` ~~old~~",
      "> [!TIP]\n> advice",
      "~~~\ncode\n~~~",
    ].join("\n\n");
    const md = new MdvMarkdownRenderable(ctx.renderer, {
      document: parseDocument(source),
      renderNode: createReaderRenderer(colors, undefined, 88),
    });
    ctx.renderer.root.add(md);
    for (const fg of ["#ff0000", "#00ff00"]) {
      md.setRenderNode(createReaderRenderer({ ...colors, fg }, undefined, 88));
      await ctx.renderOnce();
      const frame = ctx.captureSpans();
      const row = (word: string) =>
        frame.lines.findIndex((line) => line.spans.some((s) => s.text.trim() === word));
      expect(row("Title")).toBe(0);
      expect(row("Section")).toBe(3);
      expect(row("Plain")).toBe(5);
      const spans = frame.lines.flatMap((line) => line.spans);
      const span = (text: string) => spans.find((s) => s.text.trim() === text);
      expect(span("Title")?.attributes).toBe(TextAttributes.BOLD | TextAttributes.UNDERLINE);
      expect(span("Section")?.attributes).toBe(TextAttributes.BOLD);
      for (const word of ["Title", "Section", "Plain", "bold", "em", "advice"]) {
        expect(span(word)?.fg.intent).toBe("default");
      }
      expect(span("Plain")?.bg.a).toBe(0);
      expect(span("old")?.attributes).toBe(TextAttributes.STRIKETHROUGH);
      expect(span("link")?.attributes).toBe(TextAttributes.UNDERLINE);
      for (const word of ["link", "inline", "☀ Tip", "│"]) {
        expect(span(word)?.fg.intent).toBe("indexed");
      }
      expect(span("code")?.fg.intent).toBe("rgb");
      expect(span("code")?.fg.r).toBe(fg === "#ff0000" ? 1 : 0);
    }
  } finally {
    ctx.renderer.destroy();
  }
});

test("source lines track nested blocks after wrapping and reflow", async () => {
  const source = [
    "- lead " + "wrapped ".repeat(11),
    "",
    "  - [x] done",
    "",
    "  > quoted",
    "  >",
    "  > | Key | Value |",
    "  > | --- | --- |",
    "  > | apple | pear |",
    "",
    "  ~~~",
    "  codeLine",
    "  ~~~",
    "",
    "  tail",
    "- sibling",
  ].join("\n");
  const ctx = await createTestRenderer({ width: 90, height: 50 });
  try {
    const view = (width: number) => createReaderRenderer(colors, undefined, width);
    const md = new MdvMarkdownRenderable(ctx.renderer, {
      document: parseDocument(source),
      renderNode: view(90),
    });
    ctx.renderer.root.add(md);
    for (const width of [90, 42, 90]) {
      ctx.resize(width, 50);
      md.setRenderNode(view(width));
      await ctx.renderOnce();
      await ctx.renderOnce();
      const state = md.blockStates[0];
      if (!state) throw Error("missing list");
      const lines = ctx.captureCharFrame().split("\n");
      for (const [line, word] of [
        [0, "lead"],
        [2, "done"],
        [4, "quoted"],
        [6, "Key"],
        [8, "apple"],
        [11, "codeLine"],
        [14, "tail"],
        [15, "sibling"],
      ] as const) {
        const row = measureBlockLine(state, line);
        expect(lines[row.y], `source line ${line} at width ${width}`).toContain(word);
      }
    }
  } finally {
    ctx.renderer.destroy();
  }
});

test("prose wraps independently of wide blocks and cursor geometry survives reflow", async () => {
  const prose = "A paragraph to read. ".repeat(6);
  const code = "x".repeat(98);
  const art = "─".repeat(99);
  const source = [
    prose,
    "---",
    "> " + prose,
    "- " + prose,
    "~~~\n" + code + "\n~~~",
    "~~~mermaid\nflowchart TD\n~~~",
    "| first | second |\n|---|---|\n| " + "a".repeat(47) + " | " + "b".repeat(48) + " |",
    "Last paragraph",
  ].join("\n\n");
  const ctx = await createTestRenderer({ width: 130, height: 70 });
  try {
    const { container, scrollBox, setupHighlighting } = createMainContainer(
      ctx.renderer,
      source.split("\n"),
    );
    const document = parseDocument(source);
    const view = (width: number) =>
      createReaderRenderer(
        colors,
        undefined,
        width - 2,
        width > 110 ? new Map([["flowchart TD", art]]) : undefined,
      );
    const md = new MdvMarkdownRenderable(ctx.renderer, { document, renderNode: view(130) });
    scrollBox.add(md);
    ctx.renderer.root.add(container);
    const { getLinePosition } = setupHighlighting(
      () => ({
        mode: "cursor",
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
      md,
    );

    for (const width of [130, 54, 130]) {
      ctx.resize(width, 70);
      md.setRenderNode(view(width));
      await ctx.renderOnce();
      await ctx.renderOnce();
      const pane = width - 2;
      expect(md.document).toBe(document);
      expect(md.blockStates.map(({ renderable }) => renderable.x)).toEqual(Array(8).fill(1));
      const measure = Math.min(PROSE_COLUMNS, pane);
      expect(md.blockStates.map(({ renderable }) => renderable.width)).toEqual([
        measure,
        measure,
        measure,
        measure,
        pane,
        pane,
        pane,
        measure,
      ]);
      const [paragraph, rule] = md.blockStates;
      expect(rule?.renderable.height).toBe(1);
      expect(paragraph?.renderable.height).toBe(width === 130 ? 2 : 3);
      const pos = getLinePosition(0);
      if (!pos) throw new Error("Missing first line");
      expect(paragraph?.renderable.height).toBe(pos.height);
      const frame = ctx.captureSpans();
      const tint = (y: number) =>
        frame.lines[y]?.spans.find((s) => s.text.includes("paragraph"))?.bg.a;
      expect(tint(pos.y)).toBe(1);
      expect(tint(pos.y + pos.height - 1)).toBe(1);
      const text = ctx.captureCharFrame();
      if (width === 130) {
        expect(text).toContain(code);
        expect(text).toContain(art);
        expect(text).toContain("b".repeat(48));
      } else {
        expect(text).toContain("flowchart TD");
      }
    }
  } finally {
    ctx.renderer.destroy();
  }
});
