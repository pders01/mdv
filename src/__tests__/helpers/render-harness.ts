/** Inspect the same Specs consumed by the interactive and ANSI backends. */
import { expect } from "bun:test";
import type { ThemeColors, TextChunk } from "../../types.js";
import type { BoxSpec, Spec } from "../../render/spec.js";
import { parseDocument } from "../../markdown.js";
import { layoutDocument } from "../../render/document.js";
import { createSpecRenderer } from "../../rendering/index.js";
import { specsToAnsi } from "../../render/ansi.js";
import { at } from "./at.js";

export const TEST_COLORS: ThemeColors = {
  fg: "#e1e4e8",
  bg: "#24292e",
  link: "#79b8ff",
  red: "#f97583",
  orange: "#ffab70",
  yellow: "#ffea7f",
  green: "#85e89d",
  cyan: "#79dafa",
  blue: "#2188ff",
  purple: "#b392f0",
  gray: "#6a737d",
  codeBg: "#1d1f21",
};

export function renderSpecs(markdown: string, width = 80): BoxSpec[] {
  return layoutDocument(
    parseDocument(markdown),
    createSpecRenderer(TEST_COLORS, undefined, width),
  ).map((spec) => {
    if (spec.kind !== "box") throw new Error("Expected a block box");
    return spec;
  });
}

export function renderBox(markdown: string, width = 80): BoxSpec {
  const specs = renderSpecs(markdown, width);
  expect(specs).toHaveLength(1);
  return at(specs, 0);
}

/** Inspect styles before wrapping; use plain() for indentation and line breaks. */
export function chunks(spec: Spec): TextChunk[] {
  return spec.kind === "text" ? spec.chunks : spec.children.flatMap(chunks);
}

export function plain(markdown: string, width = 80): string {
  return specsToAnsi(renderSpecs(markdown, width), { width, color: false });
}

export function expectSegment(segments: TextChunk[], text: string, style: Partial<TextChunk> = {}) {
  expect(segments, text).toContainEqual(
    expect.objectContaining({ ...style, text: expect.stringContaining(text) }),
  );
}
