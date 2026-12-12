import type { Paragraph } from "mdast";
import type { References } from "../render/document.js";
import type { BoxSpec } from "../render/spec.js";
import type { DocumentColors } from "../types.js";
import { inlineChunks } from "./inline.js";

/** One styled text run wraps across formatting boundaries. */
export function paragraphToSpec(
  colors: DocumentColors,
  node: Paragraph,
  refs: References,
): BoxSpec | null {
  const chunks = inlineChunks(colors, node.children, refs);
  if (!chunks.length) return null;
  return {
    kind: "box",
    block: "paragraph",
    marginBottom: 1,
    source: null,
    children: [{ kind: "text", chunks, source: null }],
  };
}
