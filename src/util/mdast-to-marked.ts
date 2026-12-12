/**
 * mdast → marked-shaped token converter.
 *
 * Bridges the unified parser into the existing TUI rendering layer.
 * `src/rendering/*` and OpenTUI integrations all consume `marked.Token`
 * shapes; rather than rewrite every renderer to accept mdast (a separate,
 * later effort), we translate the mdast tree into the same shape `marked`
 * would have produced.
 *
 * Each layout translates the same read-only tree into fresh tokens.
 * Inline trees are walked bottom-up so the resulting `tokens` array on each
 * block matches what marked.lex would emit, including the `text` field
 * (concatenated raw text, used by some renderers as a quick path).
 *
 * Coverage matches the actual rendering surface:
 *   block: heading, paragraph, list (incl GFM tasks), code, blockquote,
 *          table (GFM), thematicBreak, html, definition (link refs)
 *   inline: text, escape, strong/emphasis, codespan, link/image (incl
 *           reference forms), break (hard), del (GFM), html
 *
 * Footnote / wiki-link / directive plugins extend mdast beyond this set;
 * they need their own block-handler entries when introduced.
 */

import type {
  Root,
  RootContent,
  Parent,
  PhrasingContent,
  Heading,
  Paragraph,
  List,
  ListItem,
  Code,
  Blockquote,
  Table,
  TableRow,
  Html,
  Definition,
  Text,
  Emphasis,
  Strong,
  Delete,
  InlineCode,
  Link,
  Image,
  LinkReference,
  ImageReference,
  Break,
  FootnoteReference,
  FootnoteDefinition,
} from "mdast";
import type { DescriptionList } from "./mdast-extensions.js";
import type { Token } from "marked";
import type { Dialect } from "../dialect.js";
import type { ParsedDocument } from "../markdown.js";

interface MarkedListItem {
  type: "list_item";
  raw: string;
  task: boolean;
  checked?: boolean;
  loose: boolean;
  text: string;
  tokens: Token[];
}

/** Definition lookup table keyed by normalized identifier (mdast convention). */
type DefMap = Map<string, { url: string; title?: string }>;

/** Footnote identifier → 1-based index in reference order, used to render
 *  references as `[N]` and definitions as `[N]: ...` without hash links. */
type FootnoteMap = Map<string, number>;

export interface ConvertContext {
  defs: DefMap;
  footnotes: FootnoteMap;
  dialect: Dialect;
  /**
   * Raw source content; used by renderers that need exact source spans
   * (today: blockquote, so interior blank `>` lines survive the
   * mdast→token translation and the per-source-line count matches the
   * rendered row count for cursor math).
   */
  source: string;
}

export function* documentBlocks({ tree: root, source, dialect }: ParsedDocument) {
  const ctx: ConvertContext = {
    ...collectReferences(root),
    dialect,
    source,
  };
  // Pair positions before dropping hidden nodes (e.g. YAML frontmatter).
  for (const node of root.children) {
    const token = convertBlock(node, ctx);
    if (token) yield { token, position: node.position };
  }
}

/**
 * Extract the verbatim source slice for an mdast node given the original
 * content. Returns empty string when offsets are missing.
 */
function nodeSource(
  node: { position?: { start?: { offset?: number }; end?: { offset?: number } } },
  source: string,
): string {
  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  if (start === undefined || end === undefined) return "";
  return source.slice(start, end);
}

/** Resolve references before layout so forward references work. Definition
 * order must not override earlier links or renumber notes in the text. */
function collectReferences(root: Root) {
  const defs: DefMap = new Map();
  const footnotes: FootnoteMap = new Map();
  const notes = new Map<string, FootnoteDefinition>();

  function visit(parent: Parent, inNote = false) {
    for (const node of parent.children) {
      if (node.type === "definition" && !defs.has(node.identifier)) {
        defs.set(node.identifier, { url: node.url, title: node.title ?? undefined });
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

function convertBlock(node: RootContent, ctx: ConvertContext): Token | null {
  switch (node.type) {
    case "heading":
      return headingToken(node as Heading, ctx);
    case "paragraph":
      return paragraphToken(node as Paragraph, ctx);
    case "list":
      return listToken(node as List, ctx);
    case "code":
      return codeToken(node as Code);
    case "blockquote":
      return blockquoteToken(node as Blockquote, ctx);
    case "table":
      return tableToken(node as Table, ctx);
    case "thematicBreak":
      return { type: "hr", raw: "---\n" } as unknown as Token;
    case "math": {
      const m = node as { type: "math"; value: string; meta?: string | null };
      return {
        type: "code",
        raw: "",
        lang: "math",
        text: m.value,
      } as unknown as Token;
    }
    case "html":
      return htmlToken(node as Html);
    case "definition":
      return definitionToken(node as Definition);
    case "footnoteDefinition":
      return footnoteDefinitionToken(node as FootnoteDefinition, ctx);
    case "descriptionlist":
      return descriptionListToken(node, ctx);
    case "containerDirective":
    case "leafDirective":
      return directiveToken(node as DirectiveNode, ctx);
    default:
      return null;
  }
}

function headingToken(node: Heading, ctx: ConvertContext): Token {
  const tokens = node.children.map((c) => convertInline(c, ctx));
  const text = tokens.map((t) => extractText(t)).join("");
  return {
    type: "heading",
    raw: "",
    depth: node.depth,
    text,
    tokens,
  } as unknown as Token;
}

function paragraphToken(node: Paragraph, ctx: ConvertContext): Token {
  const tokens = node.children.map((c) => convertInline(c, ctx));
  const text = tokens.map((t) => extractText(t)).join("");
  return {
    type: "paragraph",
    raw: "",
    text,
    tokens,
  } as unknown as Token;
}

function listToken(node: List, ctx: ConvertContext): Token {
  const items: MarkedListItem[] = node.children.map((li) => listItemToken(li, ctx, !!node.spread));
  return {
    type: "list",
    raw: "",
    ordered: !!node.ordered,
    start: typeof node.start === "number" ? node.start : "",
    loose: !!node.spread,
    items,
  } as unknown as Token;
}

function listItemToken(node: ListItem, ctx: ConvertContext, parentSpread: boolean): MarkedListItem {
  // mdast list items have block children. Marked's tight-item shape wraps
  // the inline children in a single `text` token whose `.tokens` array
  // holds the inlines:
  //   tokens: [{ type: "text", text, tokens: [strong, codespan, ...] }]
  // The renderer in `src/rendering/list.ts` looks for that wrapper to
  // pull inline segments. Flattening the inlines to the top level —
  // which an earlier version did — silently drops everything past the
  // first source line because the fallback `item.text.split("\n")[0]`
  // only kept one line for paragraphs that wrapped in source.
  // Loose / multi-block items keep their block tokens (matches marked).
  const blockChildren = node.children;
  let tokens: Token[];
  if (
    !parentSpread &&
    !node.spread &&
    blockChildren.length === 1 &&
    blockChildren[0]!.type === "paragraph"
  ) {
    const p = blockChildren[0] as Paragraph;
    const inline = p.children.map((c) => convertInline(c, ctx));
    const flatText = inline.map(extractText).join("");
    tokens = [
      {
        type: "text",
        raw: flatText,
        text: flatText,
        tokens: inline,
      } as unknown as Token,
    ];
  } else {
    tokens = blockChildren.map((c) => convertBlock(c, ctx)).filter((t): t is Token => t !== null);
  }
  const text = tokens.map((t) => extractText(t)).join("");
  const task = typeof node.checked === "boolean";
  const item: MarkedListItem = {
    type: "list_item",
    raw: "",
    task,
    loose: parentSpread || !!node.spread,
    text,
    tokens,
  };
  if (task) item.checked = !!node.checked;
  return item;
}

function codeToken(node: Code): Token {
  return {
    type: "code",
    raw: "",
    lang: node.lang ?? "",
    text: node.value,
  } as unknown as Token;
}

function blockquoteToken(node: Blockquote, ctx: ConvertContext): Token {
  const alert = ctx.dialect === "extended" ? readAlert(node) : null;
  const blockStart = (node.position?.start.line ?? 1) - 1;
  const blockEnd = (node.position?.end.line ?? blockStart + 1) - 1;
  const tokens: Token[] = [];
  const tokenLines: Array<{ start: number; end: number }> = [];
  for (const c of alert?.children ?? node.children) {
    const converted = convertBlock(c, ctx);
    if (!converted) continue;
    tokens.push(converted);
    const start = (c.position?.start.line ?? blockStart + 1) - 1;
    const end = (c.position?.end.line ?? start + 1) - 1;
    tokenLines.push({ start, end });
  }
  const text = tokens.map((t) => extractText(t)).join("\n");
  return {
    type: "blockquote",
    raw: nodeSource(node, ctx.source),
    text,
    tokens,
    tokenLines,
    blockStartLine: blockStart,
    blockEndLine: blockEnd,
    ...(alert ? { alertKind: alert.kind } : {}),
  } as unknown as Token;
}

/** Recognized GitHub alert kinds. Lower-case for renderer dispatch. */
export type AlertKind = "note" | "tip" | "important" | "warning" | "caution";

/**
 * The marker is presentation syntax. Copy only the affected paragraph and
 * text node so a later layout still sees the marker in the original tree.
 */
function readAlert(node: Blockquote) {
  const first = node.children[0];
  if (first?.type !== "paragraph") return null;
  const marker = first.children[0];
  if (marker?.type !== "text") return null;
  const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?=\s|$)(?:\r?\n)?/.exec(marker.value);
  if (!match) return null;

  const value = marker.value.slice(match[0].length);
  const children = first.children.slice(1);
  if (value) children.unshift({ ...marker, value });
  return {
    kind: match[1]!.toLowerCase() as AlertKind,
    children: [{ ...first, children }, ...node.children.slice(1)],
  };
}

function tableToken(node: Table, ctx: ConvertContext): Token {
  const align = (node.align ?? []).map((a) => (a === null ? null : a));
  const headerRow = node.children[0] as TableRow | undefined;
  const bodyRows = node.children.slice(1) as TableRow[];
  const header = headerRow
    ? headerRow.children.map((cell) => ({
        text: cell.children.map((c) => extractText(convertInline(c, ctx))).join(""),
        tokens: cell.children.map((c) => convertInline(c, ctx)),
      }))
    : [];
  const rows = bodyRows.map((row) =>
    row.children.map((cell) => ({
      text: cell.children.map((c) => extractText(convertInline(c, ctx))).join(""),
      tokens: cell.children.map((c) => convertInline(c, ctx)),
    })),
  );
  return {
    type: "table",
    raw: "",
    align,
    header,
    rows,
  } as unknown as Token;
}

function htmlToken(node: Html): Token {
  return {
    type: "html",
    raw: node.value,
    block: true,
    text: node.value,
  } as unknown as Token;
}

function definitionToken(node: Definition): Token {
  return {
    type: "def",
    raw: "",
    label: node.label ?? node.identifier,
    href: node.url,
    title: node.title ?? "",
  } as unknown as Token;
}

function convertInline(node: PhrasingContent, ctx: ConvertContext): Token {
  switch (node.type) {
    case "text":
      return {
        type: "text",
        raw: (node as Text).value,
        text: (node as Text).value,
      } as unknown as Token;
    case "emphasis": {
      const e = node as Emphasis;
      const tokens = e.children.map((c) => convertInline(c, ctx));
      return {
        type: "em",
        raw: "",
        text: tokens.map(extractText).join(""),
        tokens,
      } as unknown as Token;
    }
    case "strong": {
      const s = node as Strong;
      const tokens = s.children.map((c) => convertInline(c, ctx));
      return {
        type: "strong",
        raw: "",
        text: tokens.map(extractText).join(""),
        tokens,
      } as unknown as Token;
    }
    case "delete": {
      const d = node as Delete;
      const tokens = d.children.map((c) => convertInline(c, ctx));
      return {
        type: "del",
        raw: "",
        text: tokens.map(extractText).join(""),
        tokens,
      } as unknown as Token;
    }
    case "inlineCode": {
      const c = node as InlineCode;
      return {
        type: "codespan",
        raw: "",
        text: c.value,
      } as unknown as Token;
    }
    case "link": {
      const l = node as Link;
      const tokens = l.children.map((c) => convertInline(c, ctx));
      return {
        type: "link",
        raw: "",
        href: l.url,
        title: l.title ?? "",
        text: tokens.map(extractText).join(""),
        tokens,
      } as unknown as Token;
    }
    case "image": {
      const i = node as Image;
      return {
        type: "image",
        raw: "",
        href: i.url,
        title: i.title ?? "",
        text: i.alt ?? "",
      } as unknown as Token;
    }
    case "linkReference": {
      const lr = node as LinkReference;
      const def = ctx.defs.get(lr.identifier);
      const tokens = lr.children.map((c) => convertInline(c, ctx));
      const text = tokens.map(extractText).join("");
      if (!def) {
        // Unresolved ref → treat as plain text (label kept literal).
        return { type: "text", raw: text, text } as unknown as Token;
      }
      return {
        type: "link",
        raw: "",
        href: def.url,
        title: def.title ?? "",
        text,
        tokens,
      } as unknown as Token;
    }
    case "imageReference": {
      const ir = node as ImageReference;
      const def = ctx.defs.get(ir.identifier);
      if (!def) {
        return { type: "text", raw: ir.alt ?? "", text: ir.alt ?? "" } as unknown as Token;
      }
      return {
        type: "image",
        raw: "",
        href: def.url,
        title: def.title ?? "",
        text: ir.alt ?? "",
      } as unknown as Token;
    }
    case "break":
      void (node as Break);
      return { type: "br", raw: "\n" } as unknown as Token;
    case "html":
      return {
        type: "html",
        raw: (node as Html).value,
        block: false,
        text: (node as Html).value,
      } as unknown as Token;
    case "footnoteReference": {
      const fr = node as FootnoteReference;
      const n = ctx.footnotes.get(fr.identifier);
      const label = n != null ? `[${n}]` : `[^${fr.identifier}]`;
      return { type: "text", raw: label, text: label } as unknown as Token;
    }
    case "inlineMath": {
      // Best-effort TUI rendering: surface the LaTeX source verbatim,
      // wrapped in `$…$` so it's still recognizable. The server gets full
      // KaTeX rendering via rehype-katex; the terminal is plain text only.
      const im = node as { type: "inlineMath"; value: string };
      const text = `$${im.value}$`;
      return { type: "codespan", raw: "", text } as unknown as Token;
    }
    case "mark":
    case "subscript":
    case "superscript": {
      const tokens = node.children.map((c) => convertInline(c, ctx));
      const text = tokens.map(extractText).join("");
      return { type: node.type, raw: "", text, tokens };
    }
    case "textDirective": {
      // Inline directive `:name[content]` — render content as plain text.
      // Surfaces the directive's children without the `:name` wrapper, so
      // the TUI doesn't show `:emoji[smile]` as literal punctuation.
      const td = node as { type: "textDirective"; children?: PhrasingContent[] };
      const tokens = (td.children ?? []).map((c) => convertInline(c, ctx));
      const text = tokens.map(extractText).join("");
      return { type: "text", raw: text, text } as unknown as Token;
    }
    case "wikiLink": {
      // Obsidian-style `[[Page]]` / `[[Page|Label]]`. The plugin populates
      // `value` (target) and `data.alias` (display label, defaults to value
      // when no `|` divider). For the TUI we render it as a link to the
      // permalink slug — same behavior as the server's hast output.
      const text = node.data?.alias ?? node.value;
      const slug = node.data?.permalink ?? node.value;
      return {
        type: "link",
        raw: "",
        href: `#/page/${slug}`,
        title: "",
        text,
        tokens: [{ type: "text", raw: text, text } as unknown as Token],
      } as unknown as Token;
    }
    default:
      return {
        type: "text",
        raw: "",
        text: "",
      } as unknown as Token;
  }
}

/**
 * Render a footnote definition as a paragraph prefixed with `[N] `. The
 * server's HTML output gets a proper `<section>` with backrefs via
 * remark-gfm; the TUI fallback is a plain bottom-of-page paragraph since
 * terminal rendering has no concept of intra-document anchors.
 */
function footnoteDefinitionToken(node: FootnoteDefinition, ctx: ConvertContext): Token {
  const n = ctx.footnotes.get(node.identifier);
  const prefix = n != null ? `[${n}] ` : `[^${node.identifier}] `;
  // Inline children of the first paragraph (footnotes are nearly always
  // single-paragraph in practice).
  const firstPara = node.children[0];
  const tokens: Token[] = [{ type: "text", raw: prefix, text: prefix } as unknown as Token];
  if (firstPara && firstPara.type === "paragraph") {
    for (const child of firstPara.children) {
      tokens.push(convertInline(child, ctx));
    }
  }
  const text = tokens.map(extractText).join("");
  return {
    type: "paragraph",
    raw: "",
    text,
    tokens,
  } as unknown as Token;
}

function extractText(token: Token): string {
  const t = token as Token & { text?: string };
  return typeof t.text === "string" ? t.text : "";
}

interface DirectiveNode {
  type: "containerDirective" | "leafDirective" | "textDirective";
  name: string;
  children?: unknown[];
}

/**
 * `remark-deflist` produces `descriptionlist` containers with alternating
 * `descriptionterm` / `descriptiondetails` children. Flatten into a list
 * of `{term, defs[]}` pairs so the renderer can print
 *   Term
 *     Definition 1
 *     Definition 2
 * without needing a new mdast walker.
 */
function descriptionListToken(node: DescriptionList, ctx: ConvertContext): Token {
  const items: Array<{ term: Token[]; defs: Token[][] }> = [];
  let current: { term: Token[]; defs: Token[][] } | null = null;
  for (const child of node.children) {
    const tokens = (child.children ?? []).map((c) => convertInline(c, ctx));
    if (child.type === "descriptionterm") {
      current = { term: tokens, defs: [] };
      items.push(current);
    } else if (current) {
      current.defs.push(tokens);
    }
  }
  return {
    type: "deflist",
    raw: "",
    items,
  } as unknown as Token;
}

/**
 * `:::name` containers and `::name` leafs from `remark-directive`. Names
 * matching GFM alert kinds map onto the alert path so directive users get
 * the same coloured rendering. Other names render as a labelled
 * blockquote (the name appears as a bold header above the body).
 */
function directiveToken(node: DirectiveNode, ctx: ConvertContext): Token {
  const alertKind = (["note", "tip", "important", "warning", "caution"] as const).find(
    (k) => k === node.name.toLowerCase(),
  );

  const tokens = (node.children ?? [])
    .map((c) => convertBlock(c as RootContent, ctx))
    .filter((t): t is Token => t !== null);

  if (alertKind) {
    return {
      type: "blockquote",
      raw: "",
      text: tokens.map(extractText).join("\n"),
      tokens,
      alertKind,
    } as unknown as Token;
  }

  // Labelled blockquote: prepend a bold header paragraph naming the
  // directive so the reader can tell it apart from a regular quote.
  const header = {
    type: "paragraph",
    raw: "",
    text: node.name,
    tokens: [
      {
        type: "strong",
        raw: "",
        text: node.name,
        tokens: [{ type: "text", raw: node.name, text: node.name }],
      },
    ],
  } as unknown as Token;

  const body = [header, ...tokens];
  return {
    type: "blockquote",
    raw: "",
    text: body.map(extractText).join("\n"),
    tokens: body,
  } as unknown as Token;
}
