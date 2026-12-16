import { expect, test } from "bun:test";
import { TextAttributes } from "@opentui/core";
import { terminalText } from "../../render/ansi.js";
import { parseCliArgs } from "../../cli.js";
import { renderStdout } from "../../stdout.js";
import { captureTuiFrame, getSharedHighlighter, renderTuiSnapshot } from "../golden/tui-helper.js";
import { createHtmlRenderer } from "../../html/renderer.js";
import { renderStandalone } from "../../html/export.js";

// Same source, different contracts. Inspect the painted terminal, redirected
// text, and actual document HTML without requiring HTTP or a browser.
async function project(source: string, dialect: "gfm" | "extended" = "gfm") {
  const options = parseCliArgs(["bun", "mdv", "--dialect", dialect]);
  async function html(target: "hosted" | "print") {
    const renderer = await createHtmlRenderer(options, target);
    try {
      return await renderer.render(source);
    } finally {
      renderer.dispose();
    }
  }
  return {
    terminals: {
      stdout: await renderStdout(source, options, 80, false, true),
      tui: await renderTuiSnapshot(source, dialect),
    },
    pages: {
      hosted: await html("hosted"),
      print: await html("print"),
      standalone: await renderStandalone(source, options),
    },
  };
}

const fixture = Bun.file(import.meta.dir + "/../fixtures/views/README.md");

test("alerts, inline directives and deleted text survive all five views", async () => {
  const { terminals, pages } = await project(await fixture.text(), "extended");
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toMatch(/ⓘ Note[\s\S]*?⚠ Warning[\s\S]*?Roll back/);
    expect(text, view).toContain("A sentence with inline text inside it.");
    expect(text, view).toContain("~~pending~~");
  }
  expect(terminals.stdout).toContain("~~deleted~~");
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toContain("</svg>NOTE</p>");
    expect(html, view).toContain("</svg>WARNING</p>");
    expect(html, view).toContain(
      "<p>A sentence with <span>inline <em>text</em></span> inside it.</p>",
    );
    expect(html, view).toContain("<del>deleted</del>");
    expect(html, view).toContain("<del>pending</del>");
  }
});

test("definition lists keep extended inline nodes in terms and definitions in all views", async () => {
  const source = [
    "~~Old~~ **term**",
    ": ~~removed~~ at 09:42",
    ": :note[**live**] H~2~O",
    "",
    "Replacement",
    "",
    ": ~~[old][ref]~~ and `new`",
    "",
    "[ref]: /archive",
  ].join("\r\n");
  const { terminals, pages } = await project(source, "extended");
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toMatch(
      /~~Old~~ term\s+~~removed~~ at 09:42\s+live H₂O\s+Replacement\s+~~old~~ and new/,
    );
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toContain(
      "<dl><dt><del>Old</del> <strong>term</strong></dt>" +
        "<dd><del>removed</del> at 09:42</dd>" +
        "<dd><span><strong>live</strong></span> H<sub>2</sub>O</dd>" +
        "<dt>Replacement</dt>" +
        '<dd><del><a href="/archive">old</a></del> and <code>new</code></dd></dl>',
    );
  }
});

test("only the opening paragraph of a quote can introduce an extended alert", async () => {
  const source = "> First paragraph.\n>\n> [!note]\n> Still quoted.\n\n> [!TiP]  \n> **Body**";
  const { terminals, pages } = await project(source, "extended");
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toContain("[!note]");
    expect(text, view).not.toContain("ⓘ Note");
    expect(text, view).toMatch(/☀ Tip\s+│ Body/);
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toContain(
      "<blockquote>\n<p>First paragraph.</p>\n<p>[!note]\nStill quoted.</p>",
    );
    expect(html, view).not.toContain('class="markdown-alert markdown-alert-note"');
    expect(html, view).toContain("</svg>TIP</p>\n<p><strong>Body</strong></p>");
  }
});

test("painted TUI and colored stdout agree on prose attributes and vertical gaps", async () => {
  const source = await fixture.text();
  const { frame } = await captureTuiFrame(source, "extended", await getSharedHighlighter());
  const options = parseCliArgs(["bun", "mdv", "--stdout", "--theme", "github-dark"]);
  const ansi = await renderStdout(source, options, frame.cols - 2, true);
  const lines = terminalText(ansi).split("\n");
  // Only the TUI has outer pane padding.
  const rowOf = (word: string) =>
    frame.lines.findIndex((line) => line.spans.some((s) => s.text.trim() === word));
  const top = rowOf("Release notes");
  const comment = frame.lines[rowOf("// build metadata")]?.spans.find((s) => s.text.includes("//"));
  expect(comment?.bg.a).toBe(1);
  expect(ansi).toContain("48;2;" + comment?.bg.toInts().slice(0, 3).join(";"));
  for (const [word, attributes, sgr] of [
    ["Release notes", TextAttributes.BOLD | TextAttributes.UNDERLINE, "1;4"],
    ["docs", TextAttributes.UNDERLINE, "4;38;5;4"],
    ["deleted", TextAttributes.STRIKETHROUGH, "9;38;5;8"],
    ["Deployment", TextAttributes.BOLD, "1"],
  ] as const) {
    const row = rowOf(word);
    const span = frame.lines[row]?.spans.find((s) => s.text.trim() === word);
    expect(span?.attributes, word).toBe(attributes);
    expect(ansi).toContain("\x1b[0;" + sgr + "m" + word);
    expect(lines[row - top], word).toContain(word);
  }
});

test("loose lists retain intervening paragraphs, multiple sublists and task states in order", async () => {
  const { terminals, pages } = await project(
    "0. root\n   - [x] before\n\n   after\n\n   4. next\n\n1. sibling",
  );
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toMatch(/0\. root\s+• \[x\] before\s+after\s+4\. next\s+1\. sibling/);
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toMatch(
      /<ol start="0">[\s\S]*?root[\s\S]*?checked disabled> before[\s\S]*?after[\s\S]*?<ol start="4">[\s\S]*?next[\s\S]*?sibling/,
    );
  }
});

test("nested quotes, tables, code and hard breaks survive in all projections", async () => {
  const source = [
    "- intro",
    "",
    "  > - [ ] Stage",
    "  >   - [x] Build",
    "  >",
    "  > | Path | Key |",
    "  > | --- | --- |",
    "  > | 海 | map |",
    "  >",
    "  > **Next**  ",
    "  > line",
    "",
    "  ~~~",
    "  nestedCode",
    "  ~~~",
    "",
    "  final",
  ].join("\n");
  const { terminals, pages } = await project(source);
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toMatch(
      /intro[\s\S]*?\[ \] Stage[\s\S]*?\[x\] Build[\s\S]*?Path[\s\S]*?Key[\s\S]*?海[\s\S]*?map[\s\S]*?Next\s*\n\s*line[\s\S]*?nestedCode[\s\S]*?final/,
    );
    expect(text.split("nestedCode"), view).toHaveLength(2);
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toMatch(
      /intro[\s\S]*?<blockquote>[\s\S]*?Stage[\s\S]*?checked disabled> Build[\s\S]*?<table>[\s\S]*?海[\s\S]*?map[\s\S]*?Next<\/strong><br>\nline[\s\S]*?<\/blockquote>[\s\S]*?<pre[\s\S]*?nestedCode[\s\S]*?final/,
    );
  }
});

test("a footnote can contain several paragraphs and a list", async () => {
  const { terminals, pages } = await project("Ref[^n]\n\n[^n]: first\n\n    more\n\n    - nested");
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toMatch(/Ref\[1\]\s+\[1\] first\s+more\s+• nested/);
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toMatch(
      /data-footnotes[\s\S]*?<p>first<\/p>\s+<p>more<\/p>\s+<ul>\s+<li>nested<\/li>/,
    );
  }
});

test("decode prose references once but keep code and escaped ampersands literal", async () => {
  const { terminals, pages } = await project("&amp;lt; and &lt; and `&lt;` and \\&amp;");
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toContain("&lt; and < and &lt; and &amp;");
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toContain("&amp;lt; and &lt; and <code>&amp;lt;</code> and &amp;amp;");
  }
});

test("reference labels resolve to the first definition; image alternatives and graphemes survive", async () => {
  const { terminals, pages } = await project(
    "[Guide][id] ![Map][ID] 👩‍💻 e\u0301 日本\n\n[ID]: /first\n[id]: /last",
  );
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toContain("Guide (/first) Map 👩‍💻 e\u0301 日本");
    expect(text, view).not.toContain("/last");
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toContain('<a href="/first">Guide</a>');
    expect(html, view).toContain(
      view === "standalone" ? '<a href="/first">Map</a>' : '<img src="/first" alt="Map">',
    );
    expect(html, view).toContain("👩‍💻 e\u0301 日本");
    expect(html, view).not.toContain("/last");
  }
});

test("footnotes are numbered on first reference, independently of definition order", async () => {
  const { terminals, pages } = await project(
    "Start[^z] then [^a] and [^z].\n\n[^a]: second\n\n[^z]: first",
  );
  for (const [view, text] of Object.entries(terminals)) {
    expect(text, view).toContain("Start[1] then [2] and [1].");
    expect(text, view).toContain("[1] first");
    expect(text, view).toContain("[2] second");
  }
  for (const [view, html] of Object.entries(pages)) {
    expect(html, view).toMatch(/href="#user-content-fn-z"[^>]*>1<\/a>/);
    expect(html, view).toMatch(/href="#user-content-fn-a"[^>]*>2<\/a>/);
    expect(html, view).toContain('id="user-content-fn-z">\n<p>first');
    expect(html, view).toContain('id="user-content-fn-a">\n<p>second');
  }
});
