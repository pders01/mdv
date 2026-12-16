/**
 * Server-side HTML rendering smoke tests.
 *
 * These exercise the remark + Shiki pipeline directly, without booting
 * Bun.serve. The server route layer is thin (just template fill-in and path
 * resolution), so verifying renderMarkdown covers the bulk of the logic.
 */

import { describe, test, expect, beforeAll } from "bun:test";
import { createHighlighterInstance, type HighlighterInstance } from "../../highlighting/shiki.js";
import { extractThemeColors } from "../../theme/index.js";
import type { BundledTheme } from "shiki";
import { renderMarkdown } from "../../html/markdown.js";
import { renderSidebar } from "../../server/sidebar.js";
import { CodeAdapterRegistry } from "../../html/adapters/index.js";
import { createShikiAdapter } from "../../html/adapters/shiki.js";
import type { FileTree } from "../../fs/tree.js";

let highlighter: HighlighterInstance;
let registry: CodeAdapterRegistry;

beforeAll(async () => {
  highlighter = await createHighlighterInstance("github-dark");
  await highlighter.highlighter.loadLanguage("javascript", "typescript");
  highlighter.colors = extractThemeColors(highlighter.highlighter, "github-dark" as BundledTheme);
  registry = new CodeAdapterRegistry();
  registry.register(createShikiAdapter(highlighter));
});

describe("renderMarkdown", () => {
  test("renders headings and paragraphs", () => {
    const html = renderMarkdown(registry, "# Title\n\nHello world.\n");
    expect(html).toContain("<h1");
    expect(html).toContain("Title");
    expect(html).toContain("<p>Hello world.</p>");
  });

  test("hands fenced code blocks to Shiki", () => {
    const md = "```ts\nconst x: number = 1;\n```\n";
    const html = renderMarkdown(registry, md);
    expect(html).toContain("shiki");
    // Shiki emits inline color styles on tokens
    expect(html).toMatch(/<span style="color:/);
  });

  test("falls back to plain pre on unknown language", () => {
    const md = "```nope\nfoo\n```\n";
    const html = renderMarkdown(registry, md);
    expect(html).toContain('<pre class="shiki" tabindex="0">');
    expect(html).toContain("foo");
  });

  test("escapes HTML in code blocks", () => {
    const md = "```\n<script>alert(1)</script>\n```\n";
    const html = renderMarkdown(registry, md);
    expect(html).not.toContain("<script>alert(1)</script>");
    // `<` must be escaped; `>` is optional in body text per HTML spec, so
    // we only assert on the form rehype-stringify actually emits.
    expect(html).toContain("&lt;script");
    expect(html).toContain("&lt;/script");
  });

  test("renders inline code", () => {
    const html = renderMarkdown(registry, "Use `npm install`.");
    expect(html).toContain("<code>npm install</code>");
  });

  test("renders tables", () => {
    const md = "| A | B |\n|---|---|\n| 1 | 2 |\n";
    const html = renderMarkdown(registry, md);
    expect(html).toContain('<div class="mdv-table-wrap" tabindex="0"><table>');
    expect(html).toContain("<th>A</th>");
    expect(html).toContain('data-label="A"');
  });

  test("keeps header-only tables visible for mobile and print layouts", () => {
    const html = renderMarkdown(registry, "| Very long heading | Another heading |\n|---|---|\n");
    expect(html).toContain('<div class="mdv-table-wrap" tabindex="0"><table>');
    expect(html).toContain("<th>Very long heading</th>");
    expect(html).not.toContain("<tbody>");
  });

  test("leaves raw HTML tables unwrapped (without generated data-labels)", () => {
    const source =
      "<table><thead><tr><th>Field</th></tr></thead><tbody><tr><td>Value</td></tr></tbody></table>";
    const html = renderMarkdown(registry, source);
    expect(html).toContain(source);
    expect(html).not.toContain("mdv-table-wrap");
    expect(html).not.toContain("data-label");
  });

  test("preserves bare colon suffixes in prose and tables", () => {
    const md = "| Time | Hash |\n|---|---|\n| 09:42 UTC | sha256:8c20e9f1 |\n";
    const html = renderMarkdown(registry, md);
    expect(html).toContain('data-label="Time">09:42 UTC</td>');
    expect(html).toContain('data-label="Hash">sha256:8c20e9f1</td>');
    expect(renderMarkdown(registry, "sha256:deadbeef release:stable")).toContain(
      "<p>sha256:deadbeef release:stable</p>",
    );
    expect(html).not.toContain("<div></div>");
  });

  test("keeps ordinary quotes outside extended mode and drops empty marker paragraphs", () => {
    const source = "> [!note]\n>\n> Body";
    for (const dialect of ["commonmark", "gfm"] as const) {
      expect(renderMarkdown(registry, source, dialect)).toContain("<blockquote>\n<p>[!note]</p>");
    }
    expect(renderMarkdown(registry, source)).toContain("</svg>NOTE</p>\n<p>Body</p>");
  });

  test("leaves explicit inline and container directives intact", () => {
    expect(renderMarkdown(registry, ":note[hello *there* at 09:42]")).toContain(
      "<p><span>hello <em>there</em> at 09:42</span></p>",
    );
    expect(renderMarkdown(registry, ":::tip\nHello.\n:::\n")).toBe(
      renderMarkdown(registry, "> [!TIP]\n> Hello."),
    );
    expect(renderMarkdown(registry, "::caution[**Careful**]")).toContain(
      "</svg>CAUTION</p>\n<p><strong>Careful</strong></p>",
    );
    expect(renderMarkdown(registry, ":foo[bar]{onclick=bad}")).toBe("<p><span>bar</span></p>");
  });
});

describe("renderSidebar", () => {
  const tree: FileTree = {
    rootDir: "/tmp/docs",
    entries: [
      { path: "/tmp/docs/README.md", relativePath: "README.md", depth: 0 },
      { path: "/tmp/docs/guide/intro.md", relativePath: "guide/intro.md", depth: 1 },
    ],
  };

  test("emits a tree container with one leaf per file", () => {
    const html = renderSidebar(tree, null);
    expect(html).toContain('<ul role="tree"');
    expect(html).toContain('href="#content"');
    expect(html).toContain('<details id="sidebar"');
    expect(html).toContain("<summary>docs</summary>");
    expect(html).not.toContain('tabindex="-1"');
    const leaves = html.match(/class="mdv-sidebar__node mdv-sidebar__node--file"/g) ?? [];
    expect(leaves.length).toBe(2);
  });

  test("nests subdirectory contents under a directory branch", () => {
    const html = renderSidebar(tree, null);
    // The directory branch wraps the file leaf in a role="group".
    expect(html).toMatch(
      /mdv-sidebar__node--dir[^"]*"[^>]*aria-expanded="true"[^>]*>\s*<span[^>]*>guide<\/span>\s*<ul role="group"/,
    );
  });

  test("sizes indentation for the deepest branch, not just the active file", () => {
    const relativePath = "dir/".repeat(18) + "LICENSE.md";
    const html = renderSidebar(
      {
        rootDir: tree.rootDir,
        entries: [
          { path: `${tree.rootDir}/${relativePath}`, relativePath, depth: 18 },
          ...tree.entries,
        ],
      },
      "README.md",
    );
    expect(html).toContain('style="--tree-depth: 18"');
    expect(html).toContain(`href="/${relativePath}">LICENSE.md</a>`);
  });

  test("displays only the basename in the leaf label", () => {
    const html = renderSidebar(tree, null);
    // The leaf <a> contains just the filename, not the full path.
    expect(html).toMatch(/<a class="mdv-sidebar__entry"[^>]*>intro\.md<\/a>/);
    expect(html).toMatch(/<a class="mdv-sidebar__entry"[^>]*>README\.md<\/a>/);
  });

  test("marks the active leaf", () => {
    const html = renderSidebar(tree, "guide/intro.md");
    expect(html).toContain('aria-current="page"');
    const activeMatch = html.match(/data-path="([^"]+)"[^>]*aria-current="page"/);
    expect(activeMatch?.[1]).toBe("guide/intro.md");
  });

  test("assigns stable ids to leaves so aria-activedescendant can target them", () => {
    const html = renderSidebar(tree, null);
    const ids = [...html.matchAll(/ id="(mdv-entry-\d+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(2);
  });

  test("encodes path segments in href", () => {
    const t: FileTree = {
      rootDir: "/tmp",
      entries: [{ path: "/tmp/spaces in name.md", relativePath: "spaces in name.md", depth: 0 }],
    };
    const html = renderSidebar(t, null);
    expect(html).toContain("/spaces%20in%20name.md");
  });

  test("escapes attribute values", () => {
    const t: FileTree = {
      rootDir: "/tmp",
      entries: [{ path: '/tmp/a"b.md', relativePath: 'a"b.md', depth: 0 }],
    };
    const html = renderSidebar(t, null);
    expect(html).not.toMatch(/data-path="a"b\.md"/);
  });
});
