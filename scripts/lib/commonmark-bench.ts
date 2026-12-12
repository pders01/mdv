/** CommonMark 0.31.2: shared by the CLI benchmark and the offline conformance gate. */
import { createHash } from "node:crypto";
import { CodeAdapterRegistry } from "../../src/html/adapters/index.js";
import { createMarkdown } from "../../src/html/markdown.js";

const SPEC = new URL("../../src/__tests__/fixtures/commonmark/0.31.2.json", import.meta.url);
const SHA256 = "d431b29d97b6f73e69d547109cf5081578fac931e72afe95639ebe766c1b2a20";

export interface SpecExample {
  markdown: string;
  html: string;
  example: number;
  start_line: number;
  end_line: number;
  section: string;
}

export interface ExampleResult {
  example: SpecExample;
  pass: boolean;
  actual: string;
  error?: string;
}

export interface BenchSummary {
  total: number;
  pass: number;
  results: ExampleResult[];
  bySection: Map<string, { pass: number; total: number; failures: ExampleResult[] }>;
}

export async function loadSpec(): Promise<SpecExample[]> {
  const bytes = await Bun.file(SPEC).arrayBuffer();
  if (createHash("sha256").update(new Uint8Array(bytes)).digest("hex") !== SHA256) {
    throw new Error("CommonMark fixture differs from the official 0.31.2 corpus");
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Only reconcile serializer differences in the pinned corpus. Do not remove
 * comments, fold whitespace inside code, or unescape attributes. */
export function normalizeHtml(html: string): string {
  return html.replace(/\n$/, "").replace(/<[^>]*>|&gt;|&quot;/g, (part) => {
    if (part === "&gt;") return ">";
    if (part === "&quot;") return '"';
    return part;
  });
}

export interface RunOptions {
  /** Filter by section name (case-insensitive substring match). */
  section?: string;
  /** Cap the number of examples processed (default: all). */
  limit?: number;
}

export async function runBench(opts: RunOptions = {}): Promise<BenchSummary> {
  const spec = await loadSpec();
  const filtered = opts.section
    ? spec.filter((e) => e.section.toLowerCase().includes(opts.section!.toLowerCase()))
    : spec;
  const subset = filtered.slice(0, opts.limit ?? filtered.length);

  // No syntax highlighting: exercise the reader’s own plain HTML output.
  const processor = createMarkdown(new CodeAdapterRegistry(), "commonmark");
  const results: ExampleResult[] = [];

  for (const ex of subset) {
    let actual = "";
    let error: string | undefined;
    try {
      actual = String(processor.processSync(ex.markdown));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const pass = !error && normalizeHtml(actual) === normalizeHtml(ex.html);
    results.push({ example: ex, pass, actual, error });
  }

  const bySection = new Map<string, { pass: number; total: number; failures: ExampleResult[] }>();
  for (const r of results) {
    const slot = bySection.get(r.example.section) ?? { pass: 0, total: 0, failures: [] };
    slot.total += 1;
    if (r.pass) slot.pass += 1;
    else slot.failures.push(r);
    bySection.set(r.example.section, slot);
  }

  return {
    total: results.length,
    pass: results.filter((r) => r.pass).length,
    results,
    bySection,
  };
}
