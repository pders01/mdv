import { expect, test } from "bun:test";
import { parseCliArgs } from "../../cli.js";
import { renderStdout } from "../../stdout.js";
import { renderTuiSnapshot } from "../golden/tui-helper.js";
import { createHtmlRenderer } from "../../html/renderer.js";
import { renderStandalone } from "../../html/export.js";

// Same source, different contracts. Inspect the painted terminal, redirected
// text, and actual document HTML without requiring HTTP or a browser.
async function project(source: string) {
  const options = parseCliArgs(["bun", "mdv", "--dialect", "gfm"]);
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
      tui: await renderTuiSnapshot(source, "gfm"),
    },
    pages: {
      hosted: await html("hosted"),
      print: await html("print"),
      standalone: await renderStandalone(source, options),
    },
  };
}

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
