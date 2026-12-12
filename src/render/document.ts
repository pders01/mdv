/** Layout depends on presentation inputs, not on the lifetime of the parser. */
import type { Definition, FootnoteDefinition, Parent, Root, RootContent } from "mdast";
import type { ParsedDocument } from "../markdown.js";
import type { BlockTag, BoxSpec, SourceSpan, Spec } from "./spec.js";

export interface References {
  defs: ReadonlyMap<string, Definition>;
  footnotes: ReadonlyMap<string, number>;
}

export interface RenderNodeContext {
  conceal: boolean;
  dialect: ParsedDocument["dialect"];
  references: References;
  /** The preceding visible block, skipping hidden definitions and frontmatter. */
  previousBlock?: BlockTag;
}

export type RenderNode = (node: RootContent, context: RenderNodeContext) => Spec | null | undefined;
/** Containers own indentation and spacing. Children use the same block renderer. */
export type RenderChild = (node: RootContent, inset: number) => BoxSpec | null;

export function sourceSpan(node: RootContent): SourceSpan {
  const start = (node.position?.start.line ?? 1) - 1;
  return { start, end: (node.position?.end.line ?? start + 1) - 1 };
}

/** Walk the original nodes. Only the Specs are mutable during layout. */
export function layoutDocument(
  document: ParsedDocument,
  renderNode: RenderNode,
  conceal = true,
): Spec[] {
  const specs: Spec[] = [];
  const context: RenderNodeContext = {
    conceal,
    dialect: document.dialect,
    references: collectReferences(document.tree),
  };
  for (const node of document.tree.children) {
    const spec = renderNode(node, context);
    if (!spec) continue;
    spec.source = sourceSpan(node);
    specs.push(spec);
    if (spec.kind === "box" && spec.block) context.previousBlock = spec.block;
  }
  return specs;
}

/** Resolve references before layout so forward references work. Definition
 * order must not override earlier links or renumber notes in the text. */
export function collectReferences(root: Root): References {
  const defs: Map<string, Definition> = new Map();
  const footnotes: Map<string, number> = new Map();
  const notes = new Map<string, FootnoteDefinition>();

  function visit(parent: Parent, inNote = false) {
    for (const node of parent.children) {
      if (node.type === "definition" && !defs.has(node.identifier)) {
        defs.set(node.identifier, node);
      }
      if (node.type === "footnoteDefinition" && !notes.has(node.identifier)) {
        notes.set(node.identifier, node);
      }
      if (!inNote && node.type === "footnoteReference" && !footnotes.has(node.identifier)) {
        footnotes.set(node.identifier, footnotes.size + 1);
      }
      if ("children" in node) visit(node, inNote || node.type === "footnoteDefinition");
    }
  }

  visit(root);
  // As in HTML, follow references inside notes after numbering the body.
  // Map iteration includes newly discovered notes, even for cyclic references.
  for (const id of footnotes.keys()) {
    const note = notes.get(id);
    if (note) visit(note);
  }
  // The terminal keeps unused definitions visible at their source location.
  for (const id of notes.keys()) {
    if (!footnotes.has(id)) footnotes.set(id, footnotes.size + 1);
  }
  return { defs, footnotes };
}
