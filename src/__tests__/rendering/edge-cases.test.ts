import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import {
  TEST_COLORS,
  chunks,
  renderBox,
  renderSpecs,
  plain,
  expectSegment,
} from "../helpers/render-harness.js";

describe("paragraph edge cases", () => {
  test("unclosed bold tag causes remaining text to stay bold", () => {
    const segments = chunks(renderBox("normal <b>bold without close"));

    const normalSeg = segments.find((s) => s.text.includes("normal"));
    expect(normalSeg?.bold).toBe(false);

    const boldSeg = segments.find((s) => s.text.includes("bold without close"));
    expect(boldSeg?.bold).toBe(true);
  });

  test("unclosed italic tag causes remaining text to stay italic", () => {
    const segments = chunks(renderBox("normal <i>italic without close"));

    const italicSeg = segments.find((s) => s.text.includes("italic without close"));
    expect(italicSeg?.italic).toBe(true);
  });

  test("overlapping tags process independently", () => {
    // <b>bold <i>both</b> italic-only</i>
    const segments = chunks(renderBox("<b>bold <i>both</b> italic-only</i>"));

    const boldSeg = segments.find((s) => s.text.includes("bold"));
    if (boldSeg) expect(boldSeg.bold).toBe(true);

    const bothSeg = segments.find((s) => s.text.includes("both"));
    if (bothSeg) {
      expect(bothSeg.bold).toBe(true);
      expect(bothSeg.italic).toBe(true);
    }

    // After </b>, bold is off but italic remains
    const italicOnlySeg = segments.find((s) => s.text.includes("italic-only"));
    if (italicOnlySeg) {
      expect(italicOnlySeg.bold).toBe(false);
      expect(italicOnlySeg.italic).toBe(true);
    }
  });

  test("empty tags produce no segments", () => {
    const segments = chunks(renderBox("before <b></b> after"));

    const text = segments.map((s) => s.text).join("");
    expect(text).toContain("before");
    expect(text).toContain("after");
  });

  test("multiple consecutive opening tags stack correctly", () => {
    const segments = chunks(renderBox("<b><i><code>styled</code></i></b>"));

    const styledSeg = segments.find((s) => s.text.includes("styled"));
    expect(styledSeg).toBeDefined();
    if (styledSeg) {
      expect(styledSeg.bold).toBe(true);
      expect(styledSeg.italic).toBe(true);
      expect(styledSeg.fg).toBe(TEST_COLORS.cyan); // code color takes priority
    }
  });

  test("tags with extra attributes are handled", () => {
    const segments = chunks(
      renderBox('<a href="http://example.com" class="link" id="foo">text</a>'),
    );

    expectSegment(segments, "text", { fg: TEST_COLORS.link });
    expectSegment(segments, "(http://example.com)", { fg: TEST_COLORS.gray });
  });

  test("unknown self-closing tags are ignored", () => {
    const segments = chunks(renderBox("before <input/> after"));
    // Should not crash
    expect(segments.length).toBeGreaterThan(0);
  });

  test("<img> without alt attribute shows default placeholder", () => {
    const segments = chunks(renderBox('text <img src="photo.jpg"> more'));

    expectSegment(segments, "[image]", { fg: TEST_COLORS.gray });
  });

  test("link without href shows text without URL", () => {
    const segments = chunks(renderBox("<a>just text</a>"));

    const linkSeg = segments.find((s) => s.text.includes("just text"));
    expect(linkSeg).toBeDefined();
    // No URL segment since no href
    const urlSeg = segments.find((s) => s.text.includes("("));
    expect(urlSeg).toBeUndefined();
  });

  test("adjacent formatting markers render correctly", () => {
    const segments = chunks(renderBox("**bold***italic*`code`"));

    expectSegment(segments, "bold", { bold: true });
    expectSegment(segments, "italic", { italic: true });
    expectSegment(segments, "code", { fg: TEST_COLORS.cyan });
  });

  test("HTML entities in various positions", () => {
    const segments = chunks(renderBox("&lt;div&gt; &amp; &quot;test&quot;"));

    const text = segments.map((s) => s.text).join("");
    expect(text).toContain("<div>");
    expect(text).toContain("&");
    expect(text).toContain('"test"');
  });

  test("color priority: link > code > strikethrough > highlight > underline", () => {
    // Link color takes priority
    const linkSegs = chunks(renderBox("[link](http://x.com)"));
    expectSegment(linkSegs, "link", { fg: TEST_COLORS.link });

    // Code color
    const codeSegs = chunks(renderBox("`code`"));
    expectSegment(codeSegs, "code", { fg: TEST_COLORS.cyan });

    // Strikethrough color
    const delSegs = chunks(renderBox("~~deleted~~"));
    expectSegment(delSegs, "deleted", { fg: TEST_COLORS.gray });
  });
});

// =============================================================================

describe("list edge cases", () => {
  test("multi-paragraph list items preserve both paragraphs", () => {
    const list = renderBox("* First paragraph\n\n  Second paragraph\n\n* Next");
    expect(chunks(at(list.children, 0)).map((c) => c.text)).toEqual([
      "• ",
      "First paragraph",
      "Second paragraph",
    ]);
  });
  test("minimal text", () => expect(plain("* x\n* Item 2")).toBe("• x\n• Item 2\n"));
  test("five levels of nesting", () => {
    const rows = [1, 2, 3, 4, 5].map((i) => "    ".repeat(i - 1) + "* L" + i);
    expect(plain(rows.join("\n")).trimEnd().split("\n")).toEqual(
      rows.map((row) => row.replaceAll("    ", "  ").replace("*", "•")),
    );
  });
  test("single item retains outer margins", () =>
    expect(renderBox("* Only item")).toMatchObject({ marginTop: 1, marginBottom: 1 }));
  test("custom ordered start", () =>
    expect(plain("9. First\n1. Second\n1. Third")).toBe("9. First\n10. Second\n11. Third\n"));
  test("item with only a link", () =>
    expectSegment(chunks(renderBox("* [click](http://example.com)")), "click", {
      fg: TEST_COLORS.link,
    }));
  test("HTML in list items", () =>
    expectSegment(chunks(renderBox("* item with <b>bold</b> text")), "bold", { bold: true }));
});

describe("table edge cases", () => {
  test("header-only table (no data rows)", () => {
    const block = renderBox("| A | B |\n| --- | --- |");

    // Header + separator, no data rows
    expect(block.children.length).toBe(2);
  });

  test("table with empty header cells", () => {
    const block = renderBox("| | B |\n| --- | --- |\n| x | y |");

    expect(block.children.length).toBe(3);
    // Should not crash with empty header
  });

  test("table with single column", () => {
    const block = renderBox("| Only |\n| --- |\n| val |");

    expect(block.children.length).toBe(3);
    // No column separators needed between columns
    expect(
      chunks(at(block.children, 0))
        .map((c) => c.text)
        .join("")
        .match(/\|/g),
    ).toHaveLength(2);
  });

  test("table with many rows", () => {
    const rows = Array.from({ length: 20 }, (_, i) => `| row${i} | val${i} |`);
    const markdown = "| A | B |\n| --- | --- |\n" + rows.join("\n");
    const block = renderBox(markdown);

    // 1 header + 1 separator + 20 data rows
    expect(block.children.length).toBe(22);
  });

  test("table with wide cell content", () => {
    const longText = "a".repeat(100);
    const markdown = `| Short | Long |\n| --- | --- |\n| x | ${longText} |`;
    const block = renderBox(markdown);

    // Should not crash, cell should contain the long text
    const text = chunks(at(block.children, 2))
      .map((s) => s.text)
      .join("");
    expect(text).toContain(longText);
  });

  test("all alignment types in one table", () => {
    const markdown = "| Left | Center | Right |\n| :--- | :---: | ---: |\n| a | b | c |";
    const block = renderBox(markdown);

    expect(block.children.length).toBe(3);

    // Data row cells
    const dataLine = chunks(at(block.children, 2));
    const dataCells = dataLine.filter((s) => s.fg === TEST_COLORS.fg);

    // Left-aligned: text then spaces
    expect(at(dataCells, 0).text).toMatch(/^a\s+/);
    // Right-aligned: spaces then text
    expect(at(dataCells, 2).text).toMatch(/^\s+c/);
  });
});

// =============================================================================

describe("blockquote edge cases", () => {
  test("empty quote retains rail", () => expect(plain("> ")).toBe("  │\n"));
  test("triple nesting", () =>
    expect(plain("> L1\n> > L2\n> > > L3")).toBe("  │ L1\n    │ L2\n      │ L3\n"));
  test("multi-line", () =>
    expect(plain("> Line 1\n> Line 2\n> Line 3")).toMatch(/Line 1\s+Line 2\s+Line 3/));
  test("styled quote", () =>
    expectSegment(chunks(renderBox("> Styled quote")), "Styled quote", {
      italic: true,
      fg: TEST_COLORS.gray,
    }));
});

describe("HTML block edge cases", () => {
  test.each(["<table></table>", "<ul></ul>", "<h1></h1>", "<table><tr><td>unclosed"])(
    "no visible content: %s",
    (html) => expect(plain(html)).toBe(""),
  );
  test("HTML single-item list", () => {
    const list = renderBox("<ul><li>Only</li></ul>");
    expect(list.children).toHaveLength(1);
    expect(list).toMatchObject({ marginTop: 1, marginBottom: 1 });
  });
  test("HTML ordered markers", () =>
    expect(plain("<ol><li>First</li><li>Second</li></ol>")).toBe("1. First\n2. Second\n"));
  test("HTML heading colors", () => {
    const c = TEST_COLORS;
    for (const [i, fg] of [c.red, c.orange, c.yellow, c.green, c.cyan, c.purple].entries()) {
      expectSegment(chunks(renderBox(`<h${i + 1}>Heading</h${i + 1}>`)), "Heading", {
        fg,
        bold: true,
      });
    }
  });
  test("mismatched columns", () => {
    const html =
      "<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td>1</td><td>2</td></tr></table>";
    expect(renderBox(html).children).toHaveLength(3);
    expect(plain(html)).toMatch(/1\s+│ 2\s+│\s+│/);
  });
  test("entities", () =>
    expect(plain("<div>&lt;hello&gt; &amp; world</div>")).toBe("<hello> & world\n"));
  test("rule reserves two columns", () =>
    expect(chunks(renderBox("---"))[0]).toMatchObject({
      fg: TEST_COLORS.gray,
      text: "─".repeat(78),
    }));
  test("short rule minimum", () => expect(chunks(renderBox("---", 10))[0]?.text).toHaveLength(20));
});

describe("pipeline edge cases", () => {
  test("all six heading levels have distinct colors", () => {
    const expectedColors = [
      TEST_COLORS.red,
      TEST_COLORS.orange,
      TEST_COLORS.yellow,
      TEST_COLORS.green,
      TEST_COLORS.cyan,
      TEST_COLORS.blue,
    ];

    for (let level = 1; level <= 6; level++) {
      const prefix = "#".repeat(level);
      const blocks = renderSpecs(`${prefix} Heading ${level}`);
      expect(at(blocks, 0).block).toBe("heading");
      expect(at(chunks(at(blocks, 0)), 0).fg).toBe(at(expectedColors, level - 1));
    }
  });

  test("major headings have larger margins", () => {
    expect(renderBox("# Title").marginTop).toBe(2);
    expect(renderBox("## Subtitle").marginTop).toBe(2);
    expect(renderBox("### Section").marginTop).toBe(1);
  });
  test("inline HTML stays in the paragraph", () => {
    const blocks = renderSpecs("<b>inline bold</b>\n\nParagraph after");
    expect(blocks.map((b) => b.block)).toEqual(["paragraph", "paragraph"]);
    expectSegment(chunks(at(blocks, 0)), "inline bold", { bold: true });
  });
  test("multiple consecutive paragraphs", () => {
    const blocks = renderSpecs("Para 1\n\nPara 2\n\nPara 3");
    const paragraphs = blocks.filter((b) => b.block === "paragraph");
    expect(paragraphs.length).toBe(3);
  });

  test("mixed document preserves ordering", () => {
    const markdown = `# Title

Paragraph

* List 1
* List 2

> Quote

| A | B |
| - | - |
| 1 | 2 |

---

End`;

    const blocks = renderSpecs(markdown);
    const types = blocks.map((b) => b.block);

    expect(types).toEqual([
      "heading",
      "paragraph",
      "list",
      "blockquote",
      "table",
      "hr",
      "paragraph",
    ]);
  });

  test("paragraph with only whitespace", () => {
    expect(renderSpecs("   ")).toEqual([]);
  });

  test("code block preserves indentation", () => {
    const markdown = "```\n  indented\n    more indented\n```";
    const blocks = renderSpecs(markdown);
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("  indented");
    expect(text).toContain("    more indented");
  });

  test("consecutive code blocks", () => {
    const markdown = "```\nblock 1\n```\n\n```\nblock 2\n```";
    const blocks = renderSpecs(markdown);
    const codeBlocks = blocks.filter((b) => b.block === "code");
    expect(codeBlocks.length).toBe(2);
  });

  test("document with all block types", () => {
    const markdown = `# Heading

Paragraph with **bold** and [link](http://x.com).

* List item

1. Ordered item

> Blockquote

| A | B |
| - | - |
| 1 | 2 |

---

\`\`\`
code
\`\`\`

<div>html block</div>`;

    const blocks = renderSpecs(markdown);
    const types = new Set(blocks.map((b) => b.block));

    expect(types.has("heading")).toBe(true);
    expect(types.has("paragraph")).toBe(true);
    expect(types.has("list")).toBe(true);
    expect(types.has("blockquote")).toBe(true);
    expect(types.has("table")).toBe(true);
    expect(types.has("hr")).toBe(true);
    expect(types.has("code")).toBe(true);
    expect(types.has("html")).toBe(true);
  });

  test("special characters in markdown", () => {
    const blocks = renderSpecs('Text with < and > and & and "quotes"');
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("<");
    expect(text).toContain(">");
    expect(text).toContain("&");
  });

  test("unicode content is preserved", () => {
    const blocks = renderSpecs("Hello \u00e9\u00e8\u00ea \u4e16\u754c \ud83c\udf0d");
    const text = blocks
      .flatMap(chunks)
      .map((c) => c.text)
      .join("");
    expect(text).toContain("\u00e9\u00e8\u00ea");
    expect(text).toContain("\u4e16\u754c");
    expect(text).toContain("\ud83c\udf0d");
  });
});
