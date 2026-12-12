import { describe, expect, test } from "bun:test";
import { TextAttributes } from "@opentui/core";
import { createTestRenderer } from "@opentui/core/testing";
import { layoutDocument } from "../../render/document.js";
import { createReaderRenderer } from "../../rendering/reader.js";
import { TEST_COLORS } from "../helpers/render-harness.js";
import { parseDocument } from "../../markdown.js";
import type { MdvRenderNode } from "../../ui/markdown.js";
import { MdvMarkdownRenderable } from "../../ui/markdown.js";

const renderNode: MdvRenderNode = () => ({
  kind: "text",
  chunks: [{ text: "block" }],
  source: null,
});

describe("MdvMarkdownRenderable", () => {
  test("paints emphasis and strong text, including nested styles", async () => {
    const { renderer, renderOnce, captureSpans } = await createTestRenderer({
      width: 48,
      height: 6,
    });
    try {
      renderer.root.add(
        new MdvMarkdownRenderable(renderer, {
          document: parseDocument("plain **bold** *italic* ***both***"),
          renderNode: createReaderRenderer(TEST_COLORS, undefined, 48),
        }),
      );
      await renderOnce();
      const spans = captureSpans().lines.flatMap((line) => line.spans);
      const attributes = (word: string) => spans.find((s) => s.text.trim() === word)?.attributes;
      expect(attributes("plain")).toBe(0);
      expect(attributes("bold")).toBe(TextAttributes.BOLD);
      expect(attributes("italic")).toBe(TextAttributes.ITALIC);
      expect(attributes("both")).toBe(TextAttributes.BOLD | TextAttributes.ITALIC);
    } finally {
      renderer.destroy();
    }
  });

  test("reflows the displayed document and replaces it on a dialect change", async () => {
    const { renderer } = await createTestRenderer({ width: 100, height: 24 });
    try {
      const source = [
        "---",
        "title: Test",
        "---",
        "",
        "> [!TIP]",
        "> **Keep** this marker",
        "",
        "| First column | Second column |",
        "| --- | --- |",
        "| a | b |",
        "",
        "```mermaid",
        "A --> B",
        "```",
      ].join("\n");
      const document = parseDocument(source);
      const diagrams = new Map<string, string>();
      const view = (width: number) => createReaderRenderer(TEST_COLORS, undefined, width, diagrams);
      const markdown = new MdvMarkdownRenderable(renderer, { document, renderNode: view(100) });
      renderer.root.add(markdown);
      const specs = () => markdown.blockStates.map((block) => block.spec);
      const wide = specs();
      expect(wide[0]?.source).toEqual({ start: 4, end: 5 });

      markdown.setRenderNode(view(18));
      expect(markdown.document).toBe(document);
      expect(specs()).not.toEqual(wide);
      expect(specs()).toEqual(layoutDocument(parseDocument(source), view(18)));

      // Diagram completion can change the view without changing the width.
      const narrow = specs();
      diagrams.set("A --> B", "diagram");
      markdown.setRenderNode(view(18));
      expect(markdown.document).toBe(document);
      expect(specs()).not.toEqual(narrow);
      expect(specs()).toEqual(layoutDocument(parseDocument(source), view(18)));

      diagrams.clear();
      markdown.setRenderNode(view(100));
      expect(specs()).toEqual(wide);
      const strict = parseDocument(source, "commonmark");
      markdown.document = strict;
      expect(markdown.document).toBe(strict);
      expect(specs()).not.toEqual(wide);
      expect(specs()).toEqual(layoutDocument(strict, view(100)));
    } finally {
      renderer.destroy();
    }
  });

  test("reflow and replacement release nested widgets, not just their parents", async () => {
    const { renderer, renderOnce } = await createTestRenderer({ width: 80, height: 24 });
    try {
      const doc = new MdvMarkdownRenderable(renderer, {
        document: parseDocument("- a\n  - **b**\n\n> quote"),
        renderNode: createReaderRenderer(TEST_COLORS, undefined, 80),
      });
      renderer.root.add(doc);
      await renderOnce();
      for (const change of [
        () => doc.setRenderNode(createReaderRenderer(TEST_COLORS, undefined, 40)),
        () => {
          doc.document = parseDocument("replacement");
        },
      ]) {
        const previous = [...doc.getChildren()];
        for (const widget of previous) previous.push(...widget.getChildren());
        expect(previous.length).toBeGreaterThan(doc.blockStates.length);
        change();
        await renderOnce();
        expect(previous.every((widget) => widget.isDestroyed)).toBe(true);
      }
    } finally {
      renderer.destroy();
    }
  });

  test("rebuild replaces and destroys existing renderable children", async () => {
    const { renderer } = await createTestRenderer({ width: 80, height: 24 });
    const markdown = new MdvMarkdownRenderable(renderer, {
      document: parseDocument("# Heading\n\nParagraph"),
      renderNode,
    });
    const previousChildren = markdown.blockStates.map((state) => state.renderable);

    expect(previousChildren).toHaveLength(2);
    expect(() => markdown.setRenderNode(renderNode)).not.toThrow();
    expect(markdown.getChildrenCount()).toBe(2);
    expect(previousChildren.every((child) => child.isDestroyed)).toBe(true);

    renderer.destroy();
  });
});
