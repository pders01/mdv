import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import { parseDocument } from "../../markdown.js";
import { renderBox, chunks, expectSegment, TEST_COLORS } from "../helpers/render-harness.js";

function list(md: string) {
  const node = parseDocument(md).tree.children[0];
  if (node?.type !== "list") throw Error("expected list");
  return node;
}

describe("list parsing", () => {
  for (const [kind, md, ordered] of [
    ["unordered", "* Item 1\n* Item 2\n* Item 3", false],
    ["ordered", "1. First\n2. Second\n3. Third", true],
  ] as const) {
    test(kind, () => {
      const node = list(md);
      expect(node.ordered).toBe(ordered);
      expect(node.children).toHaveLength(3);
    });
  }
  test("nested unordered list", () => {
    const root = list("* Level 1\n    * Level 2\n        * Level 3");
    expect(root.children).toHaveLength(1);
    expect(at(root.children, 0).children.map((c) => c.type)).toEqual(["paragraph", "list"]);
  });
  test("mixed nested lists", () => {
    const root = list("1. Ordered parent\n    * Unordered child\n    * Another child");
    expect(root.ordered).toBe(true);
    expect(at(root.children, 0).children[1]).toMatchObject({ type: "list", ordered: false });
  });
  test("parses inline formatting", () => {
    const root = list("* Item with **bold**\n* Item with *italic*\n* Item with `code`");
    expect(
      root.children.map((item) => {
        const p = item.children[0];
        return p?.type === "paragraph" ? p.children.at(-1)?.type : null;
      }),
    ).toEqual(["strong", "emphasis", "inlineCode"]);
  });
  test("both link labels and destinations survive", () => {
    const spec = renderBox("* [Link text](http://example.com)\n* Another [link](http://test.com)");
    expect(spec.children).toHaveLength(2);
    expectSegment(chunks(spec), "Link text", { fg: TEST_COLORS.link });
    expectSegment(chunks(spec), "(http://test.com)", { fg: TEST_COLORS.gray });
  });
});

describe("nested list fixture parsing", () => {
  const nestedListFixture = `* Level 1 item A
    * Level 2 item A.1
    * Level 2 item A.2
        * Level 3 item A.2.1
        * Level 3 item A.2.2
    * Level 2 item A.3
* Level 1 item B
    * Level 2 item B.1`;

  test("parses all top-level items", () =>
    expect(list(nestedListFixture).children).toHaveLength(2));
  test("first item has three nested items", () => {
    const sub = at(list(nestedListFixture).children, 0).children.find((n) => n.type === "list");
    expect(sub?.children).toHaveLength(3);
  });
});
