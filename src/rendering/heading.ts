/** The reader uses weight and underline; colored stdout retains depth colors. */
import type { DocumentColors, ThemeColors } from "../types.js";
import type { BoxSpec } from "../render/spec.js";
import type { Heading } from "mdast";
import type { References } from "../render/document.js";
import { inlineLabel } from "./inline.js";

/**
 * Depth-keyed palette: h1 red, h2 orange, h3 yellow, h4 green, h5 cyan, h6 blue.
 * Out-of-range depths fall back to the last entry (h6 blue).
 */
function headingColor(colors: ThemeColors, depth: number): string {
  const palette = [
    colors.red,
    colors.orange,
    colors.yellow,
    colors.green,
    colors.cyan,
    colors.blue,
  ];
  return palette[Math.min(Math.max(depth, 1) - 1, palette.length - 1)]!;
}

export function headingToSpec(colors: DocumentColors, node: Heading, refs: References): BoxSpec {
  const color = colors.heading ?? headingColor(colors, node.depth);
  const prefix = node.depth <= 2 ? "" : "#".repeat(node.depth) + " ";
  return {
    kind: "box",
    block: "heading",
    marginTop: node.depth <= 2 ? 2 : 1,
    marginBottom: 1,
    source: null,
    children: [
      {
        kind: "text",
        chunks: [
          {
            text: prefix + inlineLabel(colors, node.children, refs),
            fg: color,
            bold: true,
            ...(node.depth === 1 ? { underline: true } : {}),
          },
        ],
        source: null,
      },
    ],
  };
}
