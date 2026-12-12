import { expect, test } from "bun:test";
import { createTestRenderer } from "@opentui/core/testing";
import { parseDocument } from "../../markdown.js";
import { createReaderRenderer, PROSE_COLUMNS } from "../../rendering/reader.js";
import { createMainContainer } from "../../ui/container.js";
import { MdvMarkdownRenderable } from "../../ui/markdown.js";
import { TEST_COLORS as colors } from "../helpers/render-harness.js";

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
