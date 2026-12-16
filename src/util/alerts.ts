/** Block directives and GitHub-style alerts share the same five kinds. */
const kinds = ["note", "tip", "important", "warning", "caution"] as const;
export type AlertKind = (typeof kinds)[number];

export function alertKind(name: string): AlertKind | undefined {
  const lower = name.toLowerCase();
  return kinds.find((kind) => kind === lower);
}
