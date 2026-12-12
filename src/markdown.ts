/** One syntax configuration for every projection. Callers add presentation plugins. */
import { unified } from "unified";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkMath from "remark-math";
import wikiLink from "remark-wiki-link";
import remarkDeflist from "remark-deflist";
import remarkDirective from "remark-directive";
import remarkMarkers from "remark-flexible-markers";
import remarkSupersub from "remark-supersub";
import { gfmProtocolLinks } from "./util/gfm-protocol-links.js";
import { restoreBareDirectives } from "./util/restore-bare-directives.js";
import { DEFAULT_DIALECT, type Dialect } from "./dialect.js";

export function createParser(dialect: Dialect) {
  const parser = unified().use(remarkParse);
  if (dialect === "extended") parser.use(remarkFrontmatter, ["yaml", "toml"]);
  // Only extended syntax reserves a single tilde for subscripts.
  if (dialect !== "commonmark") parser.use(remarkGfm, { singleTilde: dialect === "gfm" });
  if (dialect === "gfm") parser.use(gfmProtocolLinks);
  if (dialect === "extended") {
    parser
      .use(remarkMath)
      .use(wikiLink, { aliasDivider: "|" })
      .use(remarkDeflist)
      .use(remarkDirective)
      .use(restoreBareDirectives)
      .use(remarkMarkers)
      .use(remarkSupersub);
  }
  return parser;
}

const parsers = new Map<Dialect, ReturnType<typeof createParser>>();

/** One source revision. After remark's transforms, consumers only read the tree. */
export interface ParsedDocument {
  readonly source: string;
  readonly dialect: Dialect;
  readonly tree: Root;
}

export function parseDocument(source: string, dialect: Dialect = DEFAULT_DIALECT): ParsedDocument {
  let parser = parsers.get(dialect);
  if (!parser) {
    parser = createParser(dialect);
    parsers.set(dialect, parser);
  }
  // Transforms such as bare-directive restoration need the original source.
  const tree = parser.runSync(parser.parse(source), source) as Root;
  return { source, dialect, tree };
}
