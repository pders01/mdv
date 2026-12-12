import { describe, test, expect } from "bun:test";
import { parseDocument } from "../../markdown.js";
import { renderSpecs, renderBox, plain } from "../helpers/render-harness.js";

describe("blockquote rendering", () => {
  test("simple quote", () =>
    expect(plain("> This is a simple blockquote.")).toBe("  │ This is a simple blockquote.\n"));
  test("multi-line", () => expect(plain("> Line 1\n> Line 2")).toContain("Line 1\n    Line 2"));
  test("nested quotes retain both levels", () =>
    expect(plain("> Level 1\n> > Level 2")).toBe("  │ Level 1\n    │ Level 2\n"));
  test("formatting syntax is hidden", () =>
    expect(plain("> Text with **bold** and *italic*")).toContain("Text with bold and italic"));
  test("separate quotes remain separate", () => {
    const specs = renderSpecs("> Simple\n> continuation\n\n> Level 1\n>\n> > Level 2");
    expect(specs.map((s) => s.block)).toEqual(["blockquote", "blockquote"]);
  });
  test("quote maps to its original lines", () => {
    const md = "> Simple quote";
    expect(parseDocument(md).tree.children).toMatchObject([
      { type: "blockquote", children: [{ type: "paragraph" }] },
    ]);
    expect(renderBox(md).source).toEqual({ start: 0, end: 0 });
  });
});
