/** One-shot terminal rendering. No raw input, alternate screen, cursor controls, or UI lifecycle. */
import { readContent, type DocumentSource } from "./source.js";
import type { CliArgs } from "./cli.js";
import { createHighlighterInstance, loadLangsForContent } from "./highlighting/shiki.js";
import { extractThemeColors, plainColors } from "./theme/colors.js";
import { resolveTheme } from "./theme/system.js";
import { prerenderMermaid } from "./rendering/mermaid.js";
import { createSpecRenderer } from "./rendering/index.js";
import { parseDocument } from "./markdown.js";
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
  preserveTables = false,
): Promise<string> {
  if (!content.trim()) return "";
  // An explicit theme is a CLI contract even when its colors won't be emitted.
  if (!color && args.theme !== "auto") {
    const { bundledThemes, isSpecialTheme } = await import("shiki");
    if (!isSpecialTheme(args.theme) && !Object.hasOwn(bundledThemes, args.theme)) {
      throw new Error(`Theme \`${args.theme}\` is not included in this bundle.`);
    }
  }

  const instance = color ? await createHighlighterInstance(resolveTheme(args.theme)) : undefined;
  try {
    const colors = instance
      ? extractThemeColors(instance.highlighter, instance.theme)
      : plainColors;
    if (instance) {
      instance.colors = colors;
      await loadLangsForContent(instance, content);
    }
    const document = parseDocument(content, args.dialect);
    const diagrams =
      !args.noMermaid && args.dialect === "extended"
        ? await prerenderMermaid(document, { availableWidth: Math.max(1, width - 2) })
        : undefined;
    const specs = layoutDocument(
      document,
      createSpecRenderer(colors, instance, width, { mermaidRenders: diagrams?.renders }),
    );
    return specsToAnsi(specs, {
      width,
      color,
      tableSourceLines: preserveTables ? content.split(/\r\n?|\n/) : undefined,
      foreground: colors.fg,
      background: colors.bg,
      codeBackground: colors.codeBg,
    });
  } finally {
    instance?.highlighter.dispose();
  }
}

export async function startStdout(args: CliArgs, source: DocumentSource): Promise<void> {
  if (source.kind === "directory") throw new Error("--stdout requires a regular file or stdin");
  const content = source.kind === "stdin" ? source.content : await readContent(source.path);
  const columns = process.stdout.isTTY ? process.stdout.columns : 80;
  const width = args.width ?? (Number.isSafeInteger(columns) && columns > 0 ? columns : 80);
  const color = stdoutColorEnabled(args.color, Boolean(process.stdout.isTTY));
  const output = await renderStdout(content, args, width, color, !process.stdout.isTTY);
  // Bun's awaited writer handles pipe backpressure without a TUI output buffer.
  if (output) await Bun.write(Bun.stdout, output);
}
