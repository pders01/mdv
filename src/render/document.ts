/** Layout depends on presentation inputs, not on the lifetime of the parser. */
import type { Token } from "marked";
import type { ParsedDocument } from "../markdown.js";
import { documentBlocks } from "../util/mdast-to-marked.js";
import type { BlockTag, Spec } from "./spec.js";

export interface RenderNodeContext {
  conceal: boolean;
  /** Zero-based source line of the block, used to map wrapped code back to the file. */
  sourceLineStart: number;
  /** The preceding visible block, skipping hidden definitions and frontmatter. */
  previousBlock?: BlockTag;
}

export type RenderNode = (token: Token, context: RenderNodeContext) => Spec | null | undefined;

/** Produce fresh Specs without modifying the source tree or retaining tokens. */
export function layoutDocument(
  document: ParsedDocument,
  renderNode: RenderNode,
  conceal = true,
): Spec[] {
  const specs: Spec[] = [];
  const context: RenderNodeContext = { conceal, sourceLineStart: 0 };
  for (const { token, position } of documentBlocks(document)) {
    const start = (position?.start.line ?? 1) - 1;
    const end = (position?.end.line ?? position?.start.line ?? 1) - 1;
    context.sourceLineStart = start;
    const spec = renderNode(token, context);
    if (!spec) continue;
    spec.source = { start, end };
    specs.push(spec);
    if (spec.kind === "box" && spec.block) context.previousBlock = spec.block;
  }
  return specs;
}
