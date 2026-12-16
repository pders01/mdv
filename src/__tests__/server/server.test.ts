/**
 * End-to-end tests for `mdv serve` boot + routes.
 *
 * Boots the server against a fixture directory on an ephemeral port, hits a few
 * routes, asserts shape. Each test gets a unique port to avoid flakes when
 * the suite runs in parallel.
 */

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdir, mkdtemp, writeFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { startServer } from "../../server/index.js";
import { parseCliArgs } from "../../cli.js";

let tempDir: string;
let port: number;
let mainServer: Awaited<ReturnType<typeof startServer>>;

const BASE_ARGS = parseCliArgs([
  "bun",
  "mdv",
  "serve",
  "--quiet",
  "--port",
  "0",
  "--theme",
  "github-dark",
]);

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "mdv-server-test-"));
  await writeFile(
    join(tempDir, "README.md"),
    "# Hello\n\nSome text.\n\n```ts\nconst x: number = 1;\n```\n",
  );
  await mkdir(join(tempDir, "guide"));
  await writeFile(join(tempDir, "guide", "intro.md"), "# Intro\n\nNested doc.\n");
  await writeFile(join(tempDir, "guide", "skip.txt"), "not markdown");

  mainServer = await startServer({ ...BASE_ARGS, filePath: tempDir });
  port = Number(new URL(mainServer.url).port);
});

afterAll(async () => {
  mainServer.stop();
  await rm(tempDir, { recursive: true, force: true });
});

describe("server routes", () => {
  for (const print of [false, true]) {
    test(`stdin is an isolated CommonMark snapshot (print=${print})`, async () => {
      const handle = await startServer(
        { ...BASE_ARGS, print, dialect: "commonmark", filePath: "-" },
        { kind: "stdin", content: "---\nFoo\n---\n\n[[Page]]\n\nhttps://example.org" },
      );
      try {
        const page = await (await fetch(handle.url)).text();
        expect(page).toContain("<h2>Foo</h2>");
        expect(page).toContain("<p>[[Page]]</p>");
        expect(page).toContain("<p>https://example.org</p>");
        expect(page.includes("mdv--print")).toBe(print);
        expect(page).not.toContain("katex.min.css");
        expect(page).not.toContain('id="sidebar"');
        expect(page).not.toContain("NORMAL");
        expect(page).not.toContain("<footer");
        expect(await (await fetch(handle.url + "/stdin.md")).text()).toBe(page);
        expect((await fetch(handle.url + "/_static/app.css")).status).toBe(200);
        expect((await fetch(handle.url + "/README.md")).status).toBe(404);
        expect((await fetch(handle.url + "/package.json")).status).toBe(404);
      } finally {
        handle.stop();
      }
    });
  }

  test("GET / renders the first markdown file in sort order", async () => {
    const res = await fetch(`http://localhost:${port}/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<h1");
    // scanDirectory orders files-before-subdir-contents at each level, so a
    // root-level README.md precedes anything under guide/.
    expect(html).toContain("Hello");
    expect(html).toContain('class="mdv-sidebar__entry"');
  });

  test("GET /<file>.md renders that file", async () => {
    const res = await fetch(`http://localhost:${port}/guide/intro.md`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Intro");
    expect(html).toContain("Nested doc.");
  });

  test("Shiki highlighting present in code blocks", async () => {
    // README has the fenced ```ts block; intro.md (the default route) does not
    const res = await fetch(`http://localhost:${port}/README.md`);
    const html = await res.text();
    expect(html).toContain("shiki");
    expect(html).toMatch(/<span style="color:/);
  });

  test("auto emits real syntax colors for both browser appearances", async () => {
    const handle = await startServer({ ...BASE_ARGS, theme: "auto", filePath: tempDir });
    try {
      const html = await (await fetch(handle.url + "/README.md")).text();
      expect(html).toContain("--shiki-light:");
      expect(html).toContain("--shiki-dark:");
    } finally {
      handle.stop();
    }
  });

  test("sidebar lists only .md files", async () => {
    const res = await fetch(`http://localhost:${port}/`);
    const html = await res.text();
    expect(html).toContain("README.md");
    expect(html).toContain("guide/intro.md");
    expect(html).not.toContain("skip.txt");
  });

  test("static CSS served", async () => {
    const res = await fetch(`http://localhost:${port}/_static/app.css`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/css");
    const css = await res.text();
    expect(css).toContain(".mdv-prose");
    expect(css).toContain(".mdv-sidebar");
    expect(css).toContain("@media print");
    expect(css).toContain("white-space: pre-wrap");
    expect(css).toContain("break-inside: auto");
    expect(css).toContain("content: attr(data-label)");
    expect(css).not.toContain(".mdv-statusbar");
  });

  test("static client.js served", async () => {
    const res = await fetch(`http://localhost:${port}/_static/client.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("javascript");
  });

  test("path traversal denied", async () => {
    const res = await fetch(`http://localhost:${port}/../etc/hosts`);
    expect(res.status).toBe(404);
  });

  test("missing file returns 404", async () => {
    const res = await fetch(`http://localhost:${port}/does-not-exist.md`);
    expect(res.status).toBe(404);
  });

  test("one file has no application chrome and retains native tab order", async () => {
    const handle = await startServer({ ...BASE_ARGS, filePath: join(tempDir, "README.md") });
    try {
      const html = await (await fetch(handle.url)).text();
      expect(html).toContain('<meta name="color-scheme" content="light dark">');
      expect(html).toContain('<main id="content" class="mdv-prose" tabindex="-1">');
      expect(html).not.toContain('id="sidebar"');
      expect(html).not.toContain('id="statusbar"');
      expect(html).not.toContain('id="mdv-theme"');
    } finally {
      handle.stop();
    }
  });

  test("contained-tables option adds the corresponding body class", async () => {
    const handle = await startServer({
      ...BASE_ARGS,
      filePath: tempDir,
      containedTables: true,
    });
    try {
      const html = await (await fetch(handle.url)).text();
      expect(html).toContain("mdv--contained-tables");
    } finally {
      handle.stop();
    }
  });

  test("print view emits its page class and light theme", async () => {
    const handle = await startServer({
      ...BASE_ARGS,
      filePath: tempDir,
      print: true,
    });
    try {
      const res = await fetch(handle.url);
      const html = await res.text();
      expect(html).toContain("mdv--print mdv--directory");
      expect(html).toContain("--mdv-paper-width: 210mm");
      expect(html).toContain("@page { size: A4");
      expect(html).toContain('<meta name="color-scheme" content="light">');
      expect(html).toContain('<details id="sidebar"');
      const styles = await (await fetch(handle.url + "/_static/app.css")).text();
      const preview = styles.split("@media print")[0]!;
      expect(preview).toContain("11pt/1.45");
      expect(preview).toContain("min(20mm, 15%)");
      const closed = ".mdv--print .mdv-sidebar:not([open])";
      const rule = (selector: string) => preview.split(selector + " {")[1]?.split("}")[0];
      expect(rule(closed)).toContain("background: transparent");
      expect(rule(closed)).not.toMatch(/position|margin|padding|grid-|width/);
      expect(preview).not.toContain(closed + " + .mdv-prose");
      expect(rule(".mdv--print.mdv--directory")).toContain("minmax(var(--sidebar-width), 1fr)");
      expect(rule(".mdv--print .mdv-sidebar__tree")).toContain("position: absolute");
      expect(styles).toMatch(/@media print\s*\{\s*\.mdv-sidebar,[^{]+\{\s*display: none;/);
    } finally {
      handle.stop();
    }
  });
});
