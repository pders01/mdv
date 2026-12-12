import { describe, it, expect } from "bun:test";
import { renderBox, renderSpecs, TEST_COLORS } from "../helpers/render-harness.js";

describe("paragraph layout", () => {
  it("omits a paragraph with no visible content", () => {
    expect(renderSpecs("<b></b>")).toEqual([]);
  });

  it("emits a box with marginBottom 1 wrapping a single text spec", () => {
    const spec = renderBox("hello world");
    expect(spec.block).toBe("paragraph");
    expect(spec.marginBottom).toBe(1);
    expect(spec.marginTop).toBeUndefined();
    expect(spec.children).toHaveLength(1);
    expect(spec.children[0]?.kind).toBe("text");
  });

  it("keeps the original theme color in the Spec", () => {
    expect(renderBox("plain text").children[0]).toMatchObject({
      kind: "text",
      chunks: [{ text: "plain text", fg: TEST_COLORS.fg }],
    });
  });
});
