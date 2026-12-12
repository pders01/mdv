/**
 * Shared type definitions for mdv
 */

import type { Token } from "marked";

// =============================================================================
// Highlighting Types
// =============================================================================

/** Terminal text and optional style. Only the TUI adapter creates native colors. */
export interface TextChunk {
  text: string;
  /** CSS hex, or a terminal palette name in the interactive reader. */
  fg?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

// =============================================================================
// Token Types
// =============================================================================

/**
 * Inline text token
 */
export interface TextToken {
  type: "text";
  text: string;
}

/**
 * Escape sequence token
 */
export interface EscapeToken {
  type: "escape";
  text: string;
}

/**
 * Strong (bold) token
 */
export interface StrongToken {
  type: "strong";
  text: string;
}

/**
 * Emphasis (italic) token
 */
export interface EmToken {
  type: "em";
  text: string;
}

/**
 * Code span token
 */
export interface CodespanToken {
  type: "codespan";
  text: string;
}

/**
 * Link token
 */
export interface LinkToken {
  type: "link";
  text: string;
  href: string;
  title?: string;
}

/**
 * Deleted text token
 */
export interface DelToken {
  type: "del";
  text: string;
}

/**
 * HTML token (inline or block)
 */
export interface HtmlToken {
  type: "html";
  raw: string;
  text: string;
  block: boolean;
  pre: boolean;
}

/**
 * Union of inline token types
 */
export type InlineToken =
  | TextToken
  | EscapeToken
  | StrongToken
  | EmToken
  | CodespanToken
  | LinkToken
  | DelToken;

/**
 * List item within a list token
 */
export interface ListItem {
  type: "list_item";
  checked?: boolean;
  text: string;
  tokens?: Token[];
}

/**
 * List token with items
 */
export interface ListToken {
  ordered: boolean;
  start?: number | string;
  items: ListItem[];
}

/**
 * Paragraph token with inline tokens
 */
export interface ParagraphToken {
  text: string;
  tokens?: Token[];
}

/**
 * Table token with header and rows
 */
export interface TableToken {
  header: Array<{ text: string; tokens?: Token[] }>;
  rows: Array<Array<{ text: string; tokens?: Token[] }>>;
  align?: Array<"left" | "center" | "right" | null>;
}

// =============================================================================
// Rendering State Types
// =============================================================================

/**
 * State tracking for inline HTML parsing
 */
export interface InlineHtmlState {
  bold: boolean;
  italic: boolean;
  code: boolean;
  subscript: boolean;
  superscript: boolean;
  strikethrough: boolean;
  underline: boolean;
  highlight: boolean;
  kbd: boolean;
  link: boolean;
  linkHref: string | null;
}

/**
 * Styled text segment for paragraph rendering
 */
export type StyledSegment = TextChunk & { fg: string; bold: boolean; italic: boolean };

// =============================================================================
// Render Block IR Types
// =============================================================================

/**
 * Intermediate representation of a rendered block.
 * Captures styled segments plus layout metadata without depending on OpenTUI.
 */
export interface RenderBlock {
  type: "paragraph" | "code" | "list" | "table" | "blockquote" | "hr" | "heading" | "html";
  lines: StyledSegment[][];
  indent: number;
  marginTop: number;
  marginBottom: number;
}

// =============================================================================
// Theme Types
// =============================================================================

/**
 * Theme color palette extracted from Shiki theme
 */
export interface ThemeColors {
  fg: string;
  bg: string;
  link: string;
  red: string;
  orange: string;
  yellow: string;
  green: string;
  cyan: string;
  blue: string;
  purple: string;
  gray: string;
  codeBg: string;
}

/** Terminal-only roles. When omitted, retain the original theme palette. */
export interface DocumentColors extends ThemeColors {
  heading?: string;
  inlineCode?: string;
  rail?: string;
  quote?: string;
}

// =============================================================================
// Visual Mode Types
// =============================================================================

/**
 * Reading has no active source line. Only cursor and visual paint a tint.
 */
export type Mode = "reading" | "cursor" | "visual";
