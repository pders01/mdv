import { describe, test, expect, spyOn } from "bun:test";
import { bundledLanguagesInfo } from "shiki";
import {
  createHighlighterInstance,
  loadFenceLanguages,
  shikiToChunks,
} from "../highlighting/shiki.js";
import { parseDocument } from "../markdown.js";
import { createHtmlRenderer } from "../html/renderer.js";

const fence = (lang: string) => "~~~" + lang + "\nx\n~~~";
const tree = (source: string) => parseDocument(source).tree;

describe("on-demand grammar loading", () => {
  test("every public name and alias selects the matching grammar exactly once", async () => {
    const instance = await createHighlighterInstance("github-dark");
    // Check discovery against Shiki's catalog without compiling every grammar
    // in the test process. Exercise real loading in the focused cases below.
    const load = spyOn(instance.highlighter, "loadLanguage").mockResolvedValue(undefined);
    try {
      const names = bundledLanguagesInfo.flatMap(({ id, aliases }) => [id, ...(aliases ?? [])]);
      await loadFenceLanguages(instance, tree(names.map(fence).join("\n\n")));
      expect(load).toHaveBeenCalledTimes(1);
      expect(load.mock.calls[0]).toEqual(bundledLanguagesInfo.map((info) => info.import));
    } finally {
      load.mockRestore();
      instance.highlighter.dispose();
    }
  });

  test("skips prose, unknown labels, indented code and examples inside literal fences", async () => {
    const instance = await createHighlighterInstance("github-dark");
    try {
      const source = [
        "Just prose",
        "    ~~~python",
        fence("text"),
        fence("output"),
        fence("constructor"),
        fence("__proto__"),
        "````\n```rust\n```\n````",
      ].join("\n\n");
      await loadFenceLanguages(instance, tree(source));
      expect(instance.highlighter.getLoadedLanguages()).toEqual([]);
    } finally {
      instance.highlighter.dispose();
    }
  });

  test("discovers real nested fences with metadata and punctuation in their names", async () => {
    const instance = await createHighlighterInstance("github-dark");
    try {
      await loadFenceLanguages(
        instance,
        tree("> ~~~~Perl title\n> my $x = 42;\n> ~~~~\n\n- ````C#\n  int x = 1;\n  ````"),
      );
      const loaded = instance.highlighter.getLoadedLanguages();
      expect(loaded).toContain("perl");
      expect(loaded).toContain("csharp");
      expect(loaded).not.toContain("python");
      expect(shikiToChunks(instance, "my $x = 42;", "Perl").length).toBeGreaterThan(1);
    } finally {
      instance.highlighter.dispose();
    }
  });

  test("aliases and canonical names share one import across repeated documents", async () => {
    const instance = await createHighlighterInstance("github-dark");
    const load = spyOn(instance.highlighter, "loadLanguage");
    try {
      await loadFenceLanguages(
        instance,
        tree(["ts", "TS", "typescript", "ts"].map(fence).join("\n\n")),
      );
      expect(load).toHaveBeenCalledTimes(1);
      expect(load.mock.calls[0]).toHaveLength(1);
      await loadFenceLanguages(instance, tree(fence("mts")));
      expect(load).toHaveBeenCalledTimes(1);
      await loadFenceLanguages(instance, tree(fence("sql")));
      expect(load).toHaveBeenCalledTimes(2);
      expect(instance.highlighter.getLoadedLanguages()).toContain("typescript");
      expect(instance.highlighter.getLoadedLanguages()).toContain("sql");
    } finally {
      load.mockRestore();
      instance.highlighter.dispose();
    }
  });

  test("preserves the original short labels and supports Shiki aliases beyond them", async () => {
    const instance = await createHighlighterInstance("github-dark");
    try {
      const aliases = [
        "js",
        "ts",
        "py",
        "rb",
        "rs",
        "sh",
        "shell",
        "yml",
        "Dockerfile",
        "c++",
        "console",
      ];
      await loadFenceLanguages(instance, tree(aliases.map(fence).join("\n\n")));
      const loaded = instance.highlighter.getLoadedLanguages();
      for (const name of [
        "javascript",
        "typescript",
        "python",
        "ruby",
        "rust",
        "shellscript",
        "yaml",
        "docker",
        "cpp",
        "shellsession",
      ])
        expect(loaded).toContain(name);
    } finally {
      instance.highlighter.dispose();
    }
  });
});

for (const target of ["hosted", "print", "standalone"] as const) {
  test(target + " prepares only real code fences before conversion", async () => {
    const renderer = await createHtmlRenderer(
      { theme: "auto", dialect: "extended", noMermaid: false },
      target,
    );
    try {
      const source = "> ~~~~SQL title\n> SELECT 42;\n> ~~~~";
      const highlighted = await renderer.render(source);
      expect(highlighted).toContain('class="line"');
      expect(highlighted).toContain(">SELECT</span>");
      expect(await renderer.render("~~~unknown\n<escaped>\n~~~")).toContain(
        "<code>&lt;escaped&gt;</code>",
      );
      expect(await renderer.render("~~~mermaid\ngraph TD\nA-->B\n~~~")).toContain(
        '<pre class="mermaid">',
      );
    } finally {
      renderer.dispose();
    }
  });
}
