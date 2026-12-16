/**
 * A Spec describes a terminal view at a point in time. It holds layout
 * choices, styled text and source spans, not live widgets or subscriptions.
 * mount.ts builds OpenTUI objects; ansi.ts lays out rows for stdout.
 * See SPEC.md for what triggers a rebuild and what only needs repainting.
 */

import type { TextChunk } from "../types.js";

/** Keep deletions visible when flattening styled prose to plain text. */
export function plainText(chunks: TextChunk[]): string {
  let text = "";
  let deleted = false;
  for (const chunk of chunks) {
    if (deleted !== Boolean(chunk.strikethrough)) {
      text += "~~";
      deleted = !deleted;
    }
    text += chunk.text;
  }
  return deleted ? text + "~~" : text;
}

/** Standard terminal palette slots, resolved by the user's terminal. */
export const terminalPalette = {
  red: 1,
  green: 2,
  yellow: 3,
  blue: 4,
  magenta: 5,
  cyan: 6,
  brightBlack: 8,
} as const;
export type TerminalInk = "default" | keyof typeof terminalPalette;

/**
 * Inclusive, zero-based source lines for the cursor map. Decorative
 * wrappers that do not represent source content carry a null span.
 */
export interface SourceSpan {
  start: number;
  end: number;
}

/**
 * Block-kind tag on document blocks, including nested blocks. Lets downstream code (measurement,
 * cursor overlays) dispatch without reaching back into the source token.
 * Block factories set this; purely decorative boxes leave
 * it unset.
 */
export type BlockTag =
  | "code"
  | "paragraph"
  | "heading"
  | "list"
  | "table"
  | "blockquote"
  | "hr"
  | "html"
  | "html-table"
  | "deflist";

export interface BoxSpec {
  kind: "box";
  /** Optional OpenTUI renderable id, not a key for diffing Specs. */
  id?: string;
  /** Block-kind tag, including for blocks inside containers. */
  block?: BlockTag;
  /** Optional upper bound on this box, not a requested minimum width. */
  maxWidth?: number;
  padding?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  marginTop?: number;
  marginBottom?: number;
  flexDirection?: "row" | "column";
  /** Source-line range this box covers; null for purely-decorative wrappers. */
  source: SourceSpan | null;
  children: Spec[];
}

export interface TextSpec {
  kind: "text";
  id?: string;
  /** Compact labels show literal deletion markers. Search the displayed
   * row, excluding any repeated key prefix (in UTF-16 string indices). */
  searchLabel?: { line: number; skip?: number };
  /** Text chunks, already styled. */
  chunks: TextChunk[];
  /** OpenTUI wrap mode; omit to use the default (word wrap). */
  wrapMode?: "none" | "char" | "word";
  /**
   * Code blocks supply one entry per source line. measure-code.ts uses
   * these widths to compute wrap heights without parsing styled chunks.
   */
  lines?: TextLine[];
  source: SourceSpan | null;
}

export interface TextLine {
  /** Source-line index this line came from. */
  sourceLine: number;
  /**
   * Cell-width of the rendered text, ignoring wrap. The measurer divides this
   * by the available viewport width to compute visible row count for the
   * source line. Pre-computed so the wrap measurer doesn't need access to
   * the chunks themselves.
   */
  displayWidth: number;
  /**
   * Plain (post-conceal) text for the line. Search column conversion and
   * yank reuse this; cursor row hit-testing reuses `displayWidth`.
   */
  displayText: string;
}

export type Spec = BoxSpec | TextSpec;
