/**
 * Markdown table rendering
 */

import type { Table } from "mdast";
import type { References } from "../render/document.js";
import type { DocumentColors, TextChunk } from "../types.js";
import { inlineLabel } from "./inline.js";
import {
  calculateColumnWidths,
  padCell,
  buildSeparatorLine,
  truncateCell,
  chooseLayout,
  shouldUseKeyValueLayout,
  tableKeyValueEntries,
} from "./table-utils.js";
import type { BoxSpec, Spec } from "../render/spec.js";

/**
 * Build a pure Spec for a table. One column-flex BoxSpec wrapping:
 *   - header TextSpec
 *   - separator TextSpec
 *   - one TextSpec per data row
 * Each row is a single TextSpec so cell alignment is owned by string
 * padding (cellWidth-aware), not by Yoga flex which can add inter-cell
 * gaps. The dispatcher supplies the available width after container insets.
 */
export function tableToSpec(
  colors: DocumentColors,
  node: Table,
  refs: References,
  contentWidth: number,
  fitTables = false,
): BoxSpec {
  const allRows = node.children.map((row) =>
    row.children.map((cell) => inlineLabel(colors, cell.children, refs).replace(/\r\n?|\n/g, " ")),
  );
  const [headerCells = [], ...dataCells] = allRows;
  const colCount = headerCells.length;
  // Fixed-width output must switch to records before a grid wraps, even below 20 cells.
  const availableWidth = Math.max(fitTables ? 1 : 20, contentWidth);
  const sourceLine = (row: number) => (node.children[row]?.position?.start.line ?? 1) - 1;
  if (shouldUseKeyValueLayout(allRows, availableWidth)) {
    const divider = "─".repeat(Math.min(16, availableWidth));
    const textSpec = (text: string, row?: number, label?: string): Spec => ({
      kind: "text",
      searchLabel:
        row === undefined
          ? undefined
          : {
              line: sourceLine(row),
              skip: label ? label.length + 2 : 0,
            },
      wrapMode: fitTables ? "word" : "char",
      chunks: label
        ? [
            { text: `${label}: `, fg: colors.cyan, bold: true },
            { text, fg: colors.fg },
          ]
        : [
            {
              text,
              fg: row === 0 ? colors.cyan : colors.gray,
              bold: row === 0,
            },
          ],
      source: null,
    });
    // Keep the header and delimiter as the first two top-level children for
    // source-line cursor mapping, even when the table has no data records.
    if (dataCells.length === 0) {
      return {
        kind: "box",
        block: "table",
        flexDirection: "column",
        marginTop: 1,
        marginBottom: 1,
        source: null,
        children: [
          {
            kind: "box",
            flexDirection: "column",
            source: null,
            children: headerCells.map((header) => textSpec(header, 0)),
          },
          textSpec(divider),
        ],
      };
    }
    const entries = tableKeyValueEntries(headerCells, dataCells);
    // Keep the top-level child count aligned with the Markdown table's
    // source lines (header, delimiter, and one child per data record). This
    // lets cursor mapping highlight the correct record instead of estimating
    // its position by dividing the entire table height uniformly.
    const children: Spec[] = [
      textSpec(`${headerCells.length} ${headerCells.length === 1 ? "field" : "fields"}`),
      textSpec(divider),
      ...entries.map((entry, rowIndex) => ({
        kind: "box" as const,
        flexDirection: "column" as const,
        marginTop: rowIndex > 0 ? 1 : 0,
        source: null,
        children: entry.map(([label, value]) => textSpec(value, rowIndex + 1, label)),
      })),
    ];
    return {
      kind: "box",
      block: "table",
      flexDirection: "column",
      marginTop: 1,
      marginBottom: 1,
      source: null,
      children,
    };
  }
  const layout = chooseLayout(allRows, availableWidth);
  const colWidths = calculateColumnWidths(allRows, availableWidth, layout);
  const paddedWidths = colWidths.map((w) => w + layout.cellPadding);

  const rowToSegments = (cells: string[], headerRow: boolean): TextChunk[] => {
    const segs: TextChunk[] = [
      { text: layout.leftBorder, fg: colors.gray, bold: false, italic: false },
    ];
    for (let i = 0; i < colCount; i++) {
      const align = node.align?.[i] || "left";
      const cell = i < cells.length ? cells[i]! : "";
      const text = padCell(truncateCell(cell, colWidths[i]!), paddedWidths[i]!, align);
      segs.push({
        text,
        fg: headerRow ? colors.cyan : colors.fg,
        bold: headerRow,
        italic: false,
      });
      if (i < colCount - 1) {
        segs.push({ text: layout.innerSep, fg: colors.gray, bold: false, italic: false });
      }
    }
    segs.push({ text: layout.rightBorder, fg: colors.gray, bold: false, italic: false });
    return segs;
  };

  const children: Spec[] = [
    {
      kind: "text",
      chunks: rowToSegments(headerCells, true),
      source: null,
      searchLabel: { line: sourceLine(0) },
    },
    {
      kind: "text",
      chunks: [
        {
          text: buildSeparatorLine(paddedWidths, layout),
          fg: colors.gray,
        },
      ],
      source: null,
    },
  ];

  for (const [index, cells] of dataCells.entries()) {
    children.push({
      kind: "text",
      chunks: rowToSegments(cells, false),
      source: null,
      searchLabel: { line: sourceLine(index + 1) },
    });
  }

  return {
    kind: "box",
    block: "table",
    flexDirection: "column",
    marginTop: 1,
    marginBottom: 1,
    source: null,
    children,
  };
}
