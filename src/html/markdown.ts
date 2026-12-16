/** Compile the shared Markdown grammar to HTML independently of delivery. */
import type { Processor } from "unified";
import { DEFAULT_DIALECT, type Dialect } from "../dialect.js";
import { createParser } from "../markdown.js";
import { alertKind, readAlert } from "../util/alerts.js";
import { getAlertIcon } from "remark-github-blockquote-alert";
import remarkRehype, { defaultHandlers } from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import type { Blockquote, Code, Paragraph, Root } from "mdast";
import type { CodeAdapterRegistry } from "./adapters/index.js";
import { escapeAttr, escapeHtml } from "../util/escape.js";

type MarkdownProcessor = Processor<undefined, undefined, undefined, undefined, string>;

export type HtmlTarget = "hosted" | "standalone" | "print";

// GFM §6.11 changes only the leading "<" of nine tag names. This is
// Markdown semantics, not sanitization: hosted input must still be trusted.
const filteredTag =
  /<(?=\/?(?:title|textarea|style|xmp|iframe|noembed|noframes|script|plaintext)[\t\n\f\r />])/gi;
const filteredInlineTag = new RegExp("^" + filteredTag.source, "i");

export function createMarkdown(
  registry: CodeAdapterRegistry,
  dialect: Dialect = DEFAULT_DIALECT,
  target: HtmlTarget = "hosted",
  prepareCode?: (tree: Root) => Promise<void>,
): MarkdownProcessor {
  const standalone = target === "standalone";
  const parser = createParser(dialect);
  // Prepare grammars after parsing and before the synchronous code handler.
  // Plain conformance and fixture processors still support processSync.
  if (prepareCode) parser.use(() => prepareCode);
  const html = parser.use(remarkRehype, {
    allowDangerousHtml: !standalone,
    handlers: {
      textDirective(state, node) {
        // Only phrasing content is valid inside a paragraph. Never forward
        // arbitrary author attributes into the exported document.
        return { type: "element", tagName: "span", properties: {}, children: state.all(node) };
      },
      blockquote(state, node: Blockquote) {
        const marker = dialect === "extended" ? readAlert(node) : null;
        return defaultHandlers.blockquote(
          state,
          marker ? alertBlock(marker.kind, marker.children) : node,
        );
      },
      containerDirective(state, node) {
        return defaultHandlers.blockquote(state, alertBlock(node.name, node.children));
      },
      leafDirective(state, node) {
        return defaultHandlers.blockquote(
          state,
          alertBlock(node.name, [{ type: "paragraph", children: node.children }]),
        );
      },
      // Only adapter-generated markup may bypass escaping in a portable file.
      // Keep author HTML visible as text, including inline tags and comments.
      html(_, node, parent) {
        if (standalone) return { type: "text", value: node.value };
        // Flow HTML may contain several tags. An inline node is one token;
        // don't rewrite tag-like strings inside its attributes.
        let value = node.value;
        if (dialect === "gfm") {
          const flow =
            parent?.type === "root" ||
            parent?.type === "blockquote" ||
            parent?.type === "listItem" ||
            parent?.type === "footnoteDefinition";
          value = value.replace(flow ? filteredTag : filteredInlineTag, "&lt;");
        }
        return { type: "raw", value };
      },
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
  if (standalone) html.use(rehypePortableReferences);
  if (dialect === "extended")
    html.use(rehypeKatex, { output: standalone ? "mathml" : "htmlAndMathml" });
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

// Use the normal blockquote handler for nested flow, with the same alert
// title and icon for both syntaxes. Unknown names are text, not markup.
function alertBlock(name: string, body: Blockquote["children"]): Blockquote {
  const kind = alertKind(name);
  const title: Paragraph = {
    type: "paragraph",
    data: { hProperties: { className: ["markdown-alert-title"], dir: "auto" } },
    children: kind
      ? [getAlertIcon(kind), { type: "text", value: kind.toUpperCase() }]
      : [{ type: "text", value: name }],
  };
  return {
    type: "blockquote",
    data: {
      hName: "div",
      hProperties: {
        className: kind ? ["markdown-alert", "markdown-alert-" + kind] : ["markdown-alert"],
        dir: "auto",
      },
    },
    children: [title, ...body],
  };
}

type HastNode = {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
  value?: string;
};

/** Handle links after reference resolution, before adding generated math.
 * No document URL is ever passed to a filesystem or network API.
 */
function rehypePortableReferences() {
  const visit = (node: HastNode, inLink = false) => {
    const props = node.properties;
    if (props && node.tagName === "img") {
      const src = String(props.src ?? "");
      const label = String(props.alt || props.title || src || "Image");
      node.tagName = inLink ? "span" : "a";
      node.properties = inLink ? {} : { href: src, title: props.title };
      node.children = [{ type: "text", value: label }];
    }
    const link = node.tagName === "a";
    if (link && node.properties) {
      // Resolve like a browser so mixed case, whitespace and control characters
      // cannot disguise non-navigational schemes. Keep relative URLs relative.
      const href = String(node.properties.href ?? "");
      const url = URL.parse(href, "https://mdv.invalid/");
      if (!url || !["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) {
        delete node.properties.href;
      }
    }
    for (const child of node.children ?? []) visit(child, inLink || link);
  };
  return (tree: HastNode) => visit(tree);
}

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
            properties: { className: ["mdv-table-wrap"], tabIndex: 0 },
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
