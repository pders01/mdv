import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import {
  TEST_COLORS,
  expectSegment,
  chunks,
  renderBox,
  renderSpecs,
} from "../helpers/render-harness.js";

describe("paragraph inline styles", () => {
  test("returns segments for plain text", () => {
    const segments = chunks(renderBox("Hello world"));

    expect(segments.length).toBeGreaterThan(0);
    const text = segments.map((s) => s.text).join("");
    expect(text).toContain("Hello world");
  });

  test("empty markup yields no visible paragraph", () => {
    expect(renderSpecs(" ")).toEqual([]);
  });

  test("renders bold text with bold flag", () => {
    const segments = chunks(renderBox("normal **bold** normal"));

    expectSegment(segments, "bold", { bold: true, italic: false });
  });

  test("renders italic text with italic flag", () => {
    const segments = chunks(renderBox("normal *italic* normal"));

    expectSegment(segments, "italic", { italic: true, bold: false });
  });

  test("renders inline code with cyan color", () => {
    const segments = chunks(renderBox("use `console.log`"));

    expectSegment(segments, "console.log", { fg: TEST_COLORS.cyan });
  });

  test("renders link text with link color", () => {
    const segments = chunks(renderBox("[click here](http://example.com)"));

    expectSegment(segments, "click here", { fg: TEST_COLORS.link });
    // URL in parentheses
    expectSegment(segments, "(http://example.com)", { fg: TEST_COLORS.gray });
  });

  test("renders strikethrough with gray color", () => {
    const segments = chunks(renderBox("~~deleted~~"));

    expectSegment(segments, "deleted", { fg: TEST_COLORS.gray });
  });

  test("renders codespan inside strong as bold cyan", () => {
    // Walk into strong so code keeps its style without exposing backticks.
    const segments = chunks(renderBox("**no `foo` in v1**"));
    const text = segments.map((s) => s.text).join("");
    expect(text).not.toContain("`");
    expectSegment(segments, "foo", { bold: true, fg: TEST_COLORS.cyan });
    expectSegment(segments, "no ", { bold: true });
  });

  test("renders strong inside em as bold italic", () => {
    const segments = chunks(renderBox("*very **strong** emphasis*"));
    expectSegment(segments, "strong", { bold: true, italic: true });
  });

  test("preserves codespan color inside strikethrough", () => {
    // Content semantics (code) win over decoration semantics (strike).
    const segments = chunks(renderBox("~~deprecated `oldFunc` call~~"));
    expectSegment(segments, "oldFunc", { fg: TEST_COLORS.cyan });
    expectSegment(segments, "deprecated ", { fg: TEST_COLORS.gray });
  });

  test("handles escape sequences", () => {
    const segments = chunks(renderBox("test \\* escaped"));

    const text = segments.map((s) => s.text).join("");
    expect(text).toContain("*");
  });

  describe("inline HTML", () => {
    test("renders <b> as bold", () => {
      const segments = chunks(renderBox("normal <b>bold</b> normal"));

      expectSegment(segments, "bold", { bold: true });
    });

    test("renders <i> as italic", () => {
      const segments = chunks(renderBox("normal <i>italic</i> normal"));

      expectSegment(segments, "italic", { italic: true });
    });

    test("renders <code> with cyan color", () => {
      const segments = chunks(renderBox("use <code>console.log</code>"));

      expectSegment(segments, "console.log", { fg: TEST_COLORS.cyan });
    });

    test("renders <a> with link color and URL", () => {
      const segments = chunks(renderBox('<a href="http://example.com">click</a>'));

      expectSegment(segments, "click", { fg: TEST_COLORS.link });
      expectSegment(segments, "(http://example.com)", { fg: TEST_COLORS.gray });
    });

    test("renders <sub> as subscript Unicode", () => {
      const segments = chunks(renderBox("H<sub>2</sub>O"));

      const text = segments.map((s) => s.text).join("");
      expect(text).toContain("\u2082"); // subscript 2
    });

    test("renders <sup> as superscript Unicode", () => {
      const segments = chunks(renderBox("x<sup>2</sup>"));

      const text = segments.map((s) => s.text).join("");
      expect(text).toContain("\u00B2"); // superscript 2
    });

    test("renders <mark> with yellow color", () => {
      const segments = chunks(renderBox("normal <mark>highlighted</mark> normal"));

      expectSegment(segments, "highlighted", { fg: TEST_COLORS.yellow });
    });

    test("renders <kbd> with cyan color", () => {
      const segments = chunks(renderBox("Press <kbd>Ctrl+C</kbd>"));

      expectSegment(segments, "Ctrl+C", { fg: TEST_COLORS.cyan });
    });

    test("renders <br> as newline", () => {
      const segments = chunks(renderBox("line 1<br>line 2"));

      expectSegment(segments, "\n");
    });

    test("renders <img> with alt text", () => {
      const segments = chunks(renderBox('text <img src="photo.jpg" alt="My photo"> more'));

      expectSegment(segments, "[My photo]", { fg: TEST_COLORS.gray });
    });

    test("renders nested bold+italic HTML", () => {
      const segments = chunks(renderBox("<b>bold <i>bold-italic</i></b>"));

      // The bold-italic text should have both flags
      const biSegment = segments.find((s) => s.text.includes("bold-italic"));
      expect(biSegment).toBeDefined();
      if (biSegment) {
        expect(biSegment.bold).toBe(true);
        expect(biSegment.italic).toBe(true);
      }
    });

    test("renders <del>/<s>/<strike> with gray color", () => {
      const segments = chunks(renderBox("normal <del>deleted</del> normal"));

      expectSegment(segments, "deleted", { fg: TEST_COLORS.gray });
    });

    test("renders <u>/<ins> with green color", () => {
      const segments = chunks(renderBox("normal <u>underlined</u> normal"));

      expectSegment(segments, "underlined", { fg: TEST_COLORS.green });
    });
  });

  test("decodes HTML entities", () => {
    const segments = chunks(renderBox("a &lt; b &amp; c &gt; d"));

    const text = segments.map((s) => s.text).join("");
    expect(text).toContain("<");
    expect(text).toContain("&");
    expect(text).toContain(">");
  });
});

describe("paragraph via full pipeline", () => {
  test("renders paragraph block with correct type", () => {
    const blocks = renderSpecs("Hello world");
    expect(blocks.length).toBeGreaterThan(0);
    expect(at(blocks, 0).block).toBe("paragraph");
  });

  test("paragraph has marginBottom of 1", () => {
    const blocks = renderSpecs("Hello world");
    expect(at(blocks, 0).marginBottom).toBe(1);
  });
});
