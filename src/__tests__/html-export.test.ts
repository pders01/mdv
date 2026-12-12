import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { buildHelp, parseCliArgs } from "../cli.js";
import { renderStandalone } from "../html/export.js";
import { bundlePath } from "../html/assets/paths.js";
import type { HtmlOptions } from "../html/renderer.js";

const defaults: HtmlOptions = { dialect: "extended", theme: "auto", noMermaid: false };
const diagram = "```mermaid\nflowchart LR\nA --> B\n```";

async function cli(input: string, ...args: string[]) {
  const child = Bun.spawn(
    [process.execPath, join(import.meta.dir, "../index.ts"), "--html", ...args],
    {
      stdin: new Blob([input]),
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

describe("standalone HTML", () => {
  test("is explicit and mutually exclusive with interactive and text output", () => {
    const parse = (...args: string[]) => parseCliArgs(["bun", "mdv", ...args]);
    expect(parse("notes.md").html).toBe(false);
    expect(buildHelp()).toContain("--html");
    for (const flags of [
      ["--stdout"],
      ["--watch"],
      ["--serve"],
      ["serve"],
      ["--print"],
      ["--open"],
      ["--width", "20"],
      ["--color", "always"],
      ["--port", "42"],
      ["a.md", "b.md"],
    ]) {
      expect(() => parse("--html", ...flags)).toThrow();
    }
  });

  test("reads implicit and explicit stdin without an HTTP shell or external assets", async () => {
    const { stdout, stderr, code } = await cli("# Hello\n\n$x^2$\n\n```ts\nconst x = 1;\n```");
    expect(code).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.startsWith("<!doctype html>")).toBe(true);
    expect(stdout.endsWith("</html>\n")).toBe(true);
    expect(stdout).toContain('<main class="mdv-prose">\n<h1>Hello</h1>');
    expect(stdout).toContain("<msup>");
    expect(stdout).toContain("--shiki-light:");
    expect(stdout).toContain("--shiki-dark:");
    expect(stdout).toContain("@media print");
    expect(stdout).toContain("script-src 'none'");
    expect(stdout).not.toMatch(/<script|<link|\/_static|@font-face|WebSocket|mdv-sidebar/);
    const empty = await cli("", "-");
    expect(empty.code).toBe(0);
    expect(empty.stdout).toContain('<main class="mdv-prose">\n\n</main>');
  });

  test("files win over stdin, the title is a basename, directories fail without output", async () => {
    const path = join(import.meta.dir, "golden/inputs/01-headings.md");
    const file = await cli("# Ignored stdin", path, "--theme", "github-light");
    expect(file.code).toBe(0);
    expect(file.stdout).toContain("<title>01-headings.md</title>");
    expect(file.stdout).not.toContain(import.meta.dir);
    expect(file.stdout).not.toContain("Ignored stdin");
    expect(file.stdout).toContain("prefers-color-scheme");
    const dir = await cli("", import.meta.dir);
    expect(dir.code).toBe(1);
    expect(dir.stderr).toContain("--html requires a regular file or stdin");
    expect(dir.stdout).toBe("");
  });

  test("keeps author markup inert and makes images navigable, not automatic requests", async () => {
    const html = await renderStandalone(
      [
        "<script>author()</script>",
        '<pre class="mermaid">not a diagram</pre>',
        "![portrait](photo.png)",
        "![example][reference]",
        '[reference]: https://example.org/a "title"',
        "[![label](a.png)](notes.md)",
        "[unsafe](JaVaScRiPt:alert)",
        "[bad][url]",
        "[url]: data:text/html,hi",
        "![file](file:///example)",
        "[jump](#part)",
        "<img src=secret onerror=author()>",
        "[contact](mailto:hello@example.org)",
      ].join("\n\n"),
      defaults,
      "</title><script>",
    );
    expect(html).toContain("<title>&lt;/title&gt;&lt;script&gt;</title>");
    expect(html).toContain("&lt;script");
    expect(html).not.toMatch(/<script|<img|<pre class="mermaid"|href="(?:javascript|file|data):/i);
    expect(html).toContain('<a href="photo.png">portrait</a>');
    expect(html).toContain('<a href="https://example.org/a" title="title">example</a>');
    expect(html).toContain('<a href="notes.md"><span>label</span></a>');
    expect(html).toContain('<a href="#part">jump</a>');
    expect(html).toContain('<a href="mailto:hello@example.org">contact</a>');
    expect(html).toContain("<a>unsafe</a>");
  });

  test("the embedded loader is hash-authorized and carries one exact local bundle", async () => {
    const html = await renderStandalone(diagram + "\n\n" + diagram, defaults);
    expect(html.match(/<pre class="mermaid">/g)).toHaveLength(2);
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).not.toContain("/_static/");
    const script = html.split('<script type="module">')[1]?.split("</script>")[0];
    if (!script) throw new Error("Missing inline module");
    const hash = createHash("sha256").update(script).digest("base64");
    expect(html).toContain(`script-src 'sha256-${hash}' 'strict-dynamic'`);
    const encoded = script.split("data:text/javascript;base64,")[1]?.split('"')[0];
    if (!encoded) throw new Error("Missing inline Mermaid");
    expect(Buffer.from(encoded, "base64").equals(await Bun.file(bundlePath).bytes())).toBe(true);
    expect(script).not.toContain("flowchart LR");
  });

  test("respects the chosen dialect and --no-mermaid", async () => {
    const source = "| Name |\n|---|\n| Row |\n\n$x$\n\n" + diagram;
    for (const dialect of ["commonmark", "gfm", "extended"] as const) {
      const html = await renderStandalone(source, {
        ...defaults,
        dialect,
        noMermaid: dialect === "extended",
      });
      expect(html.includes("<table>")).toBe(dialect !== "commonmark");
      expect(html.includes("<math ")).toBe(dialect === "extended");
      // No diagram runtime: keep the source with Shiki syntax highlighting.
      expect(html).toContain(">flowchart</span>");
      expect(html.replace(/<[^>]+>/g, "")).toContain("flowchart LR");
      expect(html).not.toContain("<script");
    }
  });
});
