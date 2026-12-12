/**
 * Code block rendering with Shiki syntax highlighting
 *
 * Note: Code block backgrounds are drawn at the container level (container.ts)
 * using _blockStates for accurate scroll-aware positioning.
 */

import type { ThemeColors, TextChunk } from "../types.js";
import { shikiToChunks, resolveLanguage, type HighlighterInstance } from "../highlighting/shiki.js";
import type { BoxSpec, TextLine } from "../render/spec.js";
import { cellWidth } from "../util/width.js";

/** The same presentation can show source or a prerendered diagram. */
interface CodeToken {
  text: string;
  lang?: string;
}

/** The opening fence line anchors the code row map, even in a container. */
export function codeBlockToSpec(
  colors: ThemeColors,
  highlighterInstance: HighlighterInstance | undefined,
  token: CodeToken,
  sourceLineStart: number,
  wrapMode?: "none" | "char" | "word",
): BoxSpec {
  const lang = token.lang ? resolveLanguage(token.lang) : "";

  const chunks: TextChunk[] =
    lang && highlighterInstance
      ? shikiToChunks(highlighterInstance, token.text, lang)
      : [{ text: token.text, fg: colors.fg }];

  // Build per-source-line breakdown so stage 4 can compute wrap height per
  // line without re-parsing chunks. Source lines are the content lines
  // between the fences — the fences themselves are decorative (the wrapper
  // box contributes padding that visually stands in for them) and don't
  // get their own TextLine entry; their source rows are still in the
  // wrapper's SourceSpan so the cursor can land on them.
  const contentLines = token.text.split("\n");
  const lines: TextLine[] = contentLines.map((text, i) => ({
    sourceLine: sourceLineStart + 1 + i, // +1 skips the opening fence row
    displayWidth: cellWidth(text),
    displayText: text,
  }));

  const sourceEnd = sourceLineStart + 1 + contentLines.length; // closing fence

  return {
    kind: "box",
    block: "code",
    padding: 1,
    marginTop: 1,
    marginBottom: 1,
    source: { start: sourceLineStart, end: sourceEnd },
    children: [
      {
        kind: "text",
        chunks,
        ...(wrapMode ? { wrapMode } : {}),
        lines,
        source: { start: lines[0]?.sourceLine ?? sourceLineStart, end: sourceEnd - 1 },
      },
    ],
  };
}
