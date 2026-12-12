import { describe, test, expect } from "bun:test";
import { createHighlighterInstance, themedTokensToChunks } from "../../highlighting/shiki.js";
import { TEST_COLORS, renderBox, chunks, plain } from "../helpers/render-harness.js";
import { codeBlockToSpec } from "../../rendering/code.js";

describe("code layout", () => {
  for (const lang of ["", "javascript"]) {
    test("plain code without highlighting: " + lang, () => {
      const spec = renderBox("~~~" + lang + "\nconst x = 1;\n~~~");
      expect(spec).toMatchObject({ block: "code", marginTop: 1, marginBottom: 1 });
      expect(chunks(spec)).toEqual([{ text: "const x = 1;", fg: TEST_COLORS.fg }]);
    });
  }
  test("empty fence retains its source lines", () =>
    expect(renderBox("~~~js\n\n~~~")).toMatchObject({
      block: "code",
      source: { start: 0, end: 2 },
    }));
  test("unsupported language keeps original code", async () => {
    const instance = await createHighlighterInstance("github-dark");
    try {
      const text = 'main = putStrLn "hello"';
      expect(
        chunks(codeBlockToSpec(TEST_COLORS, instance, { lang: "unknown-language", text }, 0))[0]
          ?.text,
      ).toBe(text);
    } finally {
      instance.highlighter.dispose();
    }
  });
  test("multiline indentation", () =>
    expect(plain("~~~\nfunction foo() {\n  return 42;\n}\n~~~")).toBe(
      " function foo() {\n   return 42;\n }\n",
    ));
});

describe("Shiki to terminal", () => {
  test("keeps token colors", () => {
    const colors = ["#ff0000", "#00ff00", "#0000ff", "#ff8040"];
    const input = ["const", " x", " = ", "1"].map((content, i) => ({ content, color: colors[i] }));
    expect(themedTokensToChunks([input])).toEqual(
      input.map((t) => ({ text: t.content, fg: t.color })),
    );
  });
  test("keeps line breaks including blank lines", () => {
    expect(
      themedTokensToChunks([[{ content: "first" }], [], [{ content: "last" }]]).map((c) => c.text),
    ).toEqual(["first", "\n", "\n", "last"]);
  });
  test.each([0, 1, 2, 3])("font bits %i", (fontStyle) => {
    const [chunk] = themedTokensToChunks([[{ content: "text", fontStyle }]]);
    expect(chunk?.italic ?? false).toBe(Boolean(fontStyle & 1));
    expect(chunk?.bold ?? false).toBe(Boolean(fontStyle & 2));
  });
  test("default token color", () =>
    expect(themedTokensToChunks([[{ content: "no color" }]])[0]?.fg).toBe("#E1E4E8"));
});
