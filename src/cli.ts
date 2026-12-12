/**
 * CLI argument parsing and help text.
 *
 * Single source of truth: the OPTIONS table below. parseArgs config and the
 * help text are both derived from it, so adding a flag is one entry — no
 * second edit somewhere else.
 */

import { parseArgs, type ParseArgsConfig } from "util";
import { DEFAULT_DIALECT, parseDialect, type Dialect } from "./dialect.js";

// =============================================================================
// Option metadata (single source of truth)
// =============================================================================

type OptionType = "string" | "boolean";

interface OptionDef {
  /** Long flag name (used as the parseArgs key and the `--name` form). */
  name: string;
  /** Short flag (single character). */
  short?: string;
  /** Type of the option's value. */
  type: OptionType;
  /** Allow multiple occurrences (parseArgs). */
  multiple?: boolean;
  /** Default for string options (parseArgs treats the field as the literal default). */
  default?: string;
  /** Placeholder shown in help (e.g. "<name>"). */
  valueDesc?: string;
  /** One-line description in help. */
  description: string;
  /** Section the option appears under in help output. */
  group: HelpGroup;
}

type HelpGroup = "general" | "stdout" | "serve";

/** Defaults referenced from both the OPTIONS table and the parseCliArgs fallback. */
const DEFAULT_THEME = "auto";
const DEFAULT_PORT = 4280;
const DEFAULT_HOST = "localhost";

const OPTIONS: readonly OptionDef[] = [
  // general
  {
    name: "dialect",
    type: "string",
    default: DEFAULT_DIALECT,
    valueDesc: "<name>",
    description: `Markdown syntax: commonmark, gfm, or extended (default: ${DEFAULT_DIALECT})`,
    group: "general",
  },
  {
    name: "theme",
    short: "t",
    type: "string",
    default: DEFAULT_THEME,
    valueDesc: "<name>",
    description: "Set syntax highlighting theme (default: auto, follows system light/dark)",
    group: "general",
  },
  {
    name: "list-themes",
    short: "T",
    type: "boolean",
    description: "List available themes",
    group: "general",
  },
  {
    name: "no-mouse",
    type: "boolean",
    description: "Disable mouse input (TUI only)",
    group: "general",
  },
  {
    name: "no-mermaid",
    type: "boolean",
    description: "Disable mermaid diagram rendering",
    group: "general",
  },
  {
    name: "watch",
    short: "w",
    type: "boolean",
    description: "Live reload on file changes",
    group: "general",
  },
  {
    name: "exclude",
    short: "e",
    type: "string",
    multiple: true,
    valueDesc: "<dir>",
    description: "Exclude directory from scan (repeatable)",
    group: "general",
  },
  { name: "debug", type: "boolean", description: "Enable debug logging", group: "general" },
  { name: "version", short: "v", type: "boolean", description: "Show version", group: "general" },
  { name: "help", short: "h", type: "boolean", description: "Show this help", group: "general" },

  // stdout
  {
    name: "html",
    type: "boolean",
    description: "Write a standalone HTML document to stdout",
    group: "stdout",
  },
  {
    name: "stdout",
    type: "boolean",
    description: "Render once to stdout instead of opening the TUI",
    group: "stdout",
  },
  {
    name: "width",
    type: "string",
    valueDesc: "<columns>",
    description: "Output width (default: terminal columns, or 80 when redirected)",
    group: "stdout",
  },
  {
    name: "color",
    type: "string",
    valueDesc: "<mode>",
    description: "Colors: auto, always, never (default: auto)",
    group: "stdout",
  },

  // serve
  {
    name: "serve",
    type: "boolean",
    description: "Serve over HTTP instead of TUI (or use the `serve` subcommand)",
    group: "serve",
  },
  {
    name: "port",
    short: "p",
    type: "string",
    default: String(DEFAULT_PORT),
    valueDesc: "<port>",
    description: "Port to bind",
    group: "serve",
  },
  {
    name: "host",
    type: "string",
    default: DEFAULT_HOST,
    valueDesc: "<host>",
    description: "Host to bind",
    group: "serve",
  },
  {
    name: "open",
    short: "o",
    type: "boolean",
    description: "Open the URL in the default browser",
    group: "serve",
  },
  {
    name: "print",
    type: "boolean",
    description: "Open a paper-like web reading and print view",
    group: "serve",
  },
  {
    name: "paper",
    type: "string",
    default: "a4",
    valueDesc: "<size>",
    description: "Paper size: a3, a4, a5, letter, legal, tabloid (default: a4)",
    group: "serve",
  },
  {
    name: "contained-tables",
    type: "boolean",
    description: "Keep web tables within the centered text column",
    group: "serve",
  },
  {
    name: "quiet",
    short: "q",
    type: "boolean",
    description: "Suppress banner and access log",
    group: "serve",
  },
] as const;

const GROUP_TITLES: Record<HelpGroup, string> = {
  general: "Options",
  stdout: "Stdout options",
  serve: "Serve options",
};

// =============================================================================
// Public types
// =============================================================================

export interface CliArgs {
  dialect: Dialect;
  theme: string;
  filePath: string | null;
  showHelp: boolean;
  showVersion: boolean;
  listThemes: boolean;
  debug: boolean;
  noMouse: boolean;
  watch: boolean;
  exclude: string[];
  noMermaid: boolean;
  stdout: boolean;
  html: boolean;
  width: number | null;
  color: "auto" | "always" | "never";
  serve: boolean;
  port: number;
  host: string;
  open: boolean;
  print: boolean;
  paper: string;
  containedTables: boolean;
  quiet: boolean;
}

// =============================================================================
// Parsing
// =============================================================================

function buildParseArgsOptions(): NonNullable<ParseArgsConfig["options"]> {
  const out: NonNullable<ParseArgsConfig["options"]> = {};
  for (const o of OPTIONS) {
    out[o.name] = {
      type: o.type,
      ...(o.short ? { short: o.short } : {}),
      ...(o.multiple ? { multiple: o.multiple } : {}),
      ...(o.default !== undefined ? { default: o.default } : {}),
    };
  }
  return out;
}

const PARSE_OPTIONS = buildParseArgsOptions();

/**
 * Parse CLI arguments.
 *
 * Supports both `mdv serve <path>` (subcommand) and `mdv --serve <path>` (flag).
 * The subcommand form is preferred in user-facing docs.
 */
export function parseCliArgs(argv: string[]): CliArgs {
  const { values, positionals, tokens } = parseArgs({
    args: argv.slice(2),
    options: PARSE_OPTIONS,
    allowPositionals: true,
    tokens: true,
  });

  const isServeSubcommand = positionals[0] === "serve";
  const print = (values.print as boolean | undefined) ?? false;
  const serve = isServeSubcommand || (values.serve as boolean | undefined) === true || print;
  const filePath = (isServeSubcommand ? positionals[1] : positionals[0]) ?? null;

  const portValue = values.port as string;
  const portNum = Number(portValue);
  if (!/^\d+$/.test(portValue) || portNum > 65535) {
    throw new Error("--port must be an integer from 0 to 65535");
  }
  const stdout = values.stdout === true;
  const html = values.html === true;
  if (stdout && html) throw new Error("--html cannot be combined with --stdout");
  const output = html ? "--html" : stdout ? "--stdout" : null;
  const widthArg = values.width as string | undefined;
  const width = widthArg === undefined ? null : Number(widthArg);
  const color = (values.color ?? "auto") as CliArgs["color"];
  if (
    widthArg !== undefined &&
    (!/^\d+$/.test(widthArg) || !Number.isSafeInteger(width) || width! < 1)
  ) {
    throw new Error("--width must be a positive integer");
  }
  if (!["auto", "always", "never"].includes(color)) {
    throw new Error("--color must be auto, always, or never");
  }
  if (!stdout && (widthArg !== undefined || values.color !== undefined)) {
    throw new Error("--width and --color require --stdout");
  }
  if (!output && positionals.length > (isServeSubcommand ? 2 : 1)) {
    throw new Error("expected one file, directory or '-' for stdin");
  }
  if (output) {
    if (serve) throw new Error(`${output} cannot be combined with serve, --serve, or --print`);
    if (values.watch) throw new Error(`${output} cannot be combined with --watch`);
    if (positionals.length > 1) throw new Error(`${output} accepts one file or '-' for stdin`);
    const serverOnly = new Set(["open", "quiet", "contained-tables", "port", "host", "paper"]);
    if (tokens.some((token) => token.kind === "option" && serverOnly.has(token.name))) {
      throw new Error(`${output} cannot be combined with browser/server options`);
    }
  }

  return {
    dialect: parseDialect(values.dialect as string),
    theme: values.theme as string,
    filePath,
    showHelp: (values.help as boolean | undefined) ?? false,
    showVersion: (values.version as boolean | undefined) ?? false,
    listThemes: (values["list-themes"] as boolean | undefined) ?? false,
    debug: (values.debug as boolean | undefined) ?? false,
    noMouse: (values["no-mouse"] as boolean | undefined) ?? false,
    watch: (values.watch as boolean | undefined) ?? false,
    exclude: (values.exclude as string[] | undefined) ?? [],
    noMermaid: (values["no-mermaid"] as boolean | undefined) ?? false,
    stdout,
    html,
    width,
    color,
    serve,
    port: portNum,
    host: values.host as string,
    // Print view is browser-first, so it implies both serve mode and --open.
    open: ((values.open as boolean | undefined) ?? false) || print,
    print,
    paper: values.paper as string,
    containedTables: (values["contained-tables"] as boolean | undefined) ?? false,
    quiet: (values.quiet as boolean | undefined) ?? false,
  };
}

// =============================================================================
// Help formatting
// =============================================================================

const USAGE = [
  "Usage: mdv [options] <file|directory|->",
  "       mdv serve [options] <file|directory|->",
  "       mdv --print [options] <file|directory|->",
  "       mdv --html [options] <file|-> > document.html",
  "       cat file.md | mdv [options]",
  "       mdv --stdout [--width <columns>] [--color <mode>] <file|->",
  "With no input path, all views read redirected stdin. An explicit path takes priority.",
];

/**
 * Keybindings shown at the bottom of `--help`. Like OPTIONS, this is a
 * table — column width is computed at render time so the description column
 * stays aligned regardless of which keys we add or rename.
 */
const TUI_KEYS: ReadonlyArray<readonly [string, string]> = [
  ["Tab, Ctrl-h, Ctrl-l", "Switch panes"],
  ["\\", "Toggle sidebar"],
  ["Enter", "Open selected file in sidebar"],
  ["↑/↓", "Scroll one screen row"],
  ["Space/f, b", "Page forward/back (also PgDn/PgUp, Ctrl-f/b)"],
  ["d/u, Ctrl-d/u", "Half page down/up"],
  ["Home/End, gg/G", "Jump to top/bottom"],
  ["j/k", "Reveal cursor, then move by source line"],
  ["V, y, yy", "Select lines, copy selection, copy whole document"],
  ["Esc", "Dismiss cursor, selection or search"],
  ["=", "Show file and position"],
  ["q", "Quit"],
  ["/, n, N", "Search and cycle matches"],
];

const TAIL_INTRO = [
  "Terminal controls (pane shortcuts apply to directories):",
  "  Pass a directory to browse all markdown files with a sidebar.",
  "  Auto-excludes: node_modules, .git, vendor, dist, build, ...",
];

/** Render a single option row. Public for testing. */
export function renderOptionRow(opt: OptionDef, leftWidth: number): string {
  const flag = formatFlag(opt);
  return `  ${flag.padEnd(leftWidth)}  ${opt.description}`;
}

function formatFlag(opt: OptionDef): string {
  const value = opt.valueDesc ? ` ${opt.valueDesc}` : "";
  return opt.short ? `-${opt.short}, --${opt.name}${value}` : `    --${opt.name}${value}`;
}

/** Build the full help text. Public for testing. */
export function buildHelp(): string {
  const groups: HelpGroup[] = ["general", "stdout", "serve"];
  const sections: string[][] = [];

  // One column width across all option groups AND the keybind table so every
  // description column lines up vertically in the rendered help.
  const allFlags = OPTIONS.map(formatFlag);
  const allKeys = TUI_KEYS.map(([k]) => k);
  const leftWidth = Math.max(...allFlags.map((f) => f.length), ...allKeys.map((k) => k.length));

  for (const group of groups) {
    const opts = OPTIONS.filter((o) => o.group === group);
    if (opts.length === 0) continue;
    const lines = [`${GROUP_TITLES[group]}:`];
    for (const o of opts) lines.push(renderOptionRow(o, leftWidth));
    sections.push(lines);
  }

  const tail = [
    ...TAIL_INTRO,
    "",
    ...TUI_KEYS.map(([k, desc]) => `  ${k.padEnd(leftWidth)}  ${desc}`),
  ];

  return [
    USAGE.join("\n"),
    "",
    sections.map((s) => s.join("\n")).join("\n\n"),
    "",
    tail.join("\n"),
  ].join("\n");
}

export function showHelp(): void {
  console.log(buildHelp());
}

// =============================================================================
// Misc helpers used by the entry dispatcher and TUI/server modules
// =============================================================================

export async function listThemes(): Promise<void> {
  const { bundledThemes } = await import("shiki");
  console.log("Available themes:");
  console.log("  auto (follows system light/dark; override via MDV_APPEARANCE)");
  Object.keys(bundledThemes)
    .sort()
    .forEach((t) => console.log(`  ${t}`));
}
