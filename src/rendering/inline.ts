/** Project mdast phrasing directly to styled terminal text. */
import type { PhrasingContent } from "mdast";
import { plainText } from "../render/spec.js";
import type { References } from "../render/document.js";
import type { DocumentColors, TextChunk } from "../types.js";
import { toSubscript, toSuperscript } from "./text.js";

interface Style {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  highlight?: boolean;
  link?: boolean;
  code?: boolean;
  image?: boolean;
  script?: "sub" | "sup";
}

/** A single inline tag has already been recognized by remark. Scan whole
 * attribute values so e.g. a title containing 'href="..."' is not a link. */
function attribute(raw: string, name: string) {
  const attributes = /\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/g;
  for (const [, key, double, single, bare] of raw.matchAll(attributes)) {
    if (key?.toLowerCase() === name) return double ?? single ?? bare;
  }
}

/** Headings and cells have their own typography and use link labels, not
 * destinations. They still need the same breaks, image alternatives and
 * character transformations as prose. */
export function inlineLabel(colors: DocumentColors, nodes: PhrasingContent[], refs: References) {
  // Most table cells are already plain labels. Avoid styling and then
  // immediately discarding thousands of single-text chunks.
  if (nodes.length === 1 && nodes[0]?.type === "text") return nodes[0].value;
  return plainText(inlineChunks(colors, nodes, refs, false));
}

export function inlineChunks(
  colors: DocumentColors,
  nodes: PhrasingContent[],
  refs: References,
  showUrls = true,
): TextChunk[] {
  const chunks: TextChunk[] = [];
  // Markdown styles are scoped by the tree. HTML tags are sibling nodes,
  // so count open tags locally, including repeated or overlapping ones.
  let tags: Map<string, number> | undefined;
  let href: string | undefined;
  const open = (tag: string) => tags?.has(tag) ?? false;

  const deleted = (style: Style) => style.strike || open("del") || open("s") || open("strike");

  function emit(value: string, style: Style) {
    if (!value) return;
    const link = style.link || open("a");
    const underline = open("ins") || open("u");
    const strikethrough = deleted(style);
    const script = style.script ?? (open("sub") ? "sub" : open("sup") ? "sup" : undefined);
    const text =
      script === "sub" ? toSubscript(value) : script === "sup" ? toSuperscript(value) : value;
    let fg = colors.fg;
    if (link) fg = colors.link;
    else if (style.code || open("code") || open("samp") || open("kbd"))
      fg = colors.inlineCode ?? colors.cyan;
    else if (style.image || strikethrough) fg = colors.gray;
    else if (style.highlight || open("mark")) fg = colors.yellow;
    else if (underline) fg = colors.green;
    chunks.push({
      text,
      fg,
      bold: style.bold || open("b") || open("strong"),
      italic: style.italic || open("i") || open("em"),
      ...(strikethrough ? { strikethrough: true } : {}),
      ...(link || underline ? { underline: true } : {}),
    });
  }

  function destination(style: Style, url?: string) {
    // A destination is muted, not part of the underlined label. It still
    // belongs to any deletion surrounding the whole link.
    if (url && showUrls) {
      chunks.push({ text: " (" + url + ")", fg: colors.gray, strikethrough: deleted(style) });
    }
  }

  function html(raw: string, style: Style) {
    const match = /^<(\/?)([\w-]+)(?=[\s/>])/.exec(raw);
    if (!match) return;
    const closing = Boolean(match[1]);
    const tag = match[2]!.toLowerCase();
    if (tag === "br") {
      if (!closing) emit("\n", style);
      return;
    }
    if (tag === "img") {
      const alt = attribute(raw, "alt");
      if (!closing)
        emit(alt === undefined ? "[image]" : "[" + alt + "]", { ...style, image: true });
      return;
    }
    if (raw.endsWith("/>")) return;
    tags ??= new Map();
    const count = tags.get(tag) ?? 0;
    if (closing && count <= 1) tags.delete(tag);
    else tags.set(tag, count + (closing ? -1 : 1));
    if (tag === "a") {
      if (closing) destination(style, href);
      href = closing ? undefined : attribute(raw, "href");
    }
  }

  function visit(children: PhrasingContent[], style: Style) {
    for (const node of children) {
      switch (node.type) {
        case "text":
          // remark has already decoded character references in prose.
          emit(node.value, style);
          break;
        case "break":
          emit("\n", style);
          break;
        case "html":
          html(node.value, style);
          break;
        case "strong":
          visit(node.children, { ...style, bold: true });
          break;
        case "emphasis":
          visit(node.children, { ...style, italic: true });
          break;
        case "delete":
          visit(node.children, { ...style, strike: true });
          break;
        case "mark":
          visit(node.children, { ...style, highlight: true, bold: true });
          break;
        case "subscript":
        case "superscript":
          visit(node.children, { ...style, script: node.type === "subscript" ? "sub" : "sup" });
          break;
        case "inlineCode":
        case "inlineMath":
          emit(node.type === "inlineMath" ? "$" + node.value + "$" : node.value, {
            ...style,
            code: true,
          });
          break;
        case "link":
        case "linkReference": {
          const link = node.type === "link" ? node : refs.defs.get(node.identifier);
          visit(node.children, link ? { ...style, link: true } : style);
          destination(style, link?.url);
          break;
        }
        case "image":
        case "imageReference":
          if (node.alt) emit(node.alt, { ...style, image: true });
          break;
        case "footnoteReference":
          emit(`[${refs.footnotes.get(node.identifier) ?? "^" + node.identifier}]`, style);
          break;
        case "textDirective":
          visit(node.children, style);
          break;
        case "wikiLink":
          emit(node.data?.alias ?? node.value, { ...style, link: true });
          destination(style, "#/page/" + (node.data?.permalink ?? node.value));
          break;
        default:
          node satisfies never;
      }
    }
  }
  visit(nodes, {});
  return chunks;
}
