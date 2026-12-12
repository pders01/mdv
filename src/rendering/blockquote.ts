/** Quotes, alerts and block directives share the same rail and nested flow. */
import type { Blockquote, RootContent } from "mdast";
import type { Dialect } from "../dialect.js";
import { sourceSpan, type RenderChild } from "../render/document.js";
import type { DocumentColors, ThemeColors, RenderBlock } from "../types.js";
import type { BoxSpec, Spec } from "../render/spec.js";

/**
 * Token with optional text content (for recursive extraction).
 * Structural shape — deliberately not extending marked's Token union.
 */
interface ContentToken {
  type?: string;
  tokens?: ContentToken[];
  text?: string;
  raw?: string;
  alertKind?: AlertKind;
}

interface AlertStyle {
  label: string;
  icon: string;
  color: keyof ThemeColors;
}

/** Visual treatment per alert kind — labels match the GitHub web UI casing. */
const ALERT_STYLES: Record<NonNullable<ContentToken["alertKind"]>, AlertStyle> = {
  note: { label: "Note", icon: "ⓘ", color: "blue" }, // ⓘ
  tip: { label: "Tip", icon: "☀", color: "green" }, // ☀
  important: { label: "Important", icon: "❖", color: "purple" }, // ❖
  warning: { label: "Warning", icon: "⚠", color: "yellow" }, // ⚠
  caution: { label: "Caution", icon: "✖", color: "red" }, // ✖
};

/**
 * Extract text from blockquote tokens recursively
 */
export function extractBlockquoteText(token: ContentToken): string {
  if (token.text) return token.text;
  if (!token.tokens) return token.raw || "";

  return token.tokens
    .map((t) => {
      if (t.type === "paragraph" || t.type === "text") {
        return t.text || t.raw || "";
      }
      if (t.type === "blockquote") {
        return "> " + extractBlockquoteText(t);
      }
      return extractBlockquoteText(t);
    })
    .join("\n")
    .trim();
}

/**
 * Convert a blockquote token to a RenderBlock (pure function, no OpenTUI dependency)
 */
export function blockquoteToBlock(colors: ThemeColors, token: ContentToken): RenderBlock {
  const textContent = extractBlockquoteText(token);
  const alert = token.alertKind ? ALERT_STYLES[token.alertKind] : null;
  const barColor = alert ? colors[alert.color] : colors.purple;

  if (alert) {
    return {
      type: "blockquote",
      lines: [
        [
          { text: "│ ", fg: barColor, bold: false, italic: false },
          { text: `${alert.icon} ${alert.label}`, fg: barColor, bold: true, italic: false },
        ],
        [
          { text: "│ ", fg: barColor, bold: false, italic: false },
          { text: textContent, fg: colors.gray, bold: false, italic: true },
        ],
      ],
      indent: 0,
      marginTop: 1,
      marginBottom: 1,
    };
  }

  return {
    type: "blockquote",
    lines: [
      [
        { text: "│ ", fg: barColor, bold: false, italic: false },
        { text: textContent, fg: colors.gray, bold: false, italic: true },
      ],
    ],
    indent: 0,
    marginTop: 1,
    marginBottom: 1,
  };
}

/** Recognized GitHub alert kinds. Lower-case for renderer dispatch. */
export type AlertKind = "note" | "tip" | "important" | "warning" | "caution";

/**
 * The marker is presentation syntax. Copy only the affected paragraph and
 * text node so a later layout still sees the marker in the original tree.
 */
function readAlert(node: Blockquote) {
  const first = node.children[0];
  if (first?.type !== "paragraph") return null;
  const marker = first.children[0];
  if (marker?.type !== "text") return null;
  const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?=\s|$)(?:\r?\n)?/.exec(marker.value);
  if (!match) return null;

  const value = marker.value.slice(match[0].length);
  const children = first.children.slice(1);
  if (value) children.unshift({ ...marker, value });
  return {
    kind: match[1]!.toLowerCase() as AlertKind,
    children: [{ ...first, children }, ...node.children.slice(1)],
  };
}

type Quote = Blockquote | Extract<RootContent, { type: "containerDirective" | "leafDirective" }>;

export function blockquoteToSpec(
  colors: DocumentColors,
  node: Quote,
  render: RenderChild,
  dialect: Dialect,
): BoxSpec {
  const marker = node.type === "blockquote" && dialect === "extended" ? readAlert(node) : null;
  const name = node.type === "blockquote" ? marker?.kind : node.name;
  const kind = name
    ? (Object.keys(ALERT_STYLES) as AlertKind[]).find((k) => k === name.toLowerCase())
    : undefined;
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
