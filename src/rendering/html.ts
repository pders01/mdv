/**
 * HTML parsing and rendering utilities
 */

import type { DocumentColors, ThemeColors, TextChunk } from "../types.js";
import { decodeHtmlEntities } from "./text.js";
import { calculateColumnWidths, padCell, buildSeparatorLine, CELL_PADDING } from "./table-utils.js";
import type { BoxSpec, TextSpec, Spec } from "../render/spec.js";

/**
 * Extract text content from HTML block
 */
export function extractHtmlBlockContent(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, "")).trim();
}

function textSpec(text: string, fg: string, bold = false): TextSpec {
  const chunk: TextChunk = {
    text,
    fg,
    ...(bold ? { bold: true } : {}),
  };
  return { kind: "text", chunks: [chunk], source: null };
}

function htmlTableToSpec(colors: ThemeColors, html: string): BoxSpec {
  const rows: string[][] = [];
  const rowMatches = html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const rowMatch of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowMatch[1]!.matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi);
    for (const cellMatch of cellMatches) {
      cells.push(extractHtmlBlockContent(cellMatch[2]!));
    }
    if (cells.length > 0) rows.push(cells);
  }

  const wrapper: BoxSpec = {
    kind: "box",
    block: "html-table",
    flexDirection: "column",
    marginTop: 1,
    marginBottom: 1,
    source: null,
    children: [],
  };
  if (rows.length === 0) return wrapper;

  const paddedWidths = calculateColumnWidths(rows).map((w) => w + CELL_PADDING);
  const colCount = paddedWidths.length;

  const rowSpec = (cells: string[], fg: string, bold: boolean): BoxSpec => {
    const children: Spec[] = [textSpec("│ ", colors.gray)];
    for (let i = 0; i < colCount; i++) {
      children.push(textSpec(padCell(cells[i] || "", paddedWidths[i]!), fg, bold));
      if (i < colCount - 1) children.push(textSpec("│ ", colors.gray));
    }
    children.push(textSpec(" │", colors.gray));
    return { kind: "box", flexDirection: "row", source: null, children };
  };

  wrapper.children.push(rowSpec(rows[0]!, colors.cyan, true));
  wrapper.children.push(textSpec(buildSeparatorLine(paddedWidths), colors.gray));
  for (let r = 1; r < rows.length; r++) {
    wrapper.children.push(rowSpec(rows[r]!, colors.fg, false));
  }
  return wrapper;
}

function htmlListToSpec(colors: ThemeColors, html: string): BoxSpec {
  const isOrdered = /<ol/i.test(html);
  const wrapper: BoxSpec = {
    kind: "box",
    block: "html",
    flexDirection: "column",
    marginTop: 1,
    marginBottom: 1,
    source: null,
    children: [],
  };
  let index = 1;
  for (const match of html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    const itemContent = extractHtmlBlockContent(match[1]!);
    const marker = isOrdered ? `${index}.` : "•";
    wrapper.children.push({
      kind: "box",
      flexDirection: "row",
      source: null,
      children: [textSpec(marker + " ", colors.cyan), textSpec(itemContent, colors.fg)],
    });
    index++;
  }
  return wrapper;
}

function htmlHeadingToSpec(colors: DocumentColors, html: string, level: number): BoxSpec | null {
  const content = extractHtmlBlockContent(html);
  if (!content) return null;
  const palette = [
    colors.red,
    colors.orange,
    colors.yellow,
    colors.green,
    colors.cyan,
    colors.purple,
  ];
  const fg = colors.heading ?? (palette[level - 1] || colors.blue);
  return {
    kind: "box",
    block: "html",
    marginTop: level === 1 ? 1 : 0,
    marginBottom: 1,
    source: null,
    children: [textSpec(content, fg, true)],
  };
}

/**
 * Build a Spec for an HTML block. Dispatches by tag — table/list/heading
 * paths build structured trees, fallthrough extracts text and wraps it
 * in a margin-bottom box.
 */
export function htmlBlockToSpec(colors: DocumentColors, html: string): BoxSpec | null {
  if (/<table/i.test(html)) return htmlTableToSpec(colors, html);
  if (/<ul|<ol/i.test(html)) return htmlListToSpec(colors, html);
  const headingMatch = html.match(/<h([1-6])[^>]*>/i);
  if (headingMatch) return htmlHeadingToSpec(colors, html, parseInt(headingMatch[1]!));
  const content = extractHtmlBlockContent(html);
  if (!content) return null;
  return {
    kind: "box",
    block: "html",
    marginBottom: 1,
    source: null,
    children: [textSpec(content, colors.fg)],
  };
}

// =============================================================================
// Horizontal Rule
// =============================================================================

/** The caller budgets a single row, including any reading-width limit. */
export function hrToSpec(colors: ThemeColors, width: number): BoxSpec {
  return {
    kind: "box",
    block: "hr",
    marginTop: 1,
    marginBottom: 1,
    source: null,
    children: [
      {
        kind: "text",
        chunks: [{ text: "\u2500".repeat(width), fg: colors.gray }],
        source: null,
      },
    ],
  };
}
