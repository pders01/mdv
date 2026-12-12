import { expect, test } from "bun:test";
import { parseDocument } from "../../markdown.js";
import { documentBlocks } from "../../util/mdast-to-marked.js";

test("converting alerts preserves markers and source positions for subsequent layouts", () => {
  const source = "> [!NOTE]\n> Plain text\n\n> [!TIP]\n> **Formatted** body\n\n> [!CAUTION]";
  const tree = parseDocument(source, "extended");
  const original = structuredClone(tree);
  const convert = () => [...documentBlocks(tree, source, "extended")];
  const first = convert();
  expect(first).toMatchObject([
    { token: { alertKind: "note" } },
    { token: { alertKind: "tip" } },
    { token: { alertKind: "caution" } },
  ]);
  expect(tree).toEqual(original);
  expect(convert()).toEqual(first);
});
