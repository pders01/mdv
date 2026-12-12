/** Offline examples shared by the spec CLI and the regression suite. */
import { createHash } from "node:crypto";
import { CodeAdapterRegistry } from "../../src/html/adapters/index.js";
import { createMarkdown } from "../../src/html/markdown.js";

const corpora = {
  commonmark: {
    name: "CommonMark 0.31.2",
    file: "commonmark/0.31.2.json",
    sha256: "d431b29d97b6f73e69d547109cf5081578fac931e72afe95639ebe766c1b2a20",
  },
  gfm: {
    name: "GFM 0.29-gfm",
    file: "gfm/0.29-gfm.json",
    sha256: "d00c198d6ffb27c6154d722e99024ed4137eb49e7b7fb6e04babdad17034f2be",
  },
};
export type Corpus = keyof typeof corpora;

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
  name: string;
  total: number;
  pass: number;
  results: ExampleResult[];
  bySection: Map<string, { pass: number; total: number; failures: ExampleResult[] }>;
}

export async function loadSpec(dialect: Corpus = "commonmark"): Promise<SpecExample[]> {
  const { name, file, sha256 } = corpora[dialect];
  const spec = new URL("../../src/__tests__/fixtures/" + file, import.meta.url);
  const bytes = await Bun.file(spec).arrayBuffer();
  if (createHash("sha256").update(new Uint8Array(bytes)).digest("hex") !== sha256) {
    throw new Error(name + " fixture checksum mismatch");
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

/** Compare real reader output, not a second, spec-only renderer. Reconcile
 * only the serializer and decorations present in these GFM sections. */
export function comparableHtml(html: string, dialect: Corpus, section: string): string {
  let result = normalizeHtml(html);
  if (dialect === "commonmark") return result;
  result = result.replace(/<(hr|br|img [^>]*) \/>/g, "<$1>");
  if (section === "Tables (extension)") {
    return result
      .replace(/<div class="mdv-table-wrap" tabindex="0">(<table>[\s\S]*?<\/table>)<\/div>/g, "$1")
      .replace(/(<td(?: align="(?:left|center|right)")?) data-label="[^"]*">/g, "$1>");
  }
  if (section === "Task list items (extension)") {
    return result
      .replaceAll('<ul class="contains-task-list">', "<ul>")
      .replaceAll('<li class="task-list-item">', "<li>")
      .replaceAll(
        '<input type="checkbox" checked disabled>',
        '<input checked="" disabled="" type="checkbox">',
      )
      .replaceAll('<input type="checkbox" disabled>', '<input disabled="" type="checkbox">');
  }
  return result;
}

export interface RunOptions {
  dialect?: Corpus;
  /** Filter by section name (case-insensitive substring match). */
  section?: string;
  /** Cap the number of examples processed (default: all). */
  limit?: number;
}

export async function runBench(opts: RunOptions = {}): Promise<BenchSummary> {
  const dialect = opts.dialect ?? "commonmark";
  const spec = await loadSpec(dialect);
  const filtered = opts.section
    ? spec.filter((e) => e.section.toLowerCase().includes(opts.section!.toLowerCase()))
    : spec;
  const subset = filtered.slice(0, opts.limit ?? filtered.length);

  // No syntax highlighting: exercise the reader’s own plain HTML output.
  const processor = createMarkdown(new CodeAdapterRegistry(), dialect);
  const results: ExampleResult[] = [];

  for (const ex of subset) {
    let actual = "";
    let error: string | undefined;
    try {
      actual = String(processor.processSync(ex.markdown));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const pass =
      error === undefined &&
      comparableHtml(actual, dialect, ex.section) === comparableHtml(ex.html, dialect, ex.section);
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
    name: corpora[dialect].name,
    total: results.length,
    pass: results.filter((r) => r.pass).length,
    results,
    bySection,
  };
}
