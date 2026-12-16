/**
 * Shared type definitions for mdv
 */

// =============================================================================
// Highlighting Types
// =============================================================================

/** Terminal text and optional style. Only the TUI adapter creates native colors. */
export interface TextChunk {
  text: string;
  /** CSS hex, or a terminal palette name for prose. */
  fg?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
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
