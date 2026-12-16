import { expect, test } from "bun:test";
import { parseDocument } from "../../markdown.js";
import { layoutDocument } from "../../render/document.js";
import { createSpecRenderer } from "../../rendering/index.js";
import { specsToAnsi } from "../../render/ansi.js";
import { TEST_COLORS } from "../helpers/render-harness.js";

test("definition list spans cover merged terms and definitions without swallowing neighbors", () => {
  const source = "Before\n\nTerm\n: ~~removed~~\n\n~~Old~~\n: Current\n\nAfter";
  const document = parseDocument(source, "extended");
  const specs = layoutDocument(document, createSpecRenderer(TEST_COLORS, undefined, 80));
  expect(specs.map((s) => s.source)).toEqual([
    { start: 0, end: 0 },
    { start: 2, end: 6 },
    { start: 8, end: 8 },
  ]);
  expect(specs[1]).toMatchObject({ block: "deflist" });
  for (const dialect of ["gfm", "commonmark"] as const) {
    expect(parseDocument(source, dialect).tree.children.every((n) => n.type === "paragraph")).toBe(
      true,
    );
  }
});

test("converting alerts preserves markers and source positions for subsequent layouts", () => {
  const source = "> [!note]\n> Plain text\n\n> [!Tip]  \n> **Formatted** body\n\n> [!CAUTION]";
  const document = parseDocument(source, "extended");
  const original = structuredClone(document.tree);
  const convert = () => layoutDocument(document, createSpecRenderer(TEST_COLORS, undefined, 80));
  const first = convert();
  const output = specsToAnsi(first, { width: 80, color: false });
  for (const name of ["Note", "Tip", "Caution"]) expect(output).toContain(name);
  expect(output).not.toContain("[!");
  expect(output).toContain("Tip\n  │ Formatted body");
  expect(document.tree).toEqual(original);
  expect(convert()).toEqual(first);
});
