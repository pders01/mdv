import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";
import { clientJsPath } from "../../server/assets/paths.js";

// Exercise the shipped listener, not a second keymap. These stubs record
// commands and event cancellation only; they don't simulate browser layout.
async function shortcuts() {
  const calls: number[] = [];
  const page = new EventTarget();
  const field = new EventTarget();
  const content = { hidden: true };
  const window = {
    scrollBy: (_x: number, y: number) => calls.push(y),
    scrollTo: (_x: number, y: number) => calls.push(y),
    innerHeight: 600,
  };
  const document = Object.assign(page, {
    body: { dataset: {} },
    documentElement: { scrollHeight: 2000 },
    getElementById: (id: string) => (id === "search-input" ? field : content),
    querySelector: () => null,
    closest: () => null,
  });
  runInNewContext(await Bun.file(clientJsPath).text(), {
    window,
    document,
    location: { pathname: "/stdin.md" },
    getComputedStyle: () => ({ lineHeight: "24px" }),
    sessionStorage: { getItem: () => null },
  });
  return {
    calls,
    key(key: string, modifiers: Record<string, boolean> = {}) {
      const event = Object.assign(new Event("keydown", { cancelable: true }), {
        key,
        ...modifiers,
      });
      document.dispatchEvent(event);
      return event.defaultPrevented;
    },
  };
}

test("hosted reader leaves tab order, native scrolling, Find and modified keys alone", async () => {
  const { calls, key } = await shortcuts();
  for (const k of [
    "Tab",
    "ArrowDown",
    "ArrowUp",
    "Home",
    "End",
    "PageDown",
    "PageUp",
    " ",
    "Enter",
    "\\",
  ]) {
    expect(key(k)).toBe(false);
  }
  expect(key("Tab", { shiftKey: true })).toBe(false);
  for (const modifier of ["ctrlKey", "altKey", "metaKey", "isComposing"]) {
    expect(key("f", { [modifier]: true })).toBe(false);
    expect(key("j", { [modifier]: true })).toBe(false);
  }
  expect(calls).toEqual([]);
});

test("plain reader motions use the window and computed line height", async () => {
  const { calls, key } = await shortcuts();
  for (const k of ["j", "k", "d", "u", "f", "b", "G", "g", "g"]) {
    expect(key(k)).toBe(true);
  }
  expect(calls).toEqual([24, -24, 300, -300, 600, -600, 2000, 0]);
});
