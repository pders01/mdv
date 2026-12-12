import { test, expect } from "bun:test";
import { normalizeHtml, runBench } from "../../../scripts/lib/commonmark-bench.js";

test("CommonMark 0.31.2: every official example passes", async () => {
  const { results } = await runBench();
  expect(results).toHaveLength(652);
  expect(results.filter((result) => !result.pass)).toEqual([]);
});

test("comparison preserves raw HTML, attribute values and significant whitespace", () => {
  expect(normalizeHtml("<!--hidden-->")).not.toBe("");
  expect(normalizeHtml('<a title="&quot;">')).toBe('<a title="&quot;">');
  expect(normalizeHtml("<pre><code> \n\n\n</code></pre>")).toContain(" \n\n\n");
  expect(normalizeHtml("foo <!--> foo --&gt;")).toBe("foo <!--> foo -->");
});
