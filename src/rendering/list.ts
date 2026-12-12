/**
 * List rendering with nesting support
 */

import type { List, RootContent } from "mdast";
import { sourceSpan, type RenderChild } from "../render/document.js";
import type { Token } from "marked";
import type {
  ThemeColors,
  DocumentColors,
  TextChunk,
  ListToken,
  ParagraphToken,
  StyledSegment,
  RenderBlock,
} from "../types.js";
import { convertInlineToken } from "./text.js";
import type { BoxSpec, Spec } from "../render/spec.js";

/**
 * Convert inline tokens to styled segments (pure function, no OpenTUI dependency)
 */
export function inlineTokensToSegments(colors: DocumentColors, tokens: Token[]): StyledSegment[] {
  const segments: StyledSegment[] = [];

  for (const token of tokens) {
    const result = convertInlineToken(token, colors);
    if (!result) continue;

    segments.push(result.segment);
    if (result.urlSegment) {
      segments.push(result.urlSegment);
    }
  }

  return segments;
}

function itemMarker(list: ListToken, index: number): string {
  const start = typeof list.start === "number" ? list.start : 1;
  const marker = list.ordered ? `${start + index}.` : "•";
  const checked = list.items[index]?.checked;
  return checked === undefined ? marker : `${marker} [${checked ? "x" : " "}]`;
}

/**
 * Convert a list token to RenderBlocks (pure function, no OpenTUI dependency)
 */
export function listToBlocks(
  colors: ThemeColors,
  token: ListToken,
  depth: number = 0,
): RenderBlock[] {
  const blocks: RenderBlock[] = [];

  token.items.forEach((item, index) => {
    let nestedList: ListToken | null = null;
    const paragraphTokens: Token[] = [];

    if (item.tokens) {
      for (const t of item.tokens) {
        if (t.type === "paragraph" || t.type === "text") {
          paragraphTokens.push(t);
        } else if (t.type === "list") {
          nestedList = t as ListToken;
        }
      }
    }

    const indent = "  ".repeat(depth);
    const bulletText = itemMarker(token, index);
    const bulletSegment: StyledSegment = {
      text: indent + bulletText + " ",
      fg: colors.cyan,
      bold: false,
      italic: false,
    };

    let contentSegments: StyledSegment[] = [];
    if (paragraphTokens.length > 0) {
      for (let i = 0; i < paragraphTokens.length; i++) {
        const paraTokens = (paragraphTokens[i] as ParagraphToken)?.tokens;
        if (paraTokens) {
          if (i > 0) {
            contentSegments.push({ text: " ", fg: colors.fg, bold: false, italic: false });
          }
          contentSegments.push(...inlineTokensToSegments(colors, paraTokens));
        }
      }
    }
    if (contentSegments.length === 0) {
      const itemText = item.text?.split("\n")[0] || "";
      contentSegments = [{ text: itemText, fg: colors.fg, bold: false, italic: false }];
    }

    blocks.push({
      type: "list",
      lines: [[bulletSegment, ...contentSegments]],
      indent: depth,
      marginTop: depth === 0 && index === 0 ? 1 : 0,
      marginBottom: depth === 0 && index === token.items.length - 1 ? 1 : 0,
    });

    if (nestedList) {
      blocks.push(...listToBlocks(colors, nestedList, depth + 1));
    }
  });

  return blocks;
}

/** A list item or footnote has a marker, then arbitrary blocks, not one
 * paragraph plus an optional sublist. Keep every child in source order. */
export function prefixedBlocks(
  marker: TextChunk,
  blocks: RootContent[],
  render: RenderChild,
): BoxSpec {
  const first: Spec = { kind: "text", chunks: [marker], source: null };
  const children: Spec[] = [first];
  let previousEnd: number | undefined;
  for (const block of blocks) {
    const spec = render(block, 2);
    if (!spec) continue;
    const span = sourceSpan(block);
    const body = spec.children[0];
    if (previousEnd === undefined && block.type === "paragraph" && body?.kind === "text") {
      first.chunks.push(...body.chunks);
      first.source = span;
    } else {
      spec.paddingLeft = (spec.paddingLeft ?? spec.padding ?? 0) + 2;
      if (previousEnd !== undefined && span.start > previousEnd + 1) spec.marginTop = 1;
      children.push(spec);
    }
    previousEnd = span.end;
  }
  return { kind: "box", flexDirection: "column", source: null, children };
}

export function listToSpec(colors: DocumentColors, node: List, render: RenderChild): BoxSpec {
  const children = node.children.map((item, index) => {
    const bullet = node.ordered ? `${(node.start ?? 1) + index}.` : "•";
    const task = item.checked == null ? "" : item.checked ? "[x] " : "[ ] ";
    const marker = { text: bullet + " " + task, fg: colors.cyan };
    const box = prefixedBlocks(marker, item.children, render);
    box.source = sourceSpan(item);
    return box;
  });
  return {
    kind: "box",
    block: "list",
    flexDirection: "column",
    marginTop: 1,
    marginBottom: 1,
    source: null,
    children,
  };
}
