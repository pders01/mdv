import type { Root, RootContent } from "mdast";

export interface CodeBlock {
  /** Fence language tag (e.g. "ts", "mermaid"). Empty string when none specified. */
  lang: string;
  /** Raw source between the fence markers. */
  text: string;
}

/** Walk the existing tree in source order, including nested quotes and lists. */
export function walkCodeFences(tree: Root, callback: (block: CodeBlock) => void): void {
  visit(tree, (node) => {
    if (node.type === "code") callback({ lang: node.lang ?? "", text: node.value });
  });
}

/** Block math uses the same syntax foreground and background as code. */
export function hasCodeSurface(tree: Root): boolean {
  let found = false;
  visit(tree, () => {
    found = true;
  });
  return found;
}

function visit(node: Root | RootContent, cb: (block: RootContent) => void): void {
  if (node.type === "code" || node.type === "math") {
    cb(node);
    return;
  }
  // These subtrees only contain inline content, never fenced blocks.
  if (node.type === "paragraph" || node.type === "heading" || node.type === "table") return;
  if ("children" in node) {
    for (const child of node.children) visit(child, cb);
  }
}
