import type { Root } from "mdast";

export interface CodeBlock {
  /** Fence language tag (e.g. "ts", "mermaid"). Empty string when none specified. */
  lang: string;
  /** Raw source between the fence markers. */
  text: string;
}

/** Walk the existing tree in source order, including nested quotes and lists. */
export function walkCodeFences(tree: Root, callback: (block: CodeBlock) => void): void {
  visit(tree, callback);
}

function visit(
  node: { type?: string; children?: unknown[]; lang?: string | null; value?: string },
  cb: (block: CodeBlock) => void,
): void {
  if (node.type === "code") {
    cb({ lang: node.lang ?? "", text: node.value ?? "" });
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      visit(child as { type?: string; children?: unknown[] }, cb);
    }
  }
}
