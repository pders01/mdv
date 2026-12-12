/**
 * Code block tests
 */

import { describe, test, expect } from "bun:test";
import { parseDocument } from "../../markdown.js";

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
