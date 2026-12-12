/** Shared terminal presentation. Neither parsing nor mounting belongs here. */
import type { RootContent, TableRow } from "mdast";
import {
  sourceSpan,
  type RenderChild,
  type RenderNode,
  type RenderNodeContext,
} from "../render/document.js";
import { inlineContent } from "../render/inline.js";
import type { DocumentColors, ThemeColors } from "../types.js";
import type { HighlighterInstance } from "../highlighting/shiki.js";
import { codeBlockToSpec } from "./code.js";
import { hrToSpec, htmlBlockToSpec } from "./html.js";
import { blockquoteToSpec } from "./blockquote.js";
import { listToSpec, prefixedBlocks } from "./list.js";
import { tableToSpec } from "./table.js";
import { paragraphToSpec } from "./paragraph.js";
import { defListToSpec } from "./deflist.js";
import { headingToSpec } from "./heading.js";
import type { BoxSpec } from "../render/spec.js";

/** Capture presentation inputs. Both backends use the same mdast-to-Spec factories. */
export function createSpecRenderer(
  colors: DocumentColors,
  highlighterInstance: HighlighterInstance | undefined,
  contentWidth: number,
  {
    mermaidRenders,
    maxProseWidth = Infinity,
    codeColors = colors,
  }: {
    mermaidRenders?: Map<string, string>;
    maxProseWidth?: number;
    codeColors?: ThemeColors;
  } = {},
): RenderNode {
  function render(node: RootContent, context: RenderNodeContext, width: number): BoxSpec | null {
    const refs = context.references;
    const child: RenderChild = (block, inset) => {
      if (block.type === "definition") return null;
      const available = Math.max(1, Math.min(width, maxProseWidth) - inset);
      const spec = render(block, context, available);
      if (spec) {
        spec.source = sourceSpan(block);
        spec.marginTop = spec.marginBottom = 0;
      }
      return spec;
    };
    switch (node.type) {
      case "heading":
        return headingToSpec(colors, {
          type: "heading",
          depth: node.depth,
          text: inlineContent(node.children, refs).text,
        });
      case "paragraph":
        return paragraphToSpec(colors, inlineContent(node.children, refs));
      case "code":
      case "math": {
        const lang = node.type === "math" ? "math" : (node.lang ?? "");
        const diagram = lang === "mermaid" ? mermaidRenders?.get(node.value) : undefined;
        return codeBlockToSpec(
          codeColors,
          highlighterInstance,
          diagram === undefined ? { text: node.value, lang } : { text: diagram, lang: "" },
          sourceSpan(node).start,
          diagram === undefined ? undefined : "none",
        );
      }
      case "thematicBreak":
        return hrToSpec(colors, Math.min(maxProseWidth, Math.max(width - 2, 20)));
      case "blockquote":
      case "containerDirective":
      case "leafDirective":
        return blockquoteToSpec(colors, node, child, context.dialect);
      case "list":
        return listToSpec(colors, node, child);
      case "footnoteDefinition": {
        const label = refs.footnotes.get(node.identifier) ?? "^" + node.identifier;
        const note = prefixedBlocks({ text: `[${label}] `, fg: colors.fg }, node.children, child);
        return { ...note, block: "paragraph", marginBottom: 1 };
      }
      case "table": {
        const cells = (row: TableRow) =>
          row.children.map((cell) => inlineContent(cell.children, refs));
        const [header, ...rows] = node.children.map(cells);
        return tableToSpec(
          colors,
          { header: header ?? [], rows, align: node.align ?? undefined },
          width,
        );
      }
      case "descriptionlist":
        return defListToSpec(colors, node, refs);
      case "html":
        return htmlBlockToSpec(colors, node.value) ?? { kind: "box", source: null, children: [] };
      case "definition":
        // Preserve the source slot for invisible reference definitions.
        return { kind: "box", source: null, children: [] };
      default:
        return null;
    }
  }

  return (node, context) => render(node, context, contentWidth);
}

// Re-export segment/block helpers for tests + downstream consumers.
export { codeToBlock } from "./code.js";
export {
  htmlTableToBlock,
  htmlListToBlocks,
  htmlHeadingToBlock,
  htmlBlockToBlocks,
  hrToBlock,
} from "./html.js";
export { extractBlockquoteText, blockquoteToBlock } from "./blockquote.js";
export { listToBlocks, inlineTokensToSegments } from "./list.js";
export { tableToBlock } from "./table.js";
export { paragraphToSegments, paragraphToBlock } from "./paragraph.js";
export { decodeHtmlEntities, toSubscript, toSuperscript } from "./text.js";
