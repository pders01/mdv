/** One-shot terminal rendering. No raw input, alternate screen, cursor controls, or UI lifecycle. */
import { readSingleDocument, type DocumentSource } from "./source.js";
import type { CliArgs } from "./cli.js";
import { createHighlighterInstance, loadFenceLanguages } from "./highlighting/shiki.js";
import { extractThemeColors, plainColors } from "./theme/colors.js";
import { resolveTheme } from "./theme/system.js";
import { prerenderMermaid } from "./rendering/mermaid.js";
import { createReaderRenderer } from "./rendering/reader.js";
import { parseDocument } from "./markdown.js";
import { hasCodeSurface } from "./util/markdown.js";
import { layoutDocument } from "./render/document.js";
import { specsToAnsi } from "./render/ansi.js";

export function stdoutColorEnabled(
  mode: CliArgs["color"],
  isTTY: boolean,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (mode !== "auto") return mode === "always";
  if (env.NO_COLOR) return false;
  if (env.FORCE_COLOR !== undefined) return env.FORCE_COLOR !== "0";
  return isTTY;
}

export async function renderStdout(
  content: string,
  args: CliArgs,
  width: number,
  color: boolean,
  redirected = false,
): Promise<string> {
  if (!content.trim()) return "";
  // An explicit theme is a CLI contract even when its colors won't be emitted.
  if (!color && args.theme !== "auto") {
    const { bundledThemes, isSpecialTheme } = await import("shiki");
    if (!isSpecialTheme(args.theme) && !Object.hasOwn(bundledThemes, args.theme)) {
      throw new Error(`Theme \`${args.theme}\` is not included in this bundle.`);
    }
  }

  const document = parseDocument(content, args.dialect);
  // Prose, inline code and tables use the terminal palette, not the syntax theme.
  const instance =
    color && (args.theme !== "auto" || hasCodeSurface(document.tree))
      ? await createHighlighterInstance(resolveTheme(args.theme), { auto: args.theme === "auto" })
      : undefined;
  try {
    const colors = instance
      ? extractThemeColors(instance.highlighter, instance.theme)
      : plainColors;
    if (instance) {
      instance.colors = colors;
      await loadFenceLanguages(instance, document.tree);
    }
    const diagrams =
      !args.noMermaid && args.dialect === "extended"
        ? await prerenderMermaid(document, { availableWidth: Math.max(1, width - 2) })
        : undefined;
    // Match the reader on a terminal. Explicit widths and pipes own their measure.
    const proseColumns = args.width ?? (redirected ? width : undefined);
    const terminalLayout = args.layout === "terminal";
    const specs = layoutDocument(
      document,
      createReaderRenderer(colors, instance, width, diagrams?.renders, {
        proseColumns,
        fitTables: terminalLayout,
      }),
    );
    return specsToAnsi(specs, {
      width,
      color,
      tableSourceLines: redirected && !terminalLayout ? content.split(/\r\n?|\n/) : undefined,
      background: colors.bg,
      codeBackground: colors.codeBg,
    });
  } finally {
    instance?.highlighter.dispose();
  }
}

export async function startStdout(args: CliArgs, source: DocumentSource): Promise<void> {
  const content = await readSingleDocument(source, "--stdout");
  const columns = process.stdout.isTTY ? process.stdout.columns : 80;
  const width = args.width ?? (Number.isSafeInteger(columns) && columns > 0 ? columns : 80);
  const color = stdoutColorEnabled(args.color, Boolean(process.stdout.isTTY));
  const output = await renderStdout(content, args, width, color, !process.stdout.isTTY);
  // Bun's awaited writer handles pipe backpressure without a TUI output buffer.
  if (output) await Bun.write(Bun.stdout, output);
}
