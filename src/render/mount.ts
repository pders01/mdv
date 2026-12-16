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
import { terminalPalette, type BoxSpec, type Spec } from "./spec.js";

// Leaving fg undefined would paint RGB white in OpenTUI, not the user's
// foreground. Keep the native color intent all the way to the terminal.
const terminalInks = new Map([["default", RGBA.defaultForeground()]]);
for (const [name, index] of Object.entries(terminalPalette)) {
  terminalInks.set(name, RGBA.fromIndex(index));
}

export function mountSpec(
  renderer: RenderContext,
  spec: Spec,
  onBox?: (spec: BoxSpec, box: BoxRenderable) => void,
): Renderable {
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
    return new TextRenderable(renderer, {
      ...(spec.id ? { id: spec.id } : {}),
      content: styled,
      ...(spec.wrapMode ? { wrapMode: spec.wrapMode } : {}),
    });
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

  onBox?.(spec, box);
  for (const child of spec.children) {
    box.add(mountSpec(renderer, child, onBox));
  }

  return box;
}
