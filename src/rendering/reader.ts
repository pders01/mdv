/** Interactive reading measure, in terminal cells. Stdout has its own width contract. */
import type { HighlighterInstance } from "../highlighting/shiki.js";
import type { RenderNode } from "../render/document.js";
import type { ThemeColors } from "../types.js";
import { createSpecRenderer } from "./index.js";

export const PROSE_COLUMNS = 84;

export function createReaderRenderer(
  colors: ThemeColors,
  highlighter: HighlighterInstance | undefined,
  contentWidth: number,
  diagrams?: Map<string, string>,
): RenderNode {
  const measure = Math.max(1, Math.min(contentWidth, PROSE_COLUMNS));
  const render = createSpecRenderer(colors, highlighter, contentWidth, diagrams, measure);
  return (token, context) => {
    const spec = render(token, context);
    if (spec?.kind !== "box") return spec;
    // Leave the parent wide. A narrow child shares its left edge with the
    // next table, code block or diagram, without shrinking their budget.
    if (spec.block !== "code" && spec.block !== "table" && spec.block !== "html-table") {
      spec.maxWidth = measure;
    }
    return spec;
  };
}
