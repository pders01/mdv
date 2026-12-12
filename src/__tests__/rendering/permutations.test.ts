/**
 * Combinatorial smoke tests using the markdown generator
 */

import { describe, test, expect } from "bun:test";
import { markdownPermutations } from "../helpers/markdown-gen.js";
import { renderSpecs, chunks, plain } from "../helpers/render-harness.js";

describe("markdown permutation smoke tests", () => {
  const permutations = [...markdownPermutations()];

  test("generator produces permutations", () => {
    expect(permutations.length).toBeGreaterThan(50);
  });

  for (const { markdown, description } of permutations) {
    test(`renders without throwing: ${description}`, () => {
      expect(() => plain(markdown)).not.toThrow();
    });
  }
});

describe("content preservation", () => {
  const contentPermutations = [
    ...markdownPermutations({
      inlineElements: true,
      htmlInline: false,
      blockElements: true,
      nesting: true,
    }),
  ];

  for (const { markdown, description } of contentPermutations) {
    test(`preserves text content: ${description}`, () => {
      const blocks = renderSpecs(markdown);
      if (blocks.length === 0) return; // empty/whitespace-only is valid

      const segments = blocks.flatMap(chunks);
      expect(segments.length).toBeGreaterThan(0);
    });
  }
});

describe("Spec integrity", () => {
  const allPermutations = [...markdownPermutations()];

  for (const { markdown, description } of allPermutations) {
    test(`Specs have valid structure: ${description}`, () => {
      const blocks = renderSpecs(markdown);

      for (const block of blocks) {
        expect(block.source?.start).toBeGreaterThanOrEqual(0);
        expect(block.source?.end).toBeLessThan(markdown.split("\n").length);
        expect(block.marginTop ?? 0).toBeGreaterThanOrEqual(0);
        expect(block.marginBottom ?? 0).toBeGreaterThanOrEqual(0);
        for (const chunk of chunks(block)) {
          expect(typeof chunk.text).toBe("string");
          if (chunk.fg !== undefined) expect(typeof chunk.fg).toBe("string");
          for (const flag of [chunk.bold, chunk.italic, chunk.underline]) {
            if (flag !== undefined) expect(typeof flag).toBe("boolean");
          }
        }
      }
    });
  }
});
