import { expect, test } from "bun:test";
import {
  chunks,
  expectSegment,
  plain,
  renderBox,
  renderSpecs,
  TEST_COLORS,
} from "../helpers/render-harness.js";

test("Markdown styles compose inside HTML and stop at the right boundary", () => {
  const text = chunks(renderBox("<i>outer **both** <i>nested</i> still</i> end"));
  expectSegment(text, "both", { bold: true, italic: true });
  expectSegment(text, "still", { bold: false, italic: true });
  expectSegment(text, "end", { bold: false, italic: false });
});

test("inline HTML inside strong does not leak into adjacent runs", () => {
  const text = chunks(renderBox("**a <i>b</i> c** d"));
  expectSegment(text, "b", { bold: true, italic: true });
  expectSegment(text, "c", { bold: true, italic: false });
  expectSegment(text, "d", { bold: false, italic: false });
});

test("open HTML styling is local to one paragraph", () => {
  const text = renderSpecs("first <b>bold\n\nnext").flatMap(chunks);
  expectSegment(text, "bold", { bold: true });
  expectSegment(text, "next", { bold: false });
});

test("reference labels keep nested styles and emit a single destination", () => {
  const md = "[**Guide** and `api`][ref]\n\n[ref]: /manual";
  const text = renderSpecs(md).flatMap(chunks);
  expectSegment(text, "Guide", { bold: true, underline: true, fg: TEST_COLORS.link });
  expectSegment(text, "api", { underline: true, fg: TEST_COLORS.link });
  expect(plain(md)).toBe("Guide and api (/manual)\n");
});

test("a deletion includes destinations and breaks, but does not escape its scope", () => {
  const md = "~~keep [old](url) now~~ [live](new)";
  expect(plain(md)).toBe("~~keep old (url) now~~ live (new)\n");
  const spans = chunks(renderBox(md));
  expectSegment(spans, "(url)", { strikethrough: true, fg: TEST_COLORS.gray });
  expectSegment(spans, "(new)", { strikethrough: false });
  expect(plain("[~~old~~](url)")).toBe("~~old~~ (url)\n");
  expect(plain("~~[old][id]~~\n\n[id]: /old")).toBe("~~old (/old)~~\n");
  expect(plain('<del><a href="/old">old</a><br>line</del>')).toBe("~~old (/old)\nline~~\n");
  expect(plain("~~old  \nline~~")).toBe("~~old\nline~~\n");
});

test("a link wrapping an image keeps the alternative and outer address", () => {
  const md = "[![Logo][image]](/project)\n\n[image]: logo.svg";
  expect(plain(md)).toBe("Logo (/project)\n");
  expectSegment(renderSpecs(md).flatMap(chunks), "Logo", { underline: true, fg: TEST_COLORS.link });
});

test("inline attributes respect quoting, spaces, and self-closing tags", () => {
  expect(plain(`See <img alt='He said "hi"' />`)).toBe('See [He said "hi"]\n');
  expect(plain("See <img alt=diagram>")).toBe("See [diagram]\n");
  expect(plain("See <img src='src'/>")).toBe("See [image]\n");
  expect(plain("before<br/>after")).toBe("before\nafter\n");
  expect(plain(`a <a title=" href='not' >" href = /real>link</a>`)).toBe("a link (/real)\n");
});

test("inline labels hide tags and destinations in headings, tables and definitions", () => {
  expect(plain("## <b>Heading</b> [label](/url) <img alt='a b'/>")).toBe("Heading label [a b]\n");
  const table = plain("| <b>Name</b> | x^2^ |\n|---|---|\n| [label](/url) | H~2~O |");
  expect(table).toMatch(/Name +\| x²/);
  expect(table).toMatch(/label +\| H₂O/);
  expect(table).not.toContain("/url");
  expect(plain("Term\n: H~2~O [label](/url)")).toBe("Term\n    H₂O label\n");
});
