/** Pager keys move the viewport. Only explicit cursor commands track source lines. */
import type { ScrollBoxRenderable, CliRenderer, KeyEvent } from "@opentui/core";
import { scrollToCursor, type CursorManager } from "./cursor.js";
import { copyToClipboard } from "./clipboard.js";
import type { SearchManager } from "./search.js";
import type { ContainerSetup, GetContentLineY } from "../ui/container.js";

export interface KeyboardHandlerOptions {
  renderer: CliRenderer;
  scrollBox: ScrollBoxRenderable;
  cursor: CursorManager;
  filename?: string;
  content: string;
  contentLines: string[];
  showNotification: (message: string, durationMs?: number) => void;
  search: SearchManager;
  onSearchUpdate: () => void;
  getContentLineY: GetContentLineY;
  getVisibleLine: ContainerSetup["getVisibleLine"];
  copy?: typeof copyToClipboard;
}

export interface KeyboardState {
  lastKey: string;
  lastKeyTime: number;
}

function showMatch(options: KeyboardHandlerOptions, line: number): void {
  const { cursor, scrollBox, getContentLineY } = options;
  cursor.setCursor(line);
  scrollToCursor(scrollBox, cursor.cursorLine, getContentLineY, true);
}

function editSearch(event: KeyEvent, options: KeyboardHandlerOptions): void {
  const { search, cursor, contentLines, getVisibleLine, showNotification } = options;
  switch (event.name) {
    case "escape":
      search.cancelInput();
      break;
    case "return":
    case "enter": {
      const found = search.confirm(contentLines);
      options.onSearchUpdate();
      if (found) {
        const from = cursor.mode === "reading" ? (getVisibleLine() ?? 0) : cursor.cursorLine;
        showMatch(options, search.firstMatchFrom(from));
        showNotification(`${search.matchCount} match${search.matchCount !== 1 ? "es" : ""}`);
      } else if (search.pattern) {
        showNotification("Pattern not found");
      }
      return;
    }
    case "backspace":
    case "delete":
      search.deleteChar();
      break;
    default:
      if (event.sequence?.length === 1 && !event.ctrl && !event.meta) {
        search.appendChar(event.sequence);
      }
  }
  options.onSearchUpdate();
}

function yank(options: KeyboardHandlerOptions, text: string, what: string): void {
  const { copy = copyToClipboard, showNotification, cursor } = options;
  void copy(text)
    .then(() => showNotification(`Copied ${what}`))
    .catch(() => showNotification("Failed to copy to clipboard"));
  cursor.dismiss();
}

/** The first j/k or V picks up the text being read, without repositioning it. */
function move(options: KeyboardHandlerOptions, delta: number): void {
  const { cursor, scrollBox, getContentLineY, getVisibleLine } = options;
  if (cursor.mode === "reading") {
    const line = getVisibleLine();
    if (line !== null) cursor.setCursor(line);
    return;
  }
  const before = cursor.cursorLine;
  cursor.moveCursor(delta);
  if (cursor.cursorLine !== before) scrollToCursor(scrollBox, cursor.cursorLine, getContentLineY);
}

function scroll(options: KeyboardHandlerOptions, rows: number): void {
  const { scrollBox, cursor, getVisibleLine } = options;
  scrollBox.scrollBy(rows);
  if (cursor.mode === "visual") {
    const line = getVisibleLine(rows > 0 ? "last" : "first");
    if (line !== null) cursor.setCursor(line);
  } else {
    cursor.dismiss();
  }
}

function jump({ scrollBox, cursor }: KeyboardHandlerOptions, end: boolean): void {
  if (cursor.mode !== "reading") {
    if (end) cursor.moveToLast();
    else cursor.moveToFirst();
  }
  scrollBox.scrollTo(end ? scrollBox.scrollHeight : 0);
}

/** Handle a content-pane key event. Returns true if consumed. */
export function handleContentKey(
  event: KeyEvent,
  options: KeyboardHandlerOptions,
  state: KeyboardState,
): boolean {
  const { renderer, scrollBox, cursor, search, showNotification } = options;
  const { name, ctrl, shift } = event;
  const now = Date.now();
  const repeated = state.lastKey === name && now - state.lastKeyTime < 500;
  state.lastKey = "";

  if (search.isInputActive) {
    editSearch(event, options);
    return true;
  }
  if (name === "escape") {
    cursor.dismiss();
    search.clear();
    options.onSearchUpdate();
    renderer.clearSelection();
    return true;
  }
  if (name === "q" || (name === "c" && ctrl)) {
    renderer.destroy();
    process.exit(0);
  }
  if (name === "V" || (name === "v" && shift)) {
    renderer.clearSelection();
    if (cursor.mode === "reading") move(options, 0);
    if (cursor.mode === "cursor") cursor.enterVisual();
    return true;
  }

  if (!ctrl && !shift && (name === "y" || name === "g")) {
    if (name === "y") {
      const text = renderer.getSelection()?.getSelectedText();
      if (text) {
        renderer.clearSelection();
        yank(options, text, "selection");
        return true;
      }
      if (cursor.mode === "visual") {
        const n = cursor.getSelectedLineCount();
        yank(
          options,
          cursor.getSelectedContent(options.contentLines),
          `${n} line${n === 1 ? "" : "s"}`,
        );
        return true;
      }
    }
    if (!repeated) {
      state.lastKey = name;
      state.lastKeyTime = now;
    } else if (name === "g") {
      jump(options, false);
    } else {
      yank(options, options.content, "entire document");
    }
    return true;
  }

  if (name === "/" || event.sequence === "/") {
    search.startInput();
    options.onSearchUpdate();
    return true;
  }
  if ((name === "n" || name === "N") && !ctrl) {
    const line = shift || name === "N" ? search.prevMatch() : search.nextMatch();
    if (line >= 0) {
      showMatch(options, line);
      showNotification(`Match ${search.currentIndex + 1}/${search.matchCount}`);
    }
    return true;
  }

  if (name === "=" || event.sequence === "=") {
    const line = cursor.mode === "reading" ? options.getVisibleLine() : cursor.cursorLine;
    const position = line === null ? "" : `  L${line + 1}/${options.contentLines.length}`;
    showNotification(`${options.filename ?? "stdin"}${position}`);
    return true;
  }

  const height = scrollBox.viewport.height;
  const page = Math.max(1, height - 1);
  const half = Math.max(1, Math.floor(height / 2));
  switch (name) {
    case "j":
    case "k":
      move(options, name === "j" ? 1 : -1);
      return true;
    case "up":
    case "down": {
      const delta = name === "up" ? -1 : 1;
      if (cursor.mode === "visual") move(options, delta);
      else scroll(options, delta);
      return true;
    }
    case "d":
    case "u":
      scroll(options, name === "d" ? half : -half);
      return true;
    case "f":
    case "pagedown":
    case "space":
      scroll(options, page);
      return true;
    case "b":
    case "pageup":
      scroll(options, -page);
      return true;
    case "home":
    case "end":
    case "G":
      jump(options, name !== "home");
      return true;
    case "g":
      if (!shift) return false;
      jump(options, true);
      return true;
    default:
      return false;
  }
}

export function setupKeyboardHandler(options: KeyboardHandlerOptions): void {
  const state: KeyboardState = { lastKey: "", lastKeyTime: 0 };
  options.renderer.keyInput.on("keypress", (event) => {
    handleContentKey(event, options, state);
  });
}

export { SearchManager } from "./search.js";
