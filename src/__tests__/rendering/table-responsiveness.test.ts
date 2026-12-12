/**
 * Table responsiveness tests — exercises edge cases where table content
 * exceeds the available viewport width.
 */

import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import { readFileSync } from "fs";
import { join } from "path";
import { calculateColumnWidths } from "../../rendering/table-utils.js";
import { cellWidth } from "../../util/width.js";
import { parseDocument } from "../../markdown.js";
import { renderBox, chunks, plain } from "../helpers/render-harness.js";

const FIXTURES_DIR = join(import.meta.dir, "../fixtures/tables");

function loadFixture(name: string): string {
  return readFileSync(join(FIXTURES_DIR, name), "utf-8");
}

function fixtureRows(markdown: string) {
  const table = parseDocument(markdown).tree.children.find((n) => n.type === "table");
  if (!table) throw Error("missing table");
  return table.children.map((row) =>
    // These width fixtures contain plain text and bare URLs (link nodes).
    row.children.map((cell) =>
      markdown.slice(cell.position?.start.offset, cell.position?.end.offset).trim(),
    ),
  );
}

describe("table responsiveness — many columns", () => {
  const markdown = loadFixture("many-columns.md");

  test("renders all 10 columns", () => {
    const block = renderBox(markdown, 300);
    expect(block.children).toHaveLength(5); // header + separator + 3 rows
  });

  test("preserves all cell contents when the table exceeds an 80-column viewport", () => {
    const block = renderBox(markdown, 80);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toContain("Name:");
    expect(text).toContain("Alice");
    expect(text).not.toContain("\u2026");
  });

  test("uses key-value records when the table exceeds a 120-column viewport", () => {
    const block = renderBox(markdown, 120);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toContain("Email:");
    expect(text).toContain("Address:");
    expect(text).not.toContain("\u2026");
  });

  test("uses readable key-value records when squeezed to 60 columns", () => {
    const block = renderBox(markdown, 60);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toMatch(/ID:\s+1/);
    expect(text).toMatch(/Name:\s+Alice/);
    expect(text).not.toContain("\u2026");
  });
});

describe("table responsiveness — long content", () => {
  const markdown = loadFixture("long-content.md");

  test("preserves long cell contents rather than truncating at 80 columns", () => {
    const block = renderBox(markdown, 80);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toContain("without exposing client secrets");
    expect(text).toContain("Description:");
    expect(text).not.toContain("\u2026");
  });

  test("preserves short column content when possible at 120 cols", () => {
    const block = renderBox(markdown, 120);
    const text = chunks(block)
      .map((c) => c.text)
      .join("");
    // "Feature" header should survive — it's only 7 chars
    expect(text).toContain("Feature");
    for (const word of ["Complete", "Planned", "Status"]) expect(text).toContain(word);
  });

  test("shows labeled values rather than truncating at narrow widths", () => {
    const block = renderBox(markdown, 60);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toMatch(/Feature:\s+Authentication/);
    expect(text).toMatch(/Status:\s+Complete/);
    expect(text).not.toContain("\u2026");
  });
});

describe("table responsiveness — extreme column count (20)", () => {
  const markdown = loadFixture("extreme-columns.md");

  test("renders without error", () => {
    const block = renderBox(markdown, 80);
    const row = at(block.children, 2);
    expect(row.kind === "box" && row.children.length).toBe(20); // 20 labeled cells in one record
  });

  test("preserves natural column widths at wide viewports", () => {
    const allRows = fixtureRows(markdown);
    // At 200 cols, everything fits — natural widths are returned as-is
    const widths = calculateColumnWidths(allRows, 200);
    expect(widths.length).toBe(20);
    // All columns should match their natural width (max of header/data)
    for (let i = 0; i < 20; i++) {
      const natural = Math.max(...allRows.map((r) => (r[i] ?? "").length));
      expect(widths[i]).toBe(natural);
    }
  });

  test("record layout stays within the pane", () => {
    for (const line of plain(markdown).split("\n")) expect(cellWidth(line)).toBeLessThanOrEqual(80);
  });
});

describe("table responsiveness — mixed column widths", () => {
  const markdown = loadFixture("mixed-widths.md");

  test("proportionally allocates more space to wider columns", () => {
    const allRows = fixtureRows(markdown);
    const widths = calculateColumnWidths(allRows, 100);

    // Column 0 ("#") is narrow; columns 1 and 2 are wide
    // The "#" column should be smaller than the URL or Description column
    expect(at(widths, 0)).toBeLessThan(at(widths, 1));
    expect(at(widths, 0)).toBeLessThan(at(widths, 2));
  });

  test("no record is empty when switching to labeled rows", () => {
    const block = renderBox(markdown, 80);
    for (const row of block.children.slice(2)) {
      expect(
        chunks(row)
          .map((c) => c.text)
          .join("")
          .replace(/[|+\s-]/g, ""),
      ).not.toBe("");
    }
  });
});

describe("table responsiveness — header-only and single-column tables", () => {
  test("preserves every heading in a wide table without data rows", () => {
    const markdown = `| ${"A long heading ".repeat(5)} | ${"Another long heading ".repeat(5)} |\n|---|---|\n`;
    const block = renderBox(markdown, 80);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toContain("A long heading ".repeat(5).trim());
    expect(text).toContain("Another long heading ".repeat(5).trim());
    expect(text).not.toContain("\u2026");
  });

  test("wraps rather than truncates an overflowing single-column value", () => {
    const value = "x".repeat(90);
    const markdown = `| Header |\n|---|\n| ${value} |\n`;
    const block = renderBox(markdown, 80);
    const text = chunks(block)
      .map((c) => c.text)
      .join(" ");
    expect(text).toContain(`Header:  ${value}`);
    expect(text).not.toContain("\u2026");
  });
});

describe("calculateColumnWidths edge cases", () => {
  test("returns natural widths when no constraint is given", () => {
    const rows = [["short", "a very long column value"]];
    const widths = calculateColumnWidths(rows);
    expect(widths[0]).toBe(5);
    expect(widths[1]).toBe(24); // "a very long column value".length === 24
  });

  test("returns natural widths when table fits within budget", () => {
    const rows = [["ab", "cd"]];
    const widths = calculateColumnWidths(rows, 200);
    expect(widths[0]).toBe(2);
    expect(widths[1]).toBe(2);
  });

  test("shrinks proportionally when table overflows", () => {
    const rows = [["a".repeat(40), "b".repeat(60)]];
    const widths = calculateColumnWidths(rows, 50);
    // Wider column should still get proportionally more space
    expect(at(widths, 1)).toBeGreaterThan(at(widths, 0));
    // Both should be smaller than natural
    expect(widths[0]).toBeLessThan(40);
    expect(widths[1]).toBeLessThan(60);
  });

  test("clamps to MIN_COL_WIDTH for very narrow budgets", () => {
    const rows = [["hello", "world", "foo", "bar"]];
    const widths = calculateColumnWidths(rows, 10);
    for (const w of widths) {
      expect(w).toBeGreaterThanOrEqual(3);
    }
  });

  test("handles empty rows array", () => {
    const widths = calculateColumnWidths([]);
    expect(widths).toEqual([]);
  });

  test("handles single-column table", () => {
    const rows = [["only column"]];
    const widths = calculateColumnWidths(rows, 20);
    expect(widths.length).toBe(1);
    expect(widths[0]).toBeGreaterThanOrEqual(3);
  });
});
