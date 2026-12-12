import { describe, test, expect } from "bun:test";
import { extractHtmlBlockContent } from "../../rendering/html.js";
import { parseDocument } from "../../markdown.js";
import { renderBox, chunks, plain, TEST_COLORS, expectSegment } from "../helpers/render-harness.js";

describe("extractHtmlBlockContent", () => {
  test("extracts text from simple tag", () => {
    const result = extractHtmlBlockContent("<p>Hello</p>");
    expect(result).toBe("Hello");
  });

  test("strips multiple tags", () => {
    const result = extractHtmlBlockContent("<div><p>Hello</p></div>");
    expect(result).toBe("Hello");
  });

  test("handles nested tags with content", () => {
    const result = extractHtmlBlockContent("<p><strong>Bold</strong> text</p>");
    expect(result).toBe("Bold text");
  });

  test("decodes HTML entities", () => {
    const result = extractHtmlBlockContent("<p>&lt;tag&gt;</p>");
    expect(result).toBe("<tag>");
  });

  test("handles empty content", () => {
    const result = extractHtmlBlockContent("<div></div>");
    expect(result).toBe("");
  });
});

describe("HTML blocks", () => {
  for (const [tag, source, kind] of [
    ["table", "<table><tr><th>Name</th></tr><tr><td>Foo</td></tr></table>", "html-table"],
    ["list", "<ul><li>Foo</li></ul>", "html"],
    ["heading", '<h1 id="title">Foo</h1>', "html"],
  ] as const) {
    test(tag, () => {
      expect(parseDocument(source).tree.children).toMatchObject([{ type: "html" }]);
      expect(renderBox(source).block).toBe(kind);
      expect(plain(source)).toContain("Foo");
    });
  }
});

describe("inline HTML", () => {
  for (const [tag, style] of [
    ["strong", { bold: true }],
    ["em", { italic: true }],
    ["code", { fg: TEST_COLORS.cyan }],
    ['a href="/page"', { fg: TEST_COLORS.link }],
  ] as const) {
    test(tag, () => {
      const md = `See <${tag}>inside</${tag.split(" ")[0]}> outside`;
      const paragraph = parseDocument(md).tree.children[0];
      if (paragraph?.type !== "paragraph") throw Error("missing paragraph");
      expect(paragraph.children.filter((n) => n.type === "html")).toHaveLength(2);
      const spans = chunks(renderBox(md));
      expectSegment(spans, "inside", style);
      expect(spans.find((c) => c.text.includes("outside"))).not.toMatchObject(style);
    });
  }
  test("subscript", () => expect(plain("H<sub>2</sub>O")).toBe("H₂O\n"));
  test("superscript", () => expect(plain("mc<sup>2</sup>")).toBe("mc²\n"));
  test("plain content", () => expect(plain("just text")).toBe("just text\n"));
});
