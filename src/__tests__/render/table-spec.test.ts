import { describe, it, expect } from "bun:test";
import { renderBox } from "../helpers/render-harness.js";
import type { Spec } from "../../render/spec.js";
import { calculateColumnWidths, padCell, truncateCell } from "../../rendering/table-utils.js";
describe("table-utils cell-width math", () => {
  it("calculateColumnWidths counts CJK as 2 cells per char", () => {
    // "中文" (2 cells × 2) = 4 wide; "abc" = 3 wide.
    const widths = calculateColumnWidths([["中文", "abc"]]);
    expect(widths).toEqual([4, 3]);
  });

  it("padCell uses cell width so CJK rows line up with ASCII rows", () => {
    expect(padCell("中文", 6)).toBe("中文  "); // 4 cells + 2 spaces = 6
    expect(padCell("abcd", 6)).toBe("abcd  "); // 4 cells + 2 spaces = 6
    expect(padCell("中文", 6, "right")).toBe("  中文");
    expect(padCell("中文", 6, "center")).toBe(" 中文 ");
  });

  it("truncateCell respects cell width when slicing", () => {
    // 6 cells, max 4 → "中" alone fits (2), can't add another wide char with the
    // ellipsis budget (need 1 for ellipsis, 1 remaining cell can't hold "文")
    expect(truncateCell("中文中", 4)).toBe("中…");
    expect(truncateCell("中文", 4)).toBe("中文"); // already fits
    expect(truncateCell("abcdef", 4)).toBe("abc…"); // ASCII unchanged
  });

  it("truncateCell handles maxWidth=1 (single cell) with a CJK char", () => {
    // 1-cell budget can't fit a 2-cell char — should return empty rather
    // than render a half-char that breaks the column layout.
    expect(truncateCell("中", 1)).toBe("");
    expect(truncateCell("a", 1)).toBe("a");
  });
});

describe("tableToSpec", () => {
  const source = "| Name | 描述 |\n|---|---|\n| short | 简短 |";

  it("emits a column-flex box with header + separator + one row per data line", () => {
    const spec = renderBox(source);
    expect(spec.kind).toBe("box");
    expect(spec.flexDirection).toBe("column");
    expect(spec.children).toHaveLength(3); // header, separator, 1 data row

    for (const child of spec.children) {
      expect(child.kind).toBe("text");
    }
  });

  it("uses labeled record rows at narrow widths", () => {
    const spec = renderBox(
      source.replace(
        "简短",
        "a detailed description that makes this table wider than sixty terminal columns",
      ),
      60,
    );
    const collectText = (node: Spec): string =>
      node.kind === "text"
        ? node.chunks.map((chunk) => chunk.text).join("")
        : node.children.map(collectText).join(" ");
    const rendered = collectText(spec);
    expect(rendered).toContain("Name: short");
    expect(rendered).toContain("描述: a detailed description");
    expect(rendered).not.toContain("| ");
    const record = spec.children[2]!;
    expect(record.kind).toBe("box");
    if (record.kind === "box") {
      expect(record.marginTop).toBe(0);
      expect(record.children).toHaveLength(2);
      expect(
        record.children.some(
          (child) => child.kind === "text" && child.chunks[0]?.text.includes("────"),
        ),
      ).toBe(false);
    }
  });

  it("keeps long headings in a header-only table", () => {
    const first = "Long first heading ".repeat(5).trim();
    const second = "Long second heading ".repeat(5).trim();
    const spec = renderBox(`| ${first} | ${second} |\n|---|---|`, 60);
    expect(spec.children).toHaveLength(2); // source header and delimiter
    const heading = spec.children[0]!;
    expect(heading.kind).toBe("box");
    if (heading.kind === "box") {
      expect(
        heading.children.map((node) => (node.kind === "text" ? node.chunks[0]?.text : "")),
      ).toEqual([first, second]);
    }
  });

  it("wraps a long single-column value without an ellipsis", () => {
    const value = "x".repeat(90);
    const spec = renderBox(`| Header |\n|---|\n| ${value} |`, 80);
    const record = spec.children[2]!;
    expect(record.kind).toBe("box");
    if (record.kind === "box") {
      const cell = record.children[0]!;
      expect(cell.kind).toBe("text");
      if (cell.kind === "text") {
        expect(cell.wrapMode).toBe("char");
        expect(cell.chunks.map((chunk) => chunk.text).join("")).toBe(`Header: ${value}`);
      }
    }
  });

  it("right-pads the header cell with spaces accounting for CJK width", () => {
    const spec = renderBox(source);
    const header = spec.children[0];
    if (header?.kind !== "text") throw Error("missing header row");
    // Header chunks: leftBorder, "Name" padded, innerSep, "描述" padded, rightBorder
    const cell2 = header.chunks[3]!.text;
    // "描述" is 4 cells; padded to colWidth + cellPadding(2). With 80-col
    // budget and natural widths 4+4=8, no shrinking needed. So colWidth=4
    // for "描述", paddedWidth=6. cell2 = "描述  " (4 cells + 2 spaces).
    expect(cell2).toBe("描述  ");
  });
});
