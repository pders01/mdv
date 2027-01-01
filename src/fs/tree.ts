/**
 * Recursive directory scanner for markdown files
 */

import type { Dirent } from "fs";
import { readdir } from "fs/promises";
import { resolve, join, normalize } from "path";

export interface FileEntry {
  path: string;
  relativePath: string;
  depth: number;
}

export interface FileTree {
  rootDir: string;
  entries: FileEntry[];
}

/** Only open files in the scanned list, respecting exclusions and sidebar order. */
export function initialEntry(tree: FileTree, startFile?: string): FileEntry {
  const first = tree.entries[0];
  if (!first) throw new Error(`No markdown files found in directory: ${tree.rootDir}`);
  if (!startFile) return first;

  const relativePath = normalize(startFile);
  const entry = tree.entries.find((file) => file.relativePath === relativePath);
  if (!entry) throw new Error(`--start-file is not in the directory listing: ${startFile}`);
  return entry;
}

const DEFAULT_EXCLUDES = [
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "vendor",
  "dist",
  "build",
  ".next",
  ".nuxt",
  "__pycache__",
  ".venv",
  "target",
];

export interface ScanOptions {
  exclude?: string[];
}

/**
 * Build a predicate that returns true when a relative path contains an
 * excluded directory segment. The exclude set combines DEFAULT_EXCLUDES
 * with any user-provided ones so the watcher and the scanner can share
 * a single source of truth — anything filtered out of the sidebar scan
 * is also filtered out of live-reload events.
 *
 * Splits on both separators so callers can pass paths sourced from APIs
 * that disagree with `path.sep` (e.g. fs.watch on Windows under WSL,
 * git porcelain output) without silently letting an excluded segment
 * through.
 */
export function makeExclusionFilter(userExcludes: string[] = []): (relPath: string) => boolean {
  const excludeSet = new Set([...DEFAULT_EXCLUDES, ...userExcludes]);
  return (relPath) => relPath.split(/[\\/]/).some((s) => excludeSet.has(s));
}

export async function scanDirectory(dirPath: string, options?: ScanOptions): Promise<FileTree> {
  const rootDir = resolve(dirPath);
  const isExcluded = makeExclusionFilter(options?.exclude);

  const entries: FileEntry[] = [];
  const { compare } = new Intl.Collator(undefined, { sensitivity: "base" });

  // Sort siblings once, not full paths at every comparison. Visiting files
  // before subdirectories gives the sidebar its display order directly.
  const read = (dir: string) => readdir(dir, { withFileTypes: true });

  async function visit(prefix: string, depth: number, children: Dirent[]) {
    const files: string[] = [];
    const folders: string[] = [];
    for (const child of children) {
      if (isExcluded(child.name)) continue;
      if (child.isDirectory()) folders.push(child.name);
      else if (child.isFile() && child.name.endsWith(".md")) files.push(child.name);
    }
    for (const name of files.sort(compare)) {
      const relativePath = join(prefix, name);
      entries.push({ path: join(rootDir, relativePath), relativePath, depth });
    }
    // Overlap sibling reads in wide trees, but never schedule the whole
    // tree at once. Descend in sorted order regardless of completion order.
    folders.sort(compare);
    const batchSize = 16;
    for (let i = 0; i < folders.length; i += batchSize) {
      const paths = folders.slice(i, i + batchSize).map((name) => join(prefix, name));
      const batch = await Promise.all(paths.map((path) => read(join(rootDir, path))));
      for (const [j, path] of paths.entries()) await visit(path, depth + 1, batch[j]!);
    }
  }

  await visit("", 0, await read(rootDir));
  return { rootDir, entries };
}

// =============================================================================
// Tree shape (sidebar rendering)
// =============================================================================

export interface TreeDir {
  type: "dir";
  /** Last path segment of this directory (e.g. "opentui.com"). */
  name: string;
  children: TreeNode[];
}

export interface TreeFile {
  type: "file";
  /** Last path segment of the file (e.g. "README.md"). */
  name: string;
  entry: FileEntry;
}

export type TreeNode = TreeDir | TreeFile;

/**
 * Reshape a flat list of FileEntry into a nested tree of directories and
 * files. scanDirectory returns each directory's descendants consecutively,
 * files first. The only possible existing parent is the last sibling.
 *
 * Used by both the web sidebar and the TUI sidebar, so that the tree
 * structure of the file listing is identical across modes.
 */
export function buildFileTree(entries: FileEntry[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const entry of entries) {
    const parts = entry.relativePath.split(/[\\/]/);
    let level = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i]!;
      let dir = level.at(-1);
      if (dir?.type !== "dir" || dir.name !== segment) {
        dir = { type: "dir", name: segment, children: [] };
        level.push(dir);
      }
      level = dir.children;
    }
    level.push({ type: "file", name: parts[parts.length - 1]!, entry });
  }
  return root;
}
