/**
 * List rendering with nesting support
 */

import type { List, RootContent } from "mdast";
import { sourceSpan, type RenderChild } from "../render/document.js";
import type { DocumentColors, TextChunk } from "../types.js";
import type { BoxSpec, Spec } from "../render/spec.js";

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
