/** Quotes, alerts and block directives share the same rail and nested flow. */
import type { Blockquote, RootContent } from "mdast";
import { alertKind, readAlert, type AlertKind } from "../util/alerts.js";
import type { Dialect } from "../dialect.js";
import { sourceSpan, type RenderChild } from "../render/document.js";
import type { DocumentColors, ThemeColors } from "../types.js";
import type { BoxSpec, Spec } from "../render/spec.js";

interface AlertStyle {
  label: string;
  icon: string;
  color: keyof ThemeColors;
}

/** Visual treatment per alert kind — labels match the GitHub web UI casing. */
const ALERT_STYLES: Record<AlertKind, AlertStyle> = {
  note: { label: "Note", icon: "ⓘ", color: "blue" }, // ⓘ
  tip: { label: "Tip", icon: "☀", color: "green" }, // ☀
  important: { label: "Important", icon: "❖", color: "purple" }, // ❖
  warning: { label: "Warning", icon: "⚠", color: "yellow" }, // ⚠
  caution: { label: "Caution", icon: "✖", color: "red" }, // ✖
};

type Quote = Blockquote | Extract<RootContent, { type: "containerDirective" | "leafDirective" }>;

export function blockquoteToSpec(
  colors: DocumentColors,
  node: Quote,
  render: RenderChild,
  dialect: Dialect,
): BoxSpec {
  const marker = node.type === "blockquote" && dialect === "extended" ? readAlert(node) : null;
  const name = node.type === "blockquote" ? marker?.kind : node.name;
  const kind = node.type === "blockquote" ? marker?.kind : alertKind(node.name);
  const alert = kind ? ALERT_STYLES[kind] : null;
  const barColor = colors.rail ?? (alert ? colors[alert.color] : colors.purple);
  const children: Spec[] = [];
  const span = sourceSpan(node);
  let cursor = span.start;

  function row(body?: Spec, source = { start: cursor, end: cursor }) {
    const rail: Spec = { kind: "text", chunks: [{ text: "│ ", fg: barColor }], source: null };
    children.push({
      kind: "box",
      flexDirection: "row",
      source,
      children: body ? [rail, body] : [rail],
    });
  }
  if (name) {
    const header = alert
      ? { text: alert.icon + " " + alert.label, fg: colors[alert.color] }
      : { text: name, fg: colors.fg };
    row({ kind: "text", chunks: [{ ...header, bold: true }], source: null });
    cursor++;
  }
  const blocks: RootContent[] =
    node.type === "leafDirective"
      ? [{ type: "paragraph", children: node.children, position: node.position }]
      : (marker?.children ?? node.children);
  for (const block of blocks) {
    const range = sourceSpan(block);
    while (cursor < range.start) {
      row();
      cursor++;
    }
    const spec = render(block, block.type === "blockquote" ? 2 : 4);
    if (!spec) continue;
    // The marker occupied the first line of the original paragraph.
    range.start = Math.min(range.end, Math.max(cursor, range.start));
    const text = spec.children[0];
    if (block.type === "paragraph" && text?.kind === "text") {
      for (const chunk of text.chunks) {
        chunk.italic = true;
        if (chunk.fg === colors.fg) chunk.fg = colors.quote ?? colors.gray;
      }
      row(text, range);
    } else if (block.type === "blockquote") {
      children.push(spec);
    } else {
      row(spec, range);
    }
    cursor = range.end + 1;
  }
  // A directive closing fence is syntax, not an empty quoted line.
  while (node.type === "blockquote" && cursor <= span.end) {
    row();
    cursor++;
  }
  return {
    kind: "box",
    block: "blockquote",
    marginTop: 1,
    marginBottom: 1,
    paddingLeft: 2,
    source: null,
    children,
  };
}
