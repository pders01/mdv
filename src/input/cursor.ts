/** The viewport owns reading position. A cursor is only a source-line overlay. */
import type { ScrollBoxRenderable } from "@opentui/core";
import type { Mode } from "../types.js";
import type { GetContentLineY } from "../ui/container.js";

export class CursorManager {
  private _mode: Mode = "reading";
  private _cursorLine = 0;
  private _anchorLine = 0;
  private isCursorable: (line: number) => boolean = () => true;

  constructor(
    private totalLines: number,
    private readonly onUpdate: () => void,
  ) {}

  get mode(): Mode {
    return this._mode;
  }

  get cursorLine(): number {
    return this._cursorLine;
  }

  get anchorLine(): number {
    return this._anchorLine;
  }

  get selectionStart(): number {
    return Math.min(this._anchorLine, this._cursorLine);
  }

  get selectionEnd(): number {
    return Math.max(this._anchorLine, this._cursorLine);
  }

  setCursorablePredicate(predicate: (line: number) => boolean): void {
    this.isCursorable = predicate;
  }

  /** Skip blanks and hidden source, reversing only at a document boundary. */
  private place(line: number, direction: 1 | -1): void {
    const start = Math.max(0, Math.min(line, this.totalLines - 1));
    for (const step of [direction, -direction]) {
      for (let i = start; i >= 0 && i < this.totalLines; i += step) {
        if (!this.isCursorable(i)) continue;
        this._cursorLine = i;
        if (this._mode !== "visual") {
          this._mode = "cursor";
          this._anchorLine = i;
        }
        this.onUpdate();
        return;
      }
    }
  }

  moveCursor(delta: number): void {
    this.place(this._cursorLine + delta, delta < 0 ? -1 : 1);
  }

  setCursor(line: number): void {
    this.place(line, 1);
  }

  moveToFirst(): void {
    this.place(0, 1);
  }

  moveToLast(): void {
    this.place(this.totalLines - 1, -1);
  }

  enterVisual(): void {
    this._mode = "visual";
    this._anchorLine = this._cursorLine;
    this.onUpdate();
  }

  dismiss(): void {
    if (this._mode === "reading") return;
    this._mode = "reading";
    this._anchorLine = this._cursorLine;
    this.onUpdate();
  }

  getSelectedLineCount(): number {
    return this.selectionEnd - this.selectionStart + 1;
  }

  getSelectedContent(contentLines: string[]): string {
    return contentLines.slice(this.selectionStart, this.selectionEnd + 1).join("\n");
  }

  reset(newTotalLines: number): void {
    this.totalLines = newTotalLines;
    this._cursorLine = this._anchorLine = 0;
    this._mode = "reading";
    this.onUpdate();
  }
}

export function createCursorManager(totalLines: number, onUpdate: () => void): CursorManager {
  return new CursorManager(totalLines, onUpdate);
}

/** Reveal a moved cursor without using average source-line heights as a margin. */
export function scrollToCursor(
  scrollBox: ScrollBoxRenderable,
  cursorLine: number,
  getContentLineY: GetContentLineY,
  center = false,
): void {
  const y = getContentLineY(cursorLine);
  const height = scrollBox.viewport.height;
  if (y === null || !height) return;
  const top = scrollBox.scrollTop;
  const margin = Math.min(3, Math.floor((height - 1) / 2));
  if (center) scrollBox.scrollTo(Math.max(0, Math.floor(y - height / 2)));
  else if (y < top) scrollBox.scrollTo(Math.max(0, Math.floor(y) - margin));
  else if (y >= top + height) scrollBox.scrollTo(Math.floor(y) + margin + 1 - height);
}
