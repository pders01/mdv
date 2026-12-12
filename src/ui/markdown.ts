/** Mount shared terminal Specs and expose block positions for cursor/selection. */
import { DEFAULT_DIALECT, type Dialect } from "../dialect.js";
import { BoxRenderable, type Renderable, type RenderContext } from "@opentui/core";
import type { BoxOptions } from "@opentui/core";
import { documentToSpecs, type RenderNode, type RenderNodeContext } from "../render/document.js";
import type { Spec } from "../render/spec.js";
import { mountSpec } from "../render/mount.js";

/**
 * Subset of OpenTUI's `RenderNodeContext` that our renderers actually use.
 * `defaultRender` is here because the type signature `src/rendering/*`
 * accepts requires it; we never invoke it (every handler returns its own
 * Renderable) so a no-op stub is safe.
 *
 * `sourceLineStart` is the 0-indexed source line where the current block
 * begins, populated by `rebuild` before each `renderNode` call. Code
 * block emission uses it to set absolute `TextLine.sourceLine` values
 * so per-line measurement maps directly without post-hoc shifts.
 */
export type MdvRenderNodeContext = RenderNodeContext;
export type MdvRenderNode = RenderNode;

/**
 * Per-block state exposed via `MdvMarkdownRenderable.blockStates`.
 * Source-line ranges live on `spec.source` (always populated for
 * top-level blocks by `rebuild`). Block-kind dispatch reads
 * `spec.block`; the source token is not retained.
 */
export interface MdvBlockState {
  renderable: Renderable;
  /**
   * The spec the dispatcher emitted for this block. `spec.source`
   * carries the 0-indexed inclusive source-line range, set in
   * `rebuild` before mount.
   */
  spec: Spec;
}

export interface MdvMarkdownOptions extends BoxOptions {
  content?: string;
  dialect?: Dialect;
  conceal?: boolean;
  renderNode?: MdvRenderNode;
}

export class MdvMarkdownRenderable extends BoxRenderable {
  private readonly dialect: Dialect;
  private _content = "";
  private _conceal = true;
  private _renderNode?: MdvRenderNode;
  private _blockStates: MdvBlockState[] = [];

  /**
   * Per-block state in source order. Read by `container.ts` line-mapping,
   * cursor overlays, search, and measurement. Returned as the live array
   * so callers can pin a reference across reloads; treat as read-only.
   */
  get blockStates(): readonly MdvBlockState[] {
    return this._blockStates;
  }

  constructor(ctx: RenderContext, options: MdvMarkdownOptions) {
    super(ctx, {
      ...options,
      // BoxRenderable defaults to row layout; markdown is a vertical stack.
      flexDirection: "column",
    });
    this.dialect = options.dialect ?? DEFAULT_DIALECT;
    this._conceal = options.conceal ?? true;
    this._renderNode = options.renderNode;
    if (typeof options.content === "string") {
      this._content = options.content;
      this.rebuild();
    }
  }

  get content(): string {
    return this._content;
  }
  set content(value: string) {
    if (value === this._content) return;
    this._content = value;
    this.rebuild();
  }

  get conceal(): boolean {
    return this._conceal;
  }
  set conceal(value: boolean) {
    if (value === this._conceal) return;
    this._conceal = value;
    this.rebuild();
  }

  /**
   * Swap the renderNode and re-run rebuild. Used when something the
   * renderNode closure captured (e.g. content-pane width on sidebar
   * toggle) has changed and the existing children need to be re-laid
   * out against the new context.
   */
  setRenderNode(renderNode: MdvRenderNode): void {
    this._renderNode = renderNode;
    this.rebuild();
  }

  /**
   * Discard existing children + block states, re-parse content, mount fresh
   * children. Called on construction and on every `content` / `conceal`
   * mutation. Cheap enough at current document sizes that incremental reuse
   * isn't yet worth the complexity.
   */
  private rebuild(): void {
    for (const block of this._blockStates) {
      this.remove(block.renderable);
      block.renderable.destroy();
    }
    this._blockStates = [];

    if (!this._content || !this._renderNode) return;

    for (const spec of documentToSpecs(this._content, this._renderNode, {
      conceal: this._conceal,
      dialect: this.dialect,
    })) {
      const renderable = mountSpec(this.ctx, spec);
      this.add(renderable);
      this._blockStates.push({ renderable, spec });
    }
  }
}
