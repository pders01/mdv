/**
 * Build a fresh terminal view from source. Each call parses the document,
 * even when only the width captured by renderNode changed. The caller
 * chooses whether to mount the Specs or serialize them to stdout.
 */
import type { Renderable } from "@opentui/core";
import type { Token } from "marked";
import { DEFAULT_DIALECT, type Dialect } from "../dialect.js";
import { parseDocument } from "../markdown.js";
import { documentBlocks } from "../util/mdast-to-marked.js";
import type { Spec } from "./spec.js";

export interface RenderNodeContext {
  conceal: boolean;
  defaultRender: () => Renderable | null;
  /** Zero-based source line of the block, used to map wrapped code back to the file. */
  sourceLineStart: number;
}

export type RenderNode = (token: Token, context: RenderNodeContext) => Spec | null | undefined;

export function documentToSpecs(
  content: string,
  renderNode: RenderNode,
  { conceal = true, dialect = DEFAULT_DIALECT }: { conceal?: boolean; dialect?: Dialect } = {},
): Spec[] {
  if (!content) return [];
  const tree = parseDocument(content, dialect);
  const specs: Spec[] = [];
  const context: RenderNodeContext = { conceal, defaultRender: () => null, sourceLineStart: 0 };
  for (const { token, position } of documentBlocks(tree, content, dialect)) {
    const start = (position?.start.line ?? 1) - 1;
    const end = (position?.end.line ?? position?.start.line ?? 1) - 1;
    context.sourceLineStart = start;
    const spec = renderNode(token, context);
    if (!spec) continue;
    spec.source = { start, end };
    specs.push(spec);
  }
  return specs;
}
