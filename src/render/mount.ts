/**
 * Mount a Spec as a new OpenTUI subtree. The caller owns its lifetime.
 * Keep widget construction here so stdout can consume the same description
 * without creating any widgets. See SPEC.md for the two terminal backends.
 */

import {
  BoxRenderable,
  TextRenderable,
  StyledText,
  RGBA,
  TextAttributes,
  type Renderable,
  type RenderContext,
} from "@opentui/core";
import { terminalPalette, type Spec } from "./spec.js";

/** Record references during the existing traversal, never cached coordinates. */
export interface MountIndex {
  codeBlocks: BoxRenderable[];
  labels: Map<number, { view: TextRenderable; skip: number }[]>;
}

// Leaving fg undefined would paint RGB white in OpenTUI, not the user's
// foreground. Keep the native color intent all the way to the terminal.
const terminalInks = new Map([["default", RGBA.defaultForeground()]]);
for (const [name, index] of Object.entries(terminalPalette)) {
  terminalInks.set(name, RGBA.fromIndex(index));
}

export function mountSpec(renderer: RenderContext, spec: Spec, index?: MountIndex): Renderable {
  if (spec.kind === "text") {
    const styled = new StyledText(
      spec.chunks.map(({ text, fg, bold, italic, underline, strikethrough }) => ({
        __isChunk: true,
        text,
        fg: fg ? (terminalInks.get(fg) ?? RGBA.fromHex(fg)) : undefined,
        attributes:
          (bold ? TextAttributes.BOLD : 0) |
          (italic ? TextAttributes.ITALIC : 0) |
          (underline ? TextAttributes.UNDERLINE : 0) |
          (strikethrough ? TextAttributes.STRIKETHROUGH : 0),
      })),
    );
    const view = new TextRenderable(renderer, {
      ...(spec.id ? { id: spec.id } : {}),
      content: styled,
      ...(spec.wrapMode ? { wrapMode: spec.wrapMode } : {}),
    });
    if (index && spec.searchLabel) {
      const { line, skip = 0 } = spec.searchLabel;
      const labels = index.labels.get(line) ?? [];
      labels.push({ view, skip });
      index.labels.set(line, labels);
    }
    return view;
  }

  // BoxSpec
  const box = new BoxRenderable(renderer, {
    ...(spec.id ? { id: spec.id } : {}),
    ...(spec.maxWidth !== undefined ? { maxWidth: spec.maxWidth } : {}),
    ...(spec.padding !== undefined ? { padding: spec.padding } : {}),
    ...(spec.paddingLeft !== undefined ? { paddingLeft: spec.paddingLeft } : {}),
    ...(spec.paddingRight !== undefined ? { paddingRight: spec.paddingRight } : {}),
    ...(spec.paddingTop !== undefined ? { paddingTop: spec.paddingTop } : {}),
    ...(spec.paddingBottom !== undefined ? { paddingBottom: spec.paddingBottom } : {}),
    ...(spec.marginTop !== undefined ? { marginTop: spec.marginTop } : {}),
    ...(spec.marginBottom !== undefined ? { marginBottom: spec.marginBottom } : {}),
    ...(spec.flexDirection ? { flexDirection: spec.flexDirection } : {}),
  });

  if (spec.block === "code") index?.codeBlocks.push(box);
  for (const child of spec.children) {
    box.add(mountSpec(renderer, child, index));
  }

  return box;
}
