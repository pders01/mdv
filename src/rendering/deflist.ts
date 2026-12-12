import type { DescriptionList } from "../util/mdast-extensions.js";
import type { References } from "../render/document.js";
import type { BoxSpec, TextSpec } from "../render/spec.js";
import type { DocumentColors } from "../types.js";
import { inlineLabel } from "./inline.js";

export function defListToSpec(
  colors: DocumentColors,
  node: DescriptionList,
  refs: References,
): BoxSpec {
  const children: BoxSpec["children"] = [];
  for (const item of node.children) {
    const term = item.type === "descriptionterm";
    const text = inlineLabel(colors, item.children, refs);
    const row: TextSpec = {
      kind: "text",
      source: null,
      chunks: [{ text, fg: term ? colors.fg : colors.gray, bold: term }],
    };
    children.push(
      term
        ? row
        : { kind: "box", paddingLeft: 4, flexDirection: "row", source: null, children: [row] },
    );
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
