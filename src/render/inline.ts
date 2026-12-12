/** Compatibility boundary for the inline style helpers. Block structure
 * stays in mdast; these small values never become another block tree. */
import type { PhrasingContent } from "mdast";
import type { Token } from "marked";
import type { References } from "./document.js";

export function inlineContent(children: PhrasingContent[], refs: References) {
  const tokens = children.map((child) => convertInline(child, refs));
  return { tokens, text: tokens.map(extractText).join("") };
}

function extractText(token: Token): string {
  if (token.type === "br") return "\n";
  return "text" in token && typeof token.text === "string" ? token.text : "";
}

function text(value: string): Token {
  return { type: "text", raw: value, text: value };
}

function convertInline(node: PhrasingContent, refs: References): Token {
  switch (node.type) {
    case "text":
      return text(node.value);
    case "emphasis":
    case "strong":
    case "delete":
    case "mark":
    case "subscript":
    case "superscript": {
      const type = node.type === "emphasis" ? "em" : node.type === "delete" ? "del" : node.type;
      return { type, raw: "", ...inlineContent(node.children, refs) };
    }
    case "inlineCode":
      return { type: "codespan", raw: "", text: node.value };
    case "inlineMath":
      return { type: "codespan", raw: "", text: "$" + node.value + "$" };
    case "link":
    case "linkReference": {
      const link = node.type === "link" ? node : refs.defs.get(node.identifier);
      const content = inlineContent(node.children, refs);
      if (!link) return text(content.text);
      return { type: "link", raw: "", href: link.url, title: link.title ?? "", ...content };
    }
    case "image":
    case "imageReference": {
      const image = node.type === "image" ? node : refs.defs.get(node.identifier);
      const alt = node.alt ?? "";
      if (!image) return text(alt);
      return {
        type: "image",
        raw: "",
        href: image.url,
        title: image.title ?? "",
        text: alt,
        tokens: [],
      };
    }
    case "break":
      return { type: "br", raw: "\n" };
    case "html":
      return { type: "html", raw: node.value, block: false, pre: false, text: node.value };
    case "footnoteReference":
      return text(`[${refs.footnotes.get(node.identifier) ?? "^" + node.identifier}]`);
    case "textDirective":
      return text(inlineContent(node.children, refs).text);
    case "wikiLink": {
      const label = node.data?.alias ?? node.value;
      const slug = node.data?.permalink ?? node.value;
      return {
        type: "link",
        raw: "",
        href: `#/page/${slug}`,
        title: "",
        text: label,
        tokens: [text(label)],
      };
    }
    default:
      return text("");
  }
}
