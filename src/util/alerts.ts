import type { Blockquote } from "mdast";

/** Block directives and GitHub-style alerts share the same five kinds. */
const kinds = ["note", "tip", "important", "warning", "caution"] as const;
export type AlertKind = (typeof kinds)[number];

export function alertKind(name: string): AlertKind | undefined {
  const lower = name.toLowerCase();
  return kinds.find((kind) => kind === lower);
}

/**
 * The marker is presentation syntax. Copy only the affected paragraph and
 * text node so a later layout still sees the marker in the original tree.
 */
export function readAlert(node: Blockquote) {
  const first = node.children[0];
  if (first?.type !== "paragraph") return null;
  const marker = first.children[0];
  if (marker?.type !== "text") return null;
  const match = /^\[!([a-z]+)\][ \t]*(?:\r?\n)?/i.exec(marker.value);
  const kind = match && alertKind(match[1]!);
  if (!kind) return null;

  const value = marker.value.slice(match[0].length);
  const children = first.children.slice(1);
  if (value) children.unshift({ ...marker, value });
  else if (children[0]?.type === "break") children.shift();
  return {
    kind,
    children: children.length
      ? [{ ...first, children }, ...node.children.slice(1)]
      : node.children.slice(1),
  };
}
