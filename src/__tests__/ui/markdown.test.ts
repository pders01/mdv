import { describe, expect, test } from "bun:test";
import { TextAttributes } from "@opentui/core";
import { createTestRenderer } from "@opentui/core/testing";
import { createSpecRenderer } from "../../rendering/index.js";
import { TEST_COLORS } from "../helpers/render-harness.js";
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
          content: "plain **bold** *italic* ***both***",
          renderNode: createSpecRenderer(TEST_COLORS, undefined, 48),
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

  test("rebuild replaces and destroys existing renderable children", async () => {
    const { renderer } = await createTestRenderer({ width: 80, height: 24 });
    const markdown = new MdvMarkdownRenderable(renderer, {
      content: "# Heading\n\nParagraph",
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
