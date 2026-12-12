/**
 * Definition list rendering — pandoc-style `term\n: definition` syntax via
 * `remark-deflist`. Produces a stack of `Term` rows followed by indented
 * description rows, mirroring how a `<dl>` reads in a browser without any
 * unicode trickery.
 */

import type { Token } from "marked";
import type { ThemeColors, TextChunk } from "../types.js";
import type { BoxSpec, TextSpec } from "../render/spec.js";
import { convertInlineToken } from "./text.js";

import type { DescriptionList } from "../util/mdast-extensions.js";
import type { References } from "../render/document.js";
import { inlineContent } from "../render/inline.js";

function inlineRowSpec(
  colors: ThemeColors,
  tokens: Token[],
  baseFg: string,
  bold: boolean,
): TextSpec {
  const text = tokens.map((t) => convertInlineToken(t, colors)?.segment.text ?? "").join("");
  const chunk: TextChunk = {
    text,
    fg: baseFg,
    ...(bold ? { bold: true } : {}),
  };
  return { kind: "text", chunks: [chunk], source: null };
}

export function defListToSpec(
  colors: ThemeColors,
  node: DescriptionList,
  refs: References,
): BoxSpec {
  const children: BoxSpec["children"] = [];
  for (const item of node.children) {
    const { tokens } = inlineContent(item.children, refs);
    if (item.type === "descriptionterm")
      children.push(inlineRowSpec(colors, tokens, colors.fg, true));
    else
      children.push({
        kind: "box",
        paddingLeft: 4,
        flexDirection: "row",
        source: null,
        children: [inlineRowSpec(colors, tokens, colors.gray, false)],
      });
  }
  return {
    kind: "box",
    block: "deflist",
    flexDirection: "column",
    marginTop: 1,
    marginBottom: 1,
    source: null,
    children,
  };
}
