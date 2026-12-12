/** Shared terminal presentation. Neither parsing nor mounting belongs here. */
import type { RenderNode, RenderNodeContext } from "../render/document.js";
import type { Token } from "marked";
import type {
  DocumentColors,
  ThemeColors,
  ListToken,
  TableToken,
  ParagraphToken,
} from "../types.js";

import type { HighlighterInstance } from "../highlighting/shiki.js";
import { codeBlockToSpec } from "./code.js";
import { hrToSpec, htmlBlockToSpec } from "./html.js";
import { blockquoteToSpec } from "./blockquote.js";
import { listToSpec } from "./list.js";
import { tableToSpec } from "./table.js";
import { paragraphToSpec } from "./paragraph.js";
import { defListToSpec } from "./deflist.js";
import { headingToSpec, type HeadingToken } from "./heading.js";
import type { Spec } from "../render/spec.js";

/** Capture presentation inputs. Both backends use the same token-to-Spec factories. */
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
  // Empty box spec — used to render hidden link definitions and HTML
  // blocks that we don't know how to handle. Mounting still gives the
  // dispatcher a non-null Renderable so block-state indexing stays in
  // sync with the source token stream.
  const emptySpec = (): Spec => ({ kind: "box", source: null, children: [] });

  const toSpec = (token: Token, context: RenderNodeContext): Spec | null => {
    if (token.type === "heading") {
      return headingToSpec(colors, token as HeadingToken);
    }

    if (token.type === "code") {
      const codeToken = token as Token & { text: string; lang?: string };
      const sourceStart = context.sourceLineStart;
      // Mermaid interception: substitute pre-rendered ASCII when available.
      // Strip the lang so the replacement renders as plain text rather than
      // attempting (and failing) to highlight ASCII art as source code.
      // wrapMode "none" keeps box-drawing characters intact — overflowing
      // diagrams clip at the right edge instead of fragmenting line-by-line.
      if (codeToken.lang === "mermaid" && mermaidRenders?.has(codeToken.text)) {
        return codeBlockToSpec(
          codeColors,
          highlighterInstance,
          { ...codeToken, text: mermaidRenders.get(codeToken.text)!, lang: "" },
          sourceStart,
          "none",
        );
      }
      return codeBlockToSpec(codeColors, highlighterInstance, codeToken, sourceStart);
    }

    if (token.type === "hr") {
      return hrToSpec(colors, Math.min(maxProseWidth, Math.max(contentWidth - 2, 20)));
    }

    if (token.type === "blockquote") {
      return blockquoteToSpec(colors, token as Token & { tokens?: Token[] });
    }

    if (token.type === "list") {
      return listToSpec(colors, token as ListToken);
    }

    if (token.type === "table") {
      return tableToSpec(colors, token as TableToken, contentWidth);
    }

    if (token.type === "paragraph") {
      const para = token as ParagraphToken;
      if (para.tokens && para.tokens.length > 0) {
        return paragraphToSpec(colors, para);
      }
    }

    if (token.type === "html") {
      const htmlToken = token as Token & { raw: string; block?: boolean };
      if (htmlToken.block) {
        return htmlBlockToSpec(colors, htmlToken.raw) ?? emptySpec();
      }
      // Inline HTML — let the paragraph handler take over upstream.
      return null;
    }

    return null;
  };

  return (token: Token, context: RenderNodeContext): Spec | null => {
    if ((token as Token & { type: string }).type === "deflist") {
      return defListToSpec(colors, token);
    }
    if (token.type === "def") {
      return emptySpec();
    }

    return toSpec(token, context);
  };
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
