#!/usr/bin/env bun
/** Lazy entry dispatcher: help, text and HTML output, TUI, and HTTP server. */
import { parseCliArgs, showHelp, listThemes } from "./cli.js";

async function main(): Promise<void> {
  const args = parseCliArgs(Bun.argv);

  if (args.showHelp) {
    showHelp();
    return;
  }
  if (args.showVersion) {
    const pkg = await import("../package.json");
    console.log(`mdv ${pkg.version}`);
    return;
  }
  if (args.listThemes) {
    await listThemes();
    return;
  }

  const { resolveInput } = await import("./source.js");
  const source = await resolveInput(args);
  if (args.stdout) {
    const { startStdout } = await import("./stdout.js");
    await startStdout(args, source);
  } else if (args.html) {
    const { startHtml } = await import("./html/export.js");
    await startHtml(args, source);
  } else if (args.serve) {
    const { startServer } = await import("./server/index.js");
    await startServer(args, source);
  } else {
    const { startTui } = await import("./tui.js");
    await startTui(args, source);
  }
}

try {
  await main();
} catch (error) {
  // A consumer such as `head` closing a pipe early is normal shell behavior.
  if ((error as NodeJS.ErrnoException)?.code === "EPIPE") process.exit(0);
  console.error(`mdv: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
