/** Input selection is independent of the output projection. */
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { CliArgs } from "./cli.js";

export type DocumentSource =
  | { kind: "stdin"; content: string }
  | { kind: "file"; path: string }
  | { kind: "directory"; path: string };

export async function resolveInput(
  args: Pick<CliArgs, "filePath" | "watch" | "startFile">,
  stdin = { isTTY: Boolean(process.stdin.isTTY), read: () => Bun.stdin.text() },
): Promise<DocumentSource> {
  const { filePath, watch } = args;
  if (filePath === "-" || (filePath === null && !stdin.isTTY)) {
    if (watch) throw new Error("--watch requires a file or directory, not stdin");
    return { kind: "stdin", content: await stdin.read() };
  }
  if (!filePath) throw new Error("expected a file, directory or '-' for stdin; see mdv --help");
  const path = resolve(filePath);
  const info = await stat(path);
  if (info.isDirectory()) return { kind: "directory", path };
  if (args.startFile) throw new Error("--start-file requires a directory, not a file");
  if (!info.isFile()) throw new Error(`expected a regular file or directory: ${filePath}`);
  return { kind: "file", path };
}

/** One-shot outputs consume exactly one document and never walk a directory. */
export async function readSingleDocument(source: DocumentSource, mode: "--html" | "--stdout") {
  if (source.kind === "directory") throw new Error(`${mode} requires a regular file or stdin`);
  return source.kind === "stdin" ? source.content : readContent(source.path);
}

export async function readContent(path: string): Promise<string> {
  return Bun.file(path).text();
}
