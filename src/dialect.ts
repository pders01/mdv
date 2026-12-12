/** Keep CLI validation independent of the parser and renderer imports. */
export type Dialect = "commonmark" | "gfm" | "extended";
export const DEFAULT_DIALECT: Dialect = "extended";

export function parseDialect(value: string): Dialect {
  if (value === "commonmark" || value === "gfm" || value === "extended") return value;
  throw new Error("--dialect must be commonmark, gfm, or extended");
}
