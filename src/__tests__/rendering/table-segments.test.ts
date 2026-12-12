import { describe, test, expect } from "bun:test";
import { at } from "../helpers/at.js";
import { TEST_COLORS, renderBox, renderSpecs, chunks, plain } from "../helpers/render-harness.js";

describe("table layout", () => {
  test("renders basic table with header, separator, and data", () => {
    const markdown = "| Name | Age |\n| --- | --- |\n| Alice | 30 |\n| Bob | 25 |";
    const block = renderBox(markdown);

    expect(block.block).toBe("table");
    expect(block.marginTop).toBe(1);
    expect(block.marginBottom).toBe(1);
    // 1 header + 1 separator + 2 data rows = 4 lines
    expect(block.children.length).toBe(4);
  });

  test("header cells are cyan and bold", () => {
    const markdown = "| Col A | Col B |\n| --- | --- |\n| 1 | 2 |";
    const block = renderBox(markdown);

    const headerLine = chunks(at(block.children, 0));
    const headerCells = headerLine.filter((s) => s.fg === TEST_COLORS.cyan);
    expect(headerCells.length).toBeGreaterThan(0);
    for (const cell of headerCells) {
      expect(cell.bold).toBe(true);
    }
  });

  test("separator line contains border characters", () => {
    const markdown = "| A | B |\n| --- | --- |\n| 1 | 2 |";
    const block = renderBox(markdown);

    const separatorLine = chunks(at(block.children, 1));
    const sepText = separatorLine.map((s) => s.text).join("");
    expect(sepText).toContain("|"); // borders and column separators
    expect(sepText).toContain("-"); // horizontal fill
  });

  test("data cells use fg color", () => {
    const markdown = "| A | B |\n| --- | --- |\n| hello | world |";
    const block = renderBox(markdown);

    const dataLine = chunks(at(block.children, 2));
    const dataCells = dataLine.filter((s) => s.fg === TEST_COLORS.fg);
    expect(dataCells.length).toBeGreaterThan(0);
  });

  test("pipe separators are gray", () => {
    const markdown = "| A | B |\n| --- | --- |\n| 1 | 2 |";
    const block = renderBox(markdown);

    const headerLine = chunks(at(block.children, 0));
    const pipes = headerLine.filter((s) => s.text.includes("|") && s.fg === TEST_COLORS.gray);
    expect(pipes.length).toBeGreaterThan(0);
  });

  test("handles right-aligned columns", () => {
    const markdown = "| Left | Right |\n| --- | ---: |\n| a | 123 |";
    const block = renderBox(markdown);

    // The right-aligned cell should have padding on the left
    const dataLine = chunks(at(block.children, 2));
    const rightCell = dataLine.find((s) => s.text.includes("123"));
    expect(rightCell).toBeDefined();
    if (rightCell) {
      // Right-aligned: padding on the left
      expect(rightCell.text).toMatch(/^\s+123/);
    }
  });

  test("handles center-aligned columns", () => {
    const markdown = "| Left | Center |\n| --- | :---: |\n| a | b |";
    const block = renderBox(markdown);

    expect(block.children.length).toBe(3);
  });

  test("handles empty cells", () => {
    const markdown = "| A | B |\n| --- | --- |\n| filled |  |";
    const block = renderBox(markdown);

    expect(block.children.length).toBe(3);
    const text = chunks(at(block.children, 2))
      .map((s) => s.text)
      .join("");
    expect(text).toContain("filled");
  });

  test("handles single-column table", () => {
    const markdown = "| Only |\n| --- |\n| value |";
    const block = renderBox(markdown);

    expect(block.children.length).toBe(3);
  });
});

describe("table via full pipeline", () => {
  test("renders table block", () => {
    const blocks = renderSpecs("| A | B |\n| --- | --- |\n| 1 | 2 |");
    const tableBlocks = blocks.filter((b) => b.block === "table");
    expect(tableBlocks.length).toBe(1);
  });

  test("preserves all cell content", () => {
    const text = plain("| Name | Score |\n| --- | --- |\n| Alice | 95 |\n| Bob | 87 |");
    expect(text).toContain("Name");
    expect(text).toContain("Score");
    expect(text).toContain("Alice");
    expect(text).toContain("95");
    expect(text).toContain("Bob");
    expect(text).toContain("87");
  });
});
