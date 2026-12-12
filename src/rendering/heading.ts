/** The reader uses weight and underline; colored stdout retains depth colors. */
import type { DocumentColors, ThemeColors } from "../types.js";
import type { BoxSpec } from "../render/spec.js";

export interface HeadingToken {
  type: "heading";
  depth: number;
  text: string;
}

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

export function headingToSpec(colors: DocumentColors, token: HeadingToken): BoxSpec {
  const color = colors.heading ?? headingColor(colors, token.depth);
  // h1/h2 read as clean text. h3+ keep the `###` prefix so
  // depth is legible without color cues — accessibility for low-contrast
  // themes.
  const prefix = token.depth <= 2 ? "" : "#".repeat(token.depth) + " ";

  return {
    kind: "box",
    block: "heading",
    marginTop: token.depth <= 2 ? 2 : 1,
    marginBottom: 1,
    source: null,
    children: [
      {
        kind: "text",
        chunks: [
          {
            text: prefix + token.text,
            fg: color,
            bold: true,
            ...(token.depth === 1 ? { underline: true } : {}),
          },
        ],
        source: null,
      },
    ],
  };
}
