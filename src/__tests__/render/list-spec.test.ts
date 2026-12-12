import { describe, it, expect } from "bun:test";
import { layoutDocument } from "../../render/document.js";
import { parseDocument } from "../../markdown.js";
import { createSpecRenderer } from "../../rendering/index.js";
import { TEST_COLORS as colors } from "../helpers/render-harness.js";
import type { Spec } from "../../render/spec.js";

function box(spec?: Spec) {
  if (spec?.kind !== "box") throw Error("expected list box");
  return spec;
}
function list(md: string) {
  return box(layoutDocument(parseDocument(md), createSpecRenderer(colors, undefined, 80))[0]);
}

describe("listToSpec", () => {
  it("emits a column-flex box wrapping one BoxSpec per item", () => {
    const spec = list("- a\n- b\n- c");
    expect(spec.flexDirection).toBe("column");
    expect(spec.marginTop).toBe(1);
    expect(spec.marginBottom).toBe(1);
    expect(spec.children).toHaveLength(3);
    for (const item of spec.children) expect(box(item).children[0]?.kind).toBe("text");
  });
  it("uses bullet markers for unordered lists and source ordinals for ordered lists", () => {
    const marker = (spec: Spec, index: number) => {
      const first = box(box(spec).children[index]).children[0];
      return first?.kind === "text" ? first.chunks[0]?.text : undefined;
    };
    expect(marker(list("- a"), 0)).toBe("• ");
    const ordered = list("0. a\n1. b");
    expect(marker(ordered, 0)).toBe("0. ");
    expect(marker(ordered, 1)).toBe("1. ");
  });
  it("gives nested lists no outer margins and one indentation per level", () => {
    const root = list("- outer\n  - inner\n    - deep");
    const inner = box(box(root.children[0]).children[1]);
    expect(inner.marginTop).toBe(0);
    expect(inner.marginBottom).toBe(0);
    expect(inner.paddingLeft).toBe(2);
    expect(inner.source).toEqual({ start: 1, end: 2 });
    const deep = box(box(inner.children[0]).children[1]);
    expect(deep.paddingLeft).toBe(2);
    expect(deep.source).toEqual({ start: 2, end: 2 });
  });
});
