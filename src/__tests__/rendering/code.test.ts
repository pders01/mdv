/**
 * Code block tests
 */

import { describe, test, expect } from "bun:test";
import { parseDocument } from "../../markdown.js";
import { resolveLanguage, langAliases } from "../../highlighting/shiki.js";

describe("code block parsing", () => {
  for (const [label, source, lang, value] of [
    ["fenced", "~~~javascript\nconst x = 1;\n~~~", "javascript", "const x = 1;"],
    ["no language", "~~~\nplain code\n~~~", null, "plain code"],
    [
      "multi-line",
      "~~~python\ndef hello():\n    print('hello')\n~~~",
      "python",
      "def hello():\n    print('hello')",
    ],
    ["indented", "    const x = 1;\n    const y = 2;", null, "const x = 1;\nconst y = 2;"],
  ] as const) {
    test(label, () => {
      expect(parseDocument(source).tree.children).toMatchObject([{ type: "code", lang, value }]);
    });
  }
});

describe("language aliases", () => {
  test("resolves js to javascript", () => {
    expect(resolveLanguage("js")).toBe("javascript");
  });

  test("resolves ts to typescript", () => {
    expect(resolveLanguage("ts")).toBe("typescript");
  });

  test("resolves py to python", () => {
    expect(resolveLanguage("py")).toBe("python");
  });

  test("resolves rb to ruby", () => {
    expect(resolveLanguage("rb")).toBe("ruby");
  });

  test("resolves rs to rust", () => {
    expect(resolveLanguage("rs")).toBe("rust");
  });

  test("resolves sh to bash", () => {
    expect(resolveLanguage("sh")).toBe("bash");
  });

  test("resolves shell to bash", () => {
    expect(resolveLanguage("shell")).toBe("bash");
  });

  test("resolves yml to yaml", () => {
    expect(resolveLanguage("yml")).toBe("yaml");
  });

  test("normalizes to lowercase", () => {
    expect(resolveLanguage("JavaScript")).toBe("javascript");
    expect(resolveLanguage("PYTHON")).toBe("python");
  });

  test("passes through unknown languages", () => {
    expect(resolveLanguage("haskell")).toBe("haskell");
    expect(resolveLanguage("cobol")).toBe("cobol");
  });
});

describe("langAliases constant", () => {
  test("contains expected aliases", () => {
    expect(langAliases.js).toBe("javascript");
    expect(langAliases.ts).toBe("typescript");
    expect(langAliases.py).toBe("python");
    expect(langAliases.rb).toBe("ruby");
    expect(langAliases.rs).toBe("rust");
    expect(langAliases.sh).toBe("bash");
    expect(langAliases.shell).toBe("bash");
    expect(langAliases.yml).toBe("yaml");
  });
});
