import { expect, test } from "bun:test";
import { parseDocument } from "../../markdown.js";
import { layoutDocument } from "../../render/document.js";
import { createSpecRenderer } from "../../rendering/index.js";
import { specsToAnsi } from "../../render/ansi.js";
import { TEST_COLORS } from "../helpers/render-harness.js";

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
