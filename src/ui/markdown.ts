/** Mount shared terminal Specs and expose block positions for cursor/selection. */
import { DEFAULT_DIALECT, type Dialect } from "../dialect.js";
import { BoxRenderable, type Renderable, type RenderContext } from "@opentui/core";
import type { BoxOptions } from "@opentui/core";
import { documentToSpecs, type RenderNode, type RenderNodeContext } from "../render/document.js";
import type { Spec } from "../render/spec.js";
import { mountSpec } from "../render/mount.js";

/** The callback describes a block as a Spec. Only mountSpec creates its widgets. */
export type MdvRenderNodeContext = RenderNodeContext;
export type MdvRenderNode = RenderNode;

/** Pair the description (source lines) with its live view (screen geometry). */
export interface MdvBlockState {
  renderable: Renderable;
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
   * Blocks in source order for measurement and overlays. Read this getter
   * again after a rebuild: the old array refers to destroyed renderables.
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
   * Keep the document container and its paint hooks, but replace every
   * block. There is no tree diff. Cursor and search updates use the live
   * blocks in container.ts instead of calling this method.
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
