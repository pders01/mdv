import { describe, expect, it } from "bun:test";
import { parseCliArgs } from "../cli.js";
import { parseDocument } from "../markdown.js";
import { resolveInput } from "../source.js";
import { renderTuiSnapshot } from "./golden/tui-helper.js";
import { createMarkdown, renderMarkdown } from "../html/markdown.js";
import { CodeAdapterRegistry } from "../html/adapters/index.js";

const args = (...flags: string[]) => parseCliArgs(["bun", "mdv", ...flags]);

describe("input selection", () => {
  it("uses redirected stdin consistently, including empty input", async () => {
    for (const flags of [[], ["--stdout"], ["--html"], ["serve"], ["--print"]]) {
      for (const operand of [[], ["-"]]) {
        const input = await resolveInput(args(...flags, ...operand), {
          isTTY: false,
          read: async () => "",
        });
        expect(input).toEqual({ kind: "stdin", content: "" });
      }
    }
  });

  it("prioritizes explicit paths, rejects ambiguous invocations and never watches a pipe", async () => {
    const pipe = {
      isTTY: false,
      read: async (): Promise<string> => {
        throw new Error("unexpected read");
      },
    };
    expect((await resolveInput(args(import.meta.path), pipe)).kind).toBe("file");
    expect((await resolveInput(args(import.meta.dir), pipe)).kind).toBe("directory");
    await expect(resolveInput(args("--start-file", "a.md", import.meta.path), pipe)).rejects.toThrow(
      "--start-file requires a directory",
    );
    await expect(resolveInput(args("--watch"), pipe)).rejects.toThrow("--watch");
    await expect(resolveInput(args("-"), { isTTY: true, read: async () => "ok" })).resolves.toEqual(
      { kind: "stdin", content: "ok" },
    );
    await expect(resolveInput(args(), { ...pipe, isTTY: true })).rejects.toThrow("--help");
    expect(() => args("serve", "one", "two")).toThrow("one file");
    expect(() => args("--print", "--port", "42oops")).toThrow("--port");
  });
});

describe("Markdown dialects", () => {
  it("keeps the existing default, rejects misspellings and isolates the three parsers", () => {
    expect(args().dialect).toBe("extended");
    expect(args("serve", "--dialect", "commonmark", "-").dialect).toBe("commonmark");
    expect(() => args("--dialect", "common")).toThrow("--dialect");
    const source = "---\nFoo\n---\n\n| A | B |\n|---|---|\n| X | Y |";
    for (const dialect of ["commonmark", "extended", "gfm", "commonmark"] as const) {
      const nodes = parseDocument(source, dialect).tree.children.map((node) => node.type);
      expect(nodes[0]).toBe(dialect === "extended" ? "yaml" : "thematicBreak");
      expect(nodes.at(-1)).toBe(dialect === "commonmark" ? "paragraph" : "table");
    }
  });

  it("does not interpret extended markup or bare links in CommonMark", () => {
    const registry = new CodeAdapterRegistry();
    const source = "[[Page]] and ==mark==\n\nhttps://example.org";
    const html = (dialect: "commonmark" | "gfm" | "extended") =>
      renderMarkdown(registry, source, dialect);
    expect(html("commonmark")).not.toContain("<a ");
    expect(html("gfm")).toContain('href="https://example.org"');
    expect(html("gfm")).toContain("[[Page]] and ==mark==");
    expect(html("extended")).toContain("<mark");
  });

  it("extends literal GFM protocol links without changing source offsets or explicit links", () => {
    const source = "See xmpp:ada@example.org/desk@home/extra and mailto:a@b.dev";
    const paragraph = parseDocument(source, "gfm").tree.children[0];
    if (paragraph?.type !== "paragraph") throw Error("missing paragraph");
    const links = paragraph.children.filter((node) => node.type === "link");
    expect(links.map((link) => link.url)).toEqual([
      "xmpp:ada@example.org/desk@home",
      "mailto:a@b.dev",
    ]);
    for (const node of paragraph.children) {
      const raw = source.slice(node.position?.start.offset, node.position?.end.offset);
      if (node.type === "link") expect(node.url).toBe(raw);
      if (node.type === "text") expect(node.value).toBe(raw);
    }
    const md = "xmpp:[x@y.z](mailto:x@y.z) and xmpp:<x@y.z> and `xmpp:x@y.z`";
    const html = renderMarkdown(new CodeAdapterRegistry(), md, "gfm");
    expect(html).toBe(
      '<p>xmpp:<a href="mailto:x@y.z">x@y.z</a> and xmpp:<a href="mailto:x@y.z">x@y.z</a> and <code>xmpp:x@y.z</code></p>',
    );
  });

  it("applies the GFM tag filter only to hosted and print author HTML in GFM", () => {
    const registry = new CodeAdapterRegistry();
    const tags = [
      "title",
      "textarea",
      "style",
      "xmp",
      "iframe",
      "noembed",
      "noframes",
      "script",
      "plaintext",
    ];
    const block =
      "<div>\n" + tags.map((tag) => `<${tag} id="a">ok</${tag}>`).join("\n") + "\n</div>";
    for (const target of ["hosted", "print"] as const) {
      const html = String(createMarkdown(registry, "gfm", target).processSync(block));
      for (const tag of tags) expect(html).toContain(`&lt;${tag} id="a">ok&lt;/${tag}>`);
    }
    expect(renderMarkdown(registry, block, "commonmark")).toBe(block);
    expect(renderMarkdown(registry, block, "extended")).toBe(block);
    const inline = 'a <scripture> <span title="<xmp>"> <XmP/> </xmp>';
    expect(renderMarkdown(registry, inline, "gfm")).toBe(
      '<p>a <scripture> <span title="<xmp>"> &lt;XmP/> &lt;/xmp></p>',
    );
    const portable = String(createMarkdown(registry, "gfm", "standalone").processSync(block));
    expect(portable).toStartWith("&lt;div");
    expect(portable).not.toContain("&amp;lt;");
  });

  it("keeps the selected syntax and document semantics in real TUI frames", async () => {
    const md = "---\nFoo\n---\n\n0. Zero\n1. One\n\n![Map](x)\n\n> [!NOTE]\n> Hello\n\n[[Page]]";
    const frame = await renderTuiSnapshot(md, "commonmark");
    for (const text of ["Foo", "0. Zero", "1. One", "Map", "[!NOTE]", "[[Page]]"]) {
      expect(frame).toContain(text);
    }
    const tasks = await renderTuiSnapshot("- [x] Done\n  - [ ] Nested", "gfm");
    expect(tasks).toContain("[x] Done");
    expect(tasks).toContain("[ ] Nested");
  });
});
