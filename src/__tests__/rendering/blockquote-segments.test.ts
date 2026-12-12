import { describe, test, expect } from "bun:test";
import { TEST_COLORS, renderBox, chunks, plain, expectSegment } from "../helpers/render-harness.js";

describe("blockquote Specs", () => {
  test("margins and rail", () => {
    const spec = renderBox("> Hello world");
    expect(spec).toMatchObject({
      block: "blockquote",
      marginTop: 1,
      marginBottom: 1,
      paddingLeft: 2,
    });
    expect(spec.children).toHaveLength(1);
    expect(chunks(spec)[0]).toMatchObject({ text: "│ ", fg: TEST_COLORS.purple });
  });
  test("quoted text is gray and italic", () =>
    expectSegment(chunks(renderBox("> Hello world")), "Hello world", {
      fg: TEST_COLORS.gray,
      italic: true,
    }));
  test("nested quotes have their own rail", () =>
    expect(chunks(renderBox("> Outer\n> > Inner")).filter((c) => c.text === "│ ")).toHaveLength(2));
  test("inner emphasis is preserved", () =>
    expectSegment(chunks(renderBox("> Quote with **bold** text")), "bold", {
      bold: true,
      italic: true,
    }));
  test("blank lines retain the rail", () =>
    expect(plain("> One\n>\n> Two")).toBe("  │ One\n  │\n  │ Two\n"));
  test("link styling takes priority over quote color", () =>
    expectSegment(chunks(renderBox("> [example](url)")), "example", {
      fg: TEST_COLORS.link,
      italic: true,
    }));
});
