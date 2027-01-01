/** Shared terminal presentation. Neither parsing nor mounting belongs here. */
import type { RootContent } from "mdast";
import {
  sourceSpan,
  type RenderChild,
  type RenderNode,
  type RenderNodeContext,
} from "../render/document.js";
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
    fitTables = false,
    codeColors = colors,
  }: {
    mermaidRenders?: Map<string, string>;
    maxProseWidth?: number;
    fitTables?: boolean;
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
        return headingToSpec(colors, node, refs);
      case "paragraph":
        return paragraphToSpec(colors, node, refs);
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
      case "table":
        return tableToSpec(colors, node, refs, width, fitTables);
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
