import { test, expect } from "bun:test";
import { parseDocument } from "../../markdown.js";
import { plain } from "../helpers/render-harness.js";

function table(source: string) {
  const node = parseDocument(source).tree.children[0];
  if (node?.type !== "table") throw Error("Expected table");
  return node;
}

const source = "| Name | Age |\n| ---- | --- |\n| John | 25 |\n| Jane | 30 |";
test("simple table", () => {
  const rows = table(source).children;
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row.children).toHaveLength(2);
});
test("header text", () => expect(plain(source)).toMatch(/^\| Name +\| Age +\|/));
test("records in source order", () =>
  expect(plain(source)).toMatch(/John +\| 25 +\|\n\| Jane +\| 30/));
test("column alignment", () =>
  expect(
    table("| Left | Center | Right |\n| :--- | :----: | ----: |\n| L | C | R |").align,
  ).toEqual(["left", "center", "right"]));
test("empty cells retain their column", () => {
  const rows = table("| Col1 | Col2 |\n| ---- | ---- |\n| Data | |\n| | More |").children;
  expect(rows.map((row) => row.children.map((c) => c.children.length))).toEqual([
    [1, 1],
    [1, 0],
    [0, 1],
  ]);
});
test("inline formatting is parsed but markers stay hidden", () => {
  const md = "| Feature | Status |\n|---|---|\n| **Bold** | Done |\n| *Italic* | WIP |";
  const rows = table(md).children.slice(1);
  expect(rows.map((r) => r.children[0]?.children[0]?.type)).toEqual(["strong", "emphasis"]);
  expect(plain(md)).not.toContain("*");
});
