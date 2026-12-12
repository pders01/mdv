/**
 * Main container and scroll box setup
 */

import { BoxRenderable, ScrollBoxRenderable, RGBA, type CliRenderer } from "@opentui/core";
import type { ParsedDocument } from "../markdown.js";
import type { MdvBlockState, MdvMarkdownRenderable } from "./markdown.js";
import type { Mode } from "../types.js";
import type { SearchMatch } from "../input/search.js";
import { measureBlockLine } from "../render/measure-block.js";

/**
 * Pre-blend a foreground color over a background at `alpha` and return a
 * fully opaque RGBA. OpenTUI's fillRect blends against whatever is in the
 * cell buffer, which is uninitialized/transparent for our render hooks —
 * a 0.08-alpha cyan therefore renders as 8% cyan on black (~dark teal),
 * not 8% cyan on theme bg as intended. Doing the blend in JS sidesteps it.
 */
function blendOver(
  fg: InstanceType<typeof RGBA>,
  bg: InstanceType<typeof RGBA>,
  alpha: number,
): InstanceType<typeof RGBA> {
  return RGBA.fromValues(
    fg.r * alpha + bg.r * (1 - alpha),
    fg.g * alpha + bg.g * (1 - alpha),
    fg.b * alpha + bg.b * (1 - alpha),
    1,
  );
}

/**
 * Cursor/selection state for rendering
 */
export interface CursorRenderState {
  mode: Mode;
  cursorLine: number;
  selectionStart: number;
  selectionEnd: number;
  searchMatches: ReadonlyArray<SearchMatch>;
}

/**
 * Line position info (absolute Y, not scroll-adjusted)
 */
export interface LinePosition {
  x: number;
  y: number;
  height: number;
}

/**
 * Function to get line position from actual rendered blocks
 */
export type GetLinePosition = (line: number) => LinePosition | null;

/**
 * Function to get content-space Y for a line (scroll-independent).
 * Uses relative block positions so the result doesn't depend on scrollTop.
 */
export type GetContentLineY = (line: number) => number | null;

/**
 * Container setup result
 */
export interface ContainerSetup {
  container: BoxRenderable;
  scrollBox: ScrollBoxRenderable;
  setupHighlighting: (
    getCursorState: () => CursorRenderState,
    cursorColor: string,
    selectionColor: string,
    codeBgColor: string,
    searchHighlightColor: string,
    bgColor: string,
    markdown: MdvMarkdownRenderable,
  ) => { getLinePosition: GetLinePosition; getContentLineY: GetContentLineY };
  /**
   * Rebuild the document contents without replacing its paint hooks.
   */
  reloadContent: (document: ParsedDocument, newContentLines: string[]) => void;
  /**
   * True when `line` is covered by a parsed markdown token (i.e. yankable).
   * Used by CursorManager to skip blank gap lines on j/k movement.
   * Returns true for every line before the first render — predicate must
   * not strand the cursor while block state is still being populated.
   */
  isLineCursorable: (line: number) => boolean;
  /** First or last selectable source line intersecting the viewport. */
  getVisibleLine: (edge?: "first" | "last") => number | null;
}

/**
 * Create the main container and scroll box
 */
export function createMainContainer(renderer: CliRenderer, contentLines: string[]): ContainerSetup {
  const container = new BoxRenderable(renderer, {
    id: "main",
    flexDirection: "column",
    flexGrow: 1,
  });

  const scrollBox = new ScrollBoxRenderable(renderer, {
    id: "scrollbox",
    flexGrow: 1,
    padding: 1,
    scrollY: true,
    scrollX: false,
  });

  // ScrollBox is focusable by default and its built-in key handler maps j/k
  // to one-fifth-viewport scrolls. Clicking the document focuses it, so each
  // subsequent j/k is otherwise handled twice: once by OpenTUI and once by
  // our cursor manager. Mouse-wheel scrolling does not require focus.
  scrollBox.focusable = false;

  container.add(scrollBox);

  // Mutable state for reload support
  let currentContentLines = contentLines;
  let currentMarkdown: MdvMarkdownRenderable | null = null;

  // Line → block index cache, rebuilt on content reload. Source-line
  // ranges come from spec.source (set by MdvMarkdownRenderable from
  // mdast positions). Width-dependent values (code-block per-row
  // offsets) are still recomputed per call so sidebar toggle / terminal
  // resize takes effect immediately.
  let cachedLineToBlock: Map<number, number> | null = null;
  let mappedLines: number[] | null = null;

  const getBlockStates = (): readonly MdvBlockState[] | null => {
    if (!currentMarkdown) return null;
    const blockStates = currentMarkdown.blockStates;
    if (blockStates.length === 0) return null;
    return blockStates;
  };

  const invalidateLineMappings = () => {
    cachedLineToBlock = null;
    mappedLines = null;
  };

  const ensureLineMappings = (blockStates: readonly MdvBlockState[]): void => {
    if (cachedLineToBlock !== null) return;
    cachedLineToBlock = new Map<number, number>();

    for (let blockIdx = 0; blockIdx < blockStates.length; blockIdx++) {
      const state = blockStates[blockIdx]!;
      const span = state.spec.source;
      if (!span) continue;
      for (let line = span.start; line <= span.end && line < currentContentLines.length; line++) {
        cachedLineToBlock.set(line, blockIdx);
      }
    }
  };

  const getLinePosition: GetLinePosition = (line: number): LinePosition | null => {
    const blockStates = getBlockStates();
    if (!blockStates) return null;

    ensureLineMappings(blockStates);
    if (!cachedLineToBlock) return null;

    const blockIdx = cachedLineToBlock.get(line);
    if (blockIdx === undefined) return null;

    const blockState = blockStates[blockIdx];
    if (!blockState) return null;

    const row = measureBlockLine(blockState, line);
    return { x: row.x, y: row.y, height: row.height };
  };

  /**
   * The content facade reports the translated origin, including scrolling.
   * Subtract it to recover coordinates suitable for scrollTo().
   */
  const scrollSurfaceY = (): number => scrollBox.content.y;

  /**
   * Layout y of `line` within the scroll surface — the y `scrollBox.scrollTo`
   * targets. Earlier version normalized to `firstBlock.y`, which silently
   * subtracted the first child's top margin (heading marginTop=2 etc.) so
   * cursor scroll targets came out 2-3 rows short; trailing-list bullets
   * dropped below the viewport whenever a narrow pane (sidebar mode) wrapped
   * the list and pulled scrollHeight tighter than the deficit.
   */
  const contentLineYForBlock = (
    line: number,
    blockStates: readonly MdvBlockState[],
    blockIdx: number,
  ): number => {
    const state = blockStates[blockIdx]!;
    const row = measureBlockLine(state, line);
    return Math.max(0, row.y - scrollSurfaceY());
  };

  const getContentLineY: GetContentLineY = (line: number): number | null => {
    const blockStates = getBlockStates();
    if (!blockStates || blockStates.length === 0) return null;

    ensureLineMappings(blockStates);
    if (!cachedLineToBlock) return null;

    const blockIdx = cachedLineToBlock.get(line);
    if (blockIdx !== undefined) {
      return contentLineYForBlock(line, blockStates, blockIdx);
    }

    // Line is unmapped (gap between blocks) — find nearest mapped line and extrapolate
    const maxSearch = 20;
    for (let delta = 1; delta <= maxSearch; delta++) {
      // Search downward first (closer to next block)
      const below = line + delta;
      const belowIdx = cachedLineToBlock.get(below);
      if (belowIdx !== undefined) {
        return contentLineYForBlock(below, blockStates, belowIdx) - delta;
      }
      // Then upward
      const above = line - delta;
      if (above >= 0) {
        const aboveIdx = cachedLineToBlock.get(above);
        if (aboveIdx !== undefined) {
          return contentLineYForBlock(above, blockStates, aboveIdx) + delta;
        }
      }
    }

    return null;
  };

  function setupHighlighting(
    getCursorState: () => CursorRenderState,
    cursorColor: string,
    selectionColor: string,
    codeBgColor: string,
    searchHighlightColor: string,
    bgColor: string,
    markdown: MdvMarkdownRenderable,
  ): { getLinePosition: GetLinePosition; getContentLineY: GetContentLineY } {
    currentMarkdown = markdown;

    // Pre-blended tints so OpenTUI's fillRect lays a fully opaque cell of
    // the visible blended color on top of an empty buffer; setting alpha
    // directly led to tint-as-darkened-color artifacts on every theme.
    const bgRGBA = RGBA.fromHex(bgColor);
    const cursorRGBA = RGBA.fromHex(cursorColor);
    const selectionRGBA = RGBA.fromHex(selectionColor);
    const codeBgRGBA = RGBA.fromHex(codeBgColor);
    const cursorTintRGBA = blendOver(cursorRGBA, bgRGBA, 0.22);
    const selectionTintRGBA = blendOver(selectionRGBA, bgRGBA, 0.28);
    // Variants blended over the code background — used when the active row
    // is inside a fenced block so the cursor/selection overlay preserves
    // the darker code-bg tone instead of replacing it with page-bg cells.
    const cursorTintCodeRGBA = blendOver(cursorRGBA, codeBgRGBA, 0.22);
    const selectionTintCodeRGBA = blendOver(selectionRGBA, codeBgRGBA, 0.28);
    const searchRGBA = blendOver(RGBA.fromHex(searchHighlightColor), bgRGBA, 0.55);

    // The scroll surface supplies geometry only. Paint on the document itself
    // so the hooks follow its lifetime and clip to the scrolling viewport.
    const isLineInCodeBlock = (line: number): boolean => {
      if (!cachedLineToBlock) return false;
      const blockIdx = cachedLineToBlock.get(line);
      if (blockIdx === undefined) return false;
      const spec = getBlockStates()?.[blockIdx]?.spec;
      return spec?.kind === "box" && spec.block === "code";
    };

    markdown.renderBefore = (buffer) => {
      if (currentContentLines.length === 0) return;

      const blockStates = getBlockStates();
      if (!blockStates) return;

      for (const blockState of blockStates) {
        if (blockState.spec.kind === "box" && blockState.spec.block === "code") {
          const r = blockState.renderable;
          let drawY = r.y;
          let drawHeight = r.height;

          if (drawY < 0) {
            drawHeight += drawY;
            drawY = 0;
          }

          if (drawHeight > 0) {
            buffer.fillRect(0, drawY, buffer.width, drawHeight, codeBgRGBA);
          }
        }
      }
    };

    markdown.renderAfter = (buffer) => {
      const state = getCursorState();
      if (currentContentLines.length === 0) return;

      // Pre-blended tint covers the active row without overpainting the
      // text. Past attempts at a left-edge bar tripped on text rendered at
      // x=0 (sidebar entries and indented content alike) — the bar covered
      // the first characters. Tint alone reads clean across both panes.
      const drawRowMarker = (line: number, tint: InstanceType<typeof RGBA>) => {
        const pos = getLinePosition(line);
        if (!pos) return;

        let y = Math.floor(pos.y);
        let height = Math.ceil(pos.height);

        if (y < 0) {
          height += y;
          y = 0;
        }

        if (height <= 0) return;

        buffer.fillRect(0, y, buffer.width, height, tint);
      };

      // Draw search match highlights (before cursor so cursor overlays)
      for (const match of state.searchMatches) {
        const pos = getLinePosition(match.line);
        if (!pos) continue;

        let y = Math.floor(pos.y);
        if (y < 0) continue;

        const x = pos.x + match.col;
        const width = match.length;
        if (x < buffer.width && width > 0) {
          buffer.fillRect(x, y, Math.min(width, buffer.width - x), 1, searchRGBA);
        }
      }

      if (state.mode === "visual") {
        for (let line = state.selectionStart; line <= state.selectionEnd; line++) {
          drawRowMarker(line, isLineInCodeBlock(line) ? selectionTintCodeRGBA : selectionTintRGBA);
        }
      } else if (state.mode === "cursor") {
        drawRowMarker(
          state.cursorLine,
          isLineInCodeBlock(state.cursorLine) ? cursorTintCodeRGBA : cursorTintRGBA,
        );
      }
    };

    return { getLinePosition, getContentLineY };
  }

  function reloadContent(document: ParsedDocument, newContentLines: string[]): void {
    if (!currentMarkdown) {
      throw new Error("reloadContent called before setupHighlighting wired the markdown ref");
    }

    currentMarkdown.document = document;
    currentContentLines = newContentLines;
    invalidateLineMappings();

    // Reset scroll so the new file starts at the top, matching the previous
    // (rebuild-on-reload) behavior.
    scrollBox.scrollTo(0);
  }

  const isLineCursorable = (line: number): boolean => {
    const blockStates = getBlockStates();
    // Pre-render or torn-down state — allow every line so the cursor isn't
    // stranded before the first paint populates _blockStates.
    if (!blockStates) return true;
    ensureLineMappings(blockStates);
    if (!cachedLineToBlock?.has(line)) return false;
    // Block-mapped but the source line is whitespace-only (e.g. trailing
    // blanks inside a token's `raw`, or interior blanks in a blockquote /
    // code block). Treat those the same as gap lines — visually empty,
    // nothing to anchor a cursor highlight on.
    const text = currentContentLines[line];
    if (text === undefined) return false;
    return text.trim().length > 0;
  };

  // Resolve a reading position only when entering cursor/selection or searching,
  // never per scroll tick. A single wrapped line may span the entire viewport.
  const getVisibleLine = (edge: "first" | "last" = "first"): number | null => {
    const blocks = getBlockStates();
    if (!blocks) return null;
    const top = scrollBox.viewport.y;
    const bottom = top + scrollBox.viewport.height;
    const first = edge === "first";
    ensureLineMappings(blocks);
    if (!cachedLineToBlock) return null;
    // The map is populated in source order. Retain line numbers, never
    // coordinates: wrapping and scrolling change those between keypresses.
    const lines = (mappedLines ??= Array.from(cachedLineToBlock.keys()));
    let lo = 0;
    let hi = lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const row = getLinePosition(lines[mid]!)!;
      if (first ? row.y + row.height <= top : row.y < bottom) lo = mid + 1;
      else hi = mid;
    }
    const step = first ? 1 : -1;
    for (let i = first ? lo : lo - 1; i >= 0 && i < lines.length; i += step) {
      const line = lines[i]!;
      const row = getLinePosition(line)!;
      if (row.y >= bottom || row.y + row.height <= top) break;
      if (row.height > 0 && isLineCursorable(line)) return line;
    }
    return null;
  };

  return {
    container,
    scrollBox,
    setupHighlighting,
    reloadContent,
    isLineCursorable,
    getVisibleLine,
  };
}
