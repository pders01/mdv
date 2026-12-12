import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import { TEST_COLORS, renderBox, chunks, plain, expectSegment } from "../helpers/render-harness.js";

describe("list layout", () => {
  const md = "* Alpha\n* Beta\n* Gamma";
  test("one marker per item", () => {
    const spec = renderBox(md);
    expect(spec.block).toBe("list");
    expect(spec.children).toHaveLength(3);
    for (const item of spec.children)
      expect(at(chunks(item), 0)).toMatchObject({ text: "• ", fg: TEST_COLORS.cyan });
  });
  test("ordered numbering", () =>
    expect(plain("1. First\n1. Second\n1. Third")).toBe("1. First\n2. Second\n3. Third\n"));
  test("only the list has outer margins", () => {
    const spec = renderBox(md);
    expect(spec.marginTop).toBe(1);
    expect(spec.marginBottom).toBe(1);
    for (const item of spec.children) {
      if (item.kind !== "box") throw Error("expected list item");
      expect(item.marginTop ?? 0).toBe(0);
      expect(item.marginBottom ?? 0).toBe(0);
    }
  });
  test("preserves all text in order", () => expect(plain(md)).toBe("• Alpha\n• Beta\n• Gamma\n"));
  test("two cells of indentation per nesting level", () => {
    expect(plain("* Level 1\n    * Level 2\n        * Level 3")).toBe(
      "• Level 1\n  • Level 2\n    • Level 3\n",
    );
  });
  test("mixed ordered and unordered", () => {
    expect(plain("1. Ordered\n    * Unordered child\n    * Another child")).toBe(
      "1. Ordered\n  • Unordered child\n  • Another child\n",
    );
  });
  test("preserves inline formatting", () => {
    const items = renderBox(
      "* Item with **bold**\n* Item with *italic*\n* Item with `code`",
    ).children;
    expectSegment(chunks(at(items, 0)), "bold", { bold: true });
    expectSegment(chunks(at(items, 1)), "italic", { italic: true });
    expectSegment(chunks(at(items, 2)), "code", { fg: TEST_COLORS.cyan });
  });
  test("keeps link styles and URL", () => {
    const spans = chunks(renderBox("* [Link text](http://example.com)"));
    expectSegment(spans, "Link text", { fg: TEST_COLORS.link, underline: true });
    expectSegment(spans, "(http://example.com)", { fg: TEST_COLORS.gray });
  });
  test("keeps plain text", () => expect(plain("* Hello world")).toBe("• Hello world\n"));
});
