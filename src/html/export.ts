/** A portable document, not a snapshot of the server UI. */
import { basename } from "node:path";
import { readSingleDocument, type DocumentSource } from "../source.js";
import { escapeHtml } from "../util/escape.js";
import { inlineMermaidScript } from "./adapters/mermaid.js";
import { documentStyles } from "./styles.js";
import { createHtmlRenderer, type HtmlOptions } from "./renderer.js";

export async function renderStandalone(source: string, options: HtmlOptions, title = "Markdown") {
  const renderer = await createHtmlRenderer(options, "standalone");
  try {
    const [content, css] = await Promise.all([renderer.render(source), documentStyles()]);
    // Author HTML is escaped. Only the diagram adapter can emit this element.
    const script =
      renderer.mermaid && content.includes('<pre class="mermaid">')
        ? await inlineMermaidScript(renderer.mermaid)
        : "";
    // The only executable code is the exact loader below and its bundled import.
    // The hash covers no author content. Documents without diagrams deny all JS.
    const scripts = script
      ? `'sha256-${new Bun.CryptoHasher("sha256").update(script).digest("base64")}' 'strict-dynamic'`
      : "'none'";
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${scripts}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="color-scheme" content="light dark">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style>
${css}
</style>
</head>
<body>
<main class="mdv-prose">
${content}
</main>
${script ? `<script type="module">${script}</script>\n` : ""}</body>
</html>
`;
  } finally {
    renderer.dispose();
  }
}

export async function startHtml(options: HtmlOptions, source: DocumentSource): Promise<void> {
  const content = await readSingleDocument(source, "--html");
  const title = source.kind === "file" ? basename(source.path) : "Markdown";
  await Bun.write(Bun.stdout, await renderStandalone(content, options, title));
}
