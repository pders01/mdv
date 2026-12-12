import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import { TEST_COLORS, renderSpecs, chunks, plain } from "../helpers/render-harness.js";

describe("terminal Spec layout", () => {
  test("renders empty string to empty blocks", () => {
    const blocks = renderSpecs("");
    expect(blocks.length).toBe(0);
  });

  test("renders single paragraph", () => {
    const blocks = renderSpecs("Hello world");
    expect(blocks.length).toBe(1);
    expect(at(blocks, 0).block).toBe("paragraph");
  });

  test("renders heading", () => {
    const blocks = renderSpecs("# Title");
    expect(blocks.length).toBe(1);
    expect(at(blocks, 0).block).toBe("heading");
    expect(plain("# Title")).toContain("Title");
  });

  test("heading level affects color", () => {
    const h1 = renderSpecs("# H1");
    const h2 = renderSpecs("## H2");
    const h3 = renderSpecs("### H3");

    expect(at(chunks(at(h1, 0)), 0).fg).toBe(TEST_COLORS.red);
    expect(at(chunks(at(h2, 0)), 0).fg).toBe(TEST_COLORS.orange);
    expect(at(chunks(at(h3, 0)), 0).fg).toBe(TEST_COLORS.yellow);
  });

  test("headings are bold", () => {
    const blocks = renderSpecs("## Heading");
    expect(at(chunks(at(blocks, 0)), 0).bold).toBe(true);
  });

  test("renders horizontal rule", () => {
    const blocks = renderSpecs("---");
    expect(blocks.length).toBe(1);
    expect(at(blocks, 0).block).toBe("hr");
    expect(at(chunks(at(blocks, 0)), 0).text).toContain("\u2500");
  });

  test("renders code block", () => {
    const blocks = renderSpecs("```\nconst x = 1;\n```");
    const codeBlocks = blocks.filter((b) => b.block === "code");
    expect(codeBlocks.length).toBe(1);
    expect(chunks(at(codeBlocks, 0))[0]?.text).toBe("const x = 1;");
  });

  test("renders multiple block types in order", () => {
    const markdown = `# Title

A paragraph.

* List item 1
* List item 2

> A quote

---`;
    const blocks = renderSpecs(markdown);
    const types = blocks.map((b) => b.block);

    expect(types).toEqual(["heading", "paragraph", "list", "blockquote", "hr"]);
  });

  test("preserves all text content in complex document", () => {
    const markdown = `# Main Title

First paragraph with **bold** and *italic*.

* Item alpha
* Item beta

| Col1 | Col2 |
| --- | --- |
| data1 | data2 |

> A wise quote

---

Last paragraph.`;

    const blocks = renderSpecs(markdown);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");

    expect(text).toContain("Main Title");
    expect(text).toContain("bold");
    expect(text).toContain("italic");
    expect(text).toContain("Item alpha");
    expect(text).toContain("Item beta");
    expect(text).toContain("Col1");
    expect(text).toContain("data1");
    expect(text).toContain("A wise quote");
    expect(text).toContain("Last paragraph");
  });

  test("code block without language produces plain text segments", () => {
    const blocks = renderSpecs("```\nplain code\n```");
    const codeBlock = blocks.find((b) => b.block === "code");
    expect(codeBlock).toBeDefined();
    if (codeBlock) {
      const allSegments = chunks(codeBlock);
      expect(allSegments.length).toBeGreaterThan(0);
      // All segments should use fg color since no highlighting
      for (const seg of allSegments) {
        expect(seg.fg).toBe(TEST_COLORS.fg);
      }
    }
  });

  test("link definitions are excluded", () => {
    const markdown = "[example]: http://example.com\n\nSome text.";
    const blocks = renderSpecs(markdown);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    // Link definitions should not appear in output
    expect(text).not.toContain("[example]:");
  });

  test("keeps content across runs of blank lines", () => {
    const blocks = renderSpecs("A\n\n\n\nB");
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("A");
    expect(text).toContain("B");
  });
});

describe("deterministic Specs", () => {
  test.each([
    ["Hello", "Hello\n"],
    ["* Item", "• Item\n"],
    ["**bold** *italic*", "bold italic\n"],
  ])("%s", (source, expected) => {
    expect(renderSpecs(source)).toEqual(renderSpecs(source));
    expect(plain(source)).toBe(expected);
  });
});

describe("chunks", () => {
  test("returns all segments from all blocks", () => {
    const blocks = renderSpecs("Hello\n\n* Item");
    const segments = blocks.flatMap(chunks);

    expect(segments.length).toBeGreaterThan(2);
    const allText = segments.map((s) => s.text).join("");
    expect(allText).toContain("Hello");
    expect(allText).toContain("Item");
  });
});

describe("HTML block rendering", () => {
  test("renders HTML table", () => {
    const markdown = "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>";
    const blocks = renderSpecs(markdown);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("A");
    expect(text).toContain("B");
    expect(text).toContain("1");
    expect(text).toContain("2");
  });

  test("renders HTML list", () => {
    const markdown = "<ul><li>Alpha</li><li>Beta</li></ul>";
    const blocks = renderSpecs(markdown);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("Alpha");
    expect(text).toContain("Beta");
  });

  test("renders HTML heading", () => {
    const markdown = "<h1>Big Title</h1>";
    const blocks = renderSpecs(markdown);
    expect(blocks.length).toBeGreaterThan(0);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("Big Title");
  });

  test("renders generic HTML block", () => {
    const markdown = "<div>Some content</div>";
    const blocks = renderSpecs(markdown);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("Some content");
  });
});
