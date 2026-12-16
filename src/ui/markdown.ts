/** Mount shared terminal Specs and expose block positions for cursor/selection. */
import type { ParsedDocument } from "../markdown.js";
import { BoxRenderable, type Renderable, type RenderContext } from "@opentui/core";
import type { BoxOptions } from "@opentui/core";
import { layoutDocument, type RenderNode, type RenderNodeContext } from "../render/document.js";
import type { Spec } from "../render/spec.js";
import { mountSpec, type MountIndex } from "../render/mount.js";

/** The callback describes a block as a Spec. Only mountSpec creates its widgets. */
export type MdvRenderNodeContext = RenderNodeContext;
export type MdvRenderNode = RenderNode;

/** Pair the description (source lines) with its live view (screen geometry). */
export interface MdvBlockState {
  renderable: Renderable;
  spec: Spec;
}

export interface MdvMarkdownOptions extends BoxOptions {
  document: ParsedDocument;
  conceal?: boolean;
  renderNode?: MdvRenderNode;
}

export class MdvMarkdownRenderable extends BoxRenderable {
  private _document: ParsedDocument;
  private _conceal = true;
  private _renderNode?: MdvRenderNode;
  private _blockStates: MdvBlockState[] = [];
  private readonly index: MountIndex = { codeBlocks: [], labels: new Map() };

  /** Includes nested fences. Read positions from the live boxes at paint time. */
  get codeBlocks(): readonly BoxRenderable[] {
    return this.index.codeBlocks;
  }

  get searchLabels() {
    return this.index.labels;
  }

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
    this._document = options.document;
    this._conceal = options.conceal ?? true;
    this._renderNode = options.renderNode;
    this.rebuild();
  }

  get document(): ParsedDocument {
    return this._document;
  }
  set document(value: ParsedDocument) {
    if (value === this._document) return;
    this._document = value;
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

  /** Reflow at a new width or with new diagrams, retaining the parsed document. */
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
      // destroy() alone detaches descendants but leaves them registered
      // with the renderer until the entire session ends.
      block.renderable.destroyRecursively();
    }
    this._blockStates = [];
    this.index.codeBlocks.length = 0;
    this.index.labels.clear();

    if (!this._renderNode) return;

    for (const spec of layoutDocument(this._document, this._renderNode, this._conceal)) {
      const renderable = mountSpec(this.ctx, spec, this.index);
      this.add(renderable);
      this._blockStates.push({ renderable, spec });
    }
  }
}
