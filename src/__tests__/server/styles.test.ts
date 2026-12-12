import { expect, test } from "bun:test";
import { parseCliArgs } from "../../cli.js";
import { renderStandalone } from "../../html/export.js";
import { documentStyles } from "../../html/styles.js";
import { readerCssPath, printCssPath } from "../../html/assets/paths.js";
import { startServer } from "../../server/index.js";

const source = "# Reading\n\n~~~js\nconst value = 2;\n~~~";
const options = parseCliArgs(["bun", "mdv", "serve", "--quiet", "--port", "0"]);

test("served CSS starts with exactly the document styles embedded in an export", async () => {
  const handle = await startServer(options, { kind: "stdin", content: source });
  try {
    const css = await (await fetch(handle.url + "/_static/app.css")).text();
    const exported = await renderStandalone(source, options);
    const styles = await documentStyles();
    expect(css.startsWith(styles)).toBe(true);
    expect(exported).toContain(`<style>\n${styles}\n</style>`);
    expect(styles).not.toContain(".mdv-sidebar");
    expect(styles).not.toContain(".mdv-search");
  } finally {
    handle.stop();
  }
});

test("wide tables keep a local keyboard scroller without adding a script to exports", async () => {
  const page = await renderStandalone(
    "| Service | Identifier |\n| --- | --- |\n| namespace | " + "a".repeat(240) + " |",
    options,
  );
  expect(page).toContain('<div class="mdv-table-wrap" tabindex="0"><table>');
  expect(page).toContain("a".repeat(240));
  expect(page).toContain("width: fit-content");
  expect(page).toContain("overflow-x: auto");
  expect(page).toContain("background-attachment: local, local, scroll, scroll");
  expect(page).not.toContain("<script");
});

test("named themes change syntax, never document styles", async () => {
  const light = await renderStandalone(source, { ...options, theme: "github-light" });
  const dark = await renderStandalone(source, { ...options, theme: "dracula" });
  expect(light.split("</head>")[0]).toBe(dark.split("</head>")[0]);
  expect(light).toContain('class="shiki github-light"');
  expect(dark).toContain('class="shiki dracula"');
  expect(dark).not.toContain('class="shiki shiki-themes');
});

test("auto token colors are scoped to dual Shiki blocks", async () => {
  const css = await documentStyles();
  expect(css).toContain("color-scheme: light dark");
  expect(css).toContain(".shiki-themes span");
  expect(css).toContain("var(--shiki-light)");
  expect(css).toContain("var(--shiki-dark)");
  expect(css).not.toContain("--mdv-fg");
});

function luminance(hex: string) {
  const linear = (index: number) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(0) + 0.7152 * linear(2) + 0.0722 * linear(4);
}

test("automatic syntax tokens, including comments, contrast with the reader code surface", async () => {
  const sample = "~~~ts\n// example\ninterface Foo { bar: string }\nconst n = 1;\n~~~";
  const page = await renderStandalone(sample, options);
  const css = await Bun.file(readerCssPath).text();
  const surfaces = Array.from(css.matchAll(/--code: #([\da-f]{6});/gi), (m) => m[1]!);
  expect(surfaces).toHaveLength(2);
  for (const [index, scheme] of ["light", "dark"].entries()) {
    const bg = luminance(surfaces[index]!) + 0.05;
    const tokens = page.matchAll(new RegExp("--shiki-" + scheme + ":#([a-f0-9]{6})", "gi"));
    const colors = new Set(Array.from(tokens, (m) => m[1]!));
    expect(colors.size).toBeGreaterThan(4);
    for (const color of colors) {
      const fg = luminance(color) + 0.05;
      expect(Math.max(bg, fg) / Math.min(bg, fg)).toBeGreaterThanOrEqual(4.5);
    }
  }
  const named = await renderStandalone(sample, { ...options, theme: "github-dark" });
  expect(named).toMatch(/color:#6a737d[^>]*>\/\/ example/i);
});

test("preview and regular print use the same paper rules after reader defaults", async () => {
  const reader = await Bun.file(readerCssPath).text();
  const paper = await Bun.file(printCssPath).text();
  expect(await documentStyles(true)).toBe(reader + paper);
  expect(await documentStyles()).toBe(reader + "@media print {\n" + paper + "}\n");
  expect(paper).toContain("11pt/1.45");
  expect(paper).toContain("margin: 15mm 20mm");
  expect(paper).toContain("font-size: 9pt");
  expect(paper).toContain("break-after: avoid");
  expect(paper).toContain("overflow-wrap: anywhere");
  expect(paper).toContain(":has(th:nth-child(6)):has(td)");
  expect(paper).not.toContain("overflow-x: auto");
});
