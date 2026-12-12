/** Transient feedback floats over the last row; showing it never changes page size. */
import { BoxRenderable, TextRenderable, type CliRenderer } from "@opentui/core";
import type { ThemeColors } from "../types.js";

export function createStatusBar(renderer: CliRenderer, colors: ThemeColors) {
  const statusBar = new BoxRenderable(renderer, {
    id: "statusbar",
    visible: false,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 1,
    paddingLeft: 1,
    backgroundColor: colors.codeBg,
  });
  const text = new TextRenderable(renderer, {
    id: "feedback",
    fg: colors.fg,
    wrapMode: "none",
    truncate: true,
    selectable: false,
  });
  statusBar.add(text);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let searching = false;
  const clearTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  statusBar.on("destroyed", clearTimer);

  function showNotification(message: string, durationMs = 1800) {
    if (searching || statusBar.isDestroyed) return;
    clearTimer();
    text.content = message;
    statusBar.visible = true;
    timer = setTimeout(() => {
      timer = undefined;
      statusBar.visible = false;
    }, durationMs);
  }

  function setSearchInput(buffer: string | null) {
    clearTimer();
    searching = buffer !== null;
    statusBar.visible = searching;
    if (buffer !== null) text.content = `/${buffer}_`;
  }

  return { statusBar, showNotification, setSearchInput };
}
