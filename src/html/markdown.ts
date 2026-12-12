/** Compile the shared Markdown grammar to HTML independently of delivery. */
import type { Processor } from "unified";
import { DEFAULT_DIALECT, type Dialect } from "../dialect.js";
import { createParser } from "../markdown.js";
import remarkAlert from "remark-github-blockquote-alert";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import type { Code } from "mdast";
import type { CodeAdapterRegistry } from "./adapters/index.js";
import { escapeAttr, escapeHtml } from "../util/escape.js";

type MarkdownProcessor = Processor<undefined, undefined, undefined, undefined, string>;

export function createMarkdown(
  registry: CodeAdapterRegistry,
  dialect: Dialect = DEFAULT_DIALECT,
): MarkdownProcessor {
  const parser = createParser(dialect);
  if (dialect === "extended") parser.use(remarkAlert);
  const html = parser.use(remarkRehype, {
    allowDangerousHtml: true,
    handlers: {
      code(_state, node: Code) {
        const lang = (node.lang ?? "").trim();
        const adapter = registry.resolve(lang);
        if (adapter) return { type: "raw", value: adapter.render(node.value, lang) };
        const cls = lang ? ` class="language-${escapeAttr(lang)}"` : "";
        const body = node.value ? escapeHtml(node.value) + "\n" : "";
        return { type: "raw", value: `<pre><code${cls}>${body}</code></pre>` };
      },
    },
  });
  if (dialect === "extended") html.use(rehypeKatex);
  if (dialect !== "commonmark") html.use(rehypeResponsiveTables);
  return html.use(rehypeStringify, {
    allowDangerousHtml: true,
    closeSelfClosing: dialect === "commonmark",
    // Conventional HTML output uses named refs (`&lt;`, `&gt;`, `&amp;`).
    // Default hex refs (`&#x3C;`) are equivalent to browsers but break
    // toContain-style assertions that expect the readable form.
    characterReferences: { useNamedReferences: true },
  }) as unknown as MarkdownProcessor;
}

type HastNode = {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
  value?: string;
};

/** Add semantic labels and a scroll boundary so tables adapt without clipping prose. */
function rehypeResponsiveTables() {
  return (tree: HastNode) => {
    const visit = (parent: HastNode) => {
      if (!parent.children) return;
      const next: HastNode[] = [];
      for (const child of parent.children) {
        if (child.type === "element" && child.tagName === "table") {
          const headers: string[] = [];
          const findHeaders = (node: HastNode) => {
            if (node.type === "element" && node.tagName === "th") {
              headers.push(textContent(node).trim());
            }
            node.children?.forEach(findHeaders);
          };
          findHeaders(child);
          const labelCells = (node: HastNode) => {
            if (node.type === "element" && node.tagName === "tr") {
              let cellIndex = 0;
              for (const cell of node.children ?? []) {
                if (cell.type === "element" && cell.tagName === "td") {
                  cell.properties = { ...cell.properties, dataLabel: headers[cellIndex] ?? "" };
                  cellIndex++;
                }
              }
            }
            node.children?.forEach(labelCells);
          };
          labelCells(child);
          next.push({
            type: "element",
            tagName: "div",
            properties: { className: ["mdv-table-wrap"] },
            children: [child],
          });
        } else {
          visit(child);
          next.push(child);
        }
      }
      parent.children = next;
    };
    visit(tree);
  };
}

function textContent(node: HastNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(textContent).join("");
}

export function renderMarkdown(
  registry: CodeAdapterRegistry,
  source: string,
  dialect: Dialect = DEFAULT_DIALECT,
): string {
  const result = String(createMarkdown(registry, dialect).processSync(source));
  return dialect === "extended" ? collapseRuns(result) : result;
}

/**
 * `mdast-util-gfm-table` inserts a whitespace text node between every row
 * and cell, which `rehype-stringify` faithfully emits as a newline each.
 * The result is 10+ blank lines preceding every `<table>`. Browsers don't
 * care, but the output is unreadable for diffing and snapshot reviews.
 * Collapsing runs of 3+ newlines to 2 is HTML-equivalent (block-level
 * whitespace is collapsed by the rendering engine) and keeps snapshots
 * stable across remark-gfm internal changes.
 */
function collapseRuns(html: string): string {
  return html.replace(/\n{3,}/g, "\n\n");
}
