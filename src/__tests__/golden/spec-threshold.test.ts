import { test, expect } from "bun:test";
import { comparableHtml, normalizeHtml, runBench } from "../../../scripts/lib/spec-bench.js";

test("CommonMark 0.31.2: every official example passes", async () => {
  const { results } = await runBench();
  expect(results).toHaveLength(652);
  expect(results.filter((result) => !result.pass)).toEqual([]);
});

test("GFM 0.29-gfm: track every difference from the published HTML", async () => {
  const { results } = await runBench({ dialect: "gfm" });
  expect(results).toHaveLength(677);
  expect(results.filter((r) => r.error !== undefined)).toEqual([]);
  const extensions = results.filter((r) => r.example.section.endsWith("(extension)"));
  expect(extensions).toHaveLength(28);
  expect(extensions.filter((r) => !r.pass)).toEqual([]);
  // Pin the actual output too: an unrelated bug on one of these examples
  // must not be hidden just because its example number already differs.
  // Five base HTML examples require script/style tags that §6.11 filters.
  const filtered = [140, 141, 142, 145, 147];
  for (const id of filtered) {
    const { example, actual, pass } = results[id - 1]!;
    expect(pass).toBe(false);
    expect(normalizeHtml(actual)).toBe(
      normalizeHtml(example.html.replace(/<(?=\/?(?:script|style))/g, "&lt;")),
    );
  }
  const differences = results.filter((r) => !r.pass && !filtered.includes(r.example.example));
  expect(differences.map((r) => [r.example.example, r.actual])).toEqual([
    // Base examples without GFM literal autolinks.
    [611, '<p>&lt;<a href="http://foo.bar/baz">http://foo.bar/baz</a> bim></p>'],
    [615, '<p>&lt;<a href="mailto:foo+@bar.example.com">foo+@bar.example.com</a>></p>'],
    [617, '<p>&lt; <a href="http://foo.bar">http://foo.bar</a> ></p>'],
    [620, '<p><a href="http://example.com">http://example.com</a></p>'],
    [621, '<p><a href="mailto:foo@bar.example.com">foo@bar.example.com</a></p>'],
    // HTML comments changed after CommonMark 0.29.
    [649, "<p>foo <!-- not a comment -- two hyphens --></p>"],
    [650, "<p>foo <!--> foo --></p>\n<p>foo <!-- foo---></p>"],
  ]);
});

test("GFM comparison preserves checkbox state, alignment, cells and links", () => {
  const tasks = (html: string) => comparableHtml(html, "gfm", "Task list items (extension)");
  expect(tasks('<input type="checkbox" checked disabled>')).not.toBe(
    tasks('<input type="checkbox" disabled>'),
  );
  const tables = (html: string) => comparableHtml(html, "gfm", "Tables (extension)");
  expect(tables('<td align="right" data-label="Score">42</td>')).toBe('<td align="right">42</td>');
  expect(tables('<a href="/abc">def</a>')).not.toBe("def");
});

test("comparison preserves raw HTML, attribute values and significant whitespace", () => {
  expect(normalizeHtml("<!--hidden-->")).not.toBe("");
  expect(normalizeHtml('<a title="&quot;">')).toBe('<a title="&quot;">');
  expect(normalizeHtml("<pre><code> \n\n\n</code></pre>")).toContain(" \n\n\n");
  expect(normalizeHtml("foo <!--> foo --&gt;")).toBe("foo <!--> foo -->");
});
