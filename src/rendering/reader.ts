/** Shared terminal presentation. The syntax theme only colors code and diagrams. */
import type { HighlighterInstance } from "../highlighting/shiki.js";
import type { TerminalInk } from "../render/spec.js";
import type { RenderNode } from "../render/document.js";
import type { ThemeColors, DocumentColors } from "../types.js";
import { createSpecRenderer } from "./index.js";

export const PROSE_COLUMNS = 84;

// Terminal color names refer to the user's palette, not the Shiki theme.
// Plain text, table headers and list markers inherit the terminal foreground.
const prose: Record<keyof DocumentColors, TerminalInk> = {
  fg: "default",
  bg: "default",
  codeBg: "default",
  gray: "brightBlack",
  link: "blue",
  cyan: "default",
  red: "red",
  orange: "yellow",
  yellow: "yellow",
  green: "green",
  blue: "blue",
  purple: "magenta",
  heading: "default",
  inlineCode: "cyan",
  quote: "default",
  rail: "brightBlack",
};

export function createReaderRenderer(
  syntax: ThemeColors,
  highlighter: HighlighterInstance | undefined,
  contentWidth: number,
  diagrams?: Map<string, string>,
  {
    proseColumns = PROSE_COLUMNS,
    fitTables,
  }: { proseColumns?: number; fitTables?: boolean } = {},
): RenderNode {
  const measure = Math.max(1, Math.min(contentWidth, proseColumns));
  const render = createSpecRenderer(prose, highlighter, contentWidth, {
    mermaidRenders: diagrams,
    maxProseWidth: measure,
    fitTables,
    codeColors: syntax,
  });
  return (node, context) => {
    const spec = render(node, context);
    if (spec?.kind !== "box") return spec;
    // Each gap belongs to the following block. Stacking top and bottom
    // margins used to leave three empty rows between sections.
    if (spec.block) {
      const section = node.type === "heading" && node.depth <= 2;
      spec.marginTop = !context.previousBlock ? 0 : section ? 2 : 1;
      spec.marginBottom = 0;
    }

    // Leave the parent wide. A narrow child shares its left edge with the
    // next table, code block or diagram, without shrinking their budget.
    if (spec.block !== "code" && spec.block !== "table" && spec.block !== "html-table") {
      spec.maxWidth = measure;
    }
    return spec;
  };
}
