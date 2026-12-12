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
  const differences = results.filter((r) => !r.pass);
  // No skips or percentage threshold. Report improvements as well as regressions.
  expect(differences.map((r) => r.example.example)).toEqual([
    611,
    615,
    617,
    620,
    621, // base examples without GFM literal autolinks
    633,
    634,
    635, // protocol autolinks
    649,
    650, // HTML comments changed after CommonMark 0.29
    657, // tagfilter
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
