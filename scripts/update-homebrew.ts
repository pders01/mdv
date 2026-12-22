/** Update only the version and archive hashes in pders01/homebrew-md. */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

const platforms = [
  ["macos", "arm", "mdv-darwin-arm64.tar.gz"],
  ["macos", "intel", "mdv-darwin-x64.tar.gz"],
  ["linux", "intel", "mdv-linux-x64.tar.gz"],
] as const;
const releaseUrl = "https://github.com/pders01/mdv/releases/download/v#{version}/";
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

async function sha256(path: string) {
  const file = await stat(path);
  if (!file.isFile() || !file.size) throw Error(`Missing or empty archive: ${path}`);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export async function updateHomebrew(tag: string, archiveDir: string, formulaPath: string) {
  const version = tag.slice(1);
  if (!tag.startsWith("v") || !stable.test(version)) throw Error("Expected a stable vX.Y.Z tag");
  const original = await readFile(formulaPath, "utf8");
  const lines = original.split("\n");
  const versionLine = lines.findIndex((line) => /^\s*version\b/.test(line));
  const current = /^  version "([^"]+)"$/.exec(lines[versionLine] ?? "")?.[1];
  if (
    lines[0] !== "class Mdv < Formula" ||
    !current ||
    !stable.test(current) ||
    lines.some((line, i) => i !== versionLine && /^\s*version\b/.test(line))
  ) {
    throw Error("Expected exactly one stable formula version");
  }
  if (Bun.semver.order(version, current) < 0) {
    throw Error(`Refusing to downgrade the formula from ${current} to ${version}`);
  }

  // Fail closed on layout changes. Bind each checksum to its OS, architecture
  // and exact URL, never to its position in a list of downloaded files.
  lines[versionLine] = `  version "${version}"`;
  if (
    lines.filter((line) => /^\s*sha256\b/.test(line)).length !== platforms.length ||
    lines.filter((line) => /^\s*url\b/.test(line)).length !== platforms.length
  ) {
    throw Error("Expected exactly three archive URLs and checksums");
  }
  for (const [os, arch, archive] of platforms) {
    const url = `      url "${releaseUrl}${archive}"`;
    const index = lines.indexOf(url);
    const section = lines.lastIndexOf(`  on_${os} do`, index);
    const checksum = lines[index + 1];
    if (
      index < 0 ||
      section < 0 ||
      section < lines.lastIndexOf("  end", index) ||
      lines[index - 1] !== `    on_${arch} do` ||
      lines[index + 2] !== "    end" ||
      !checksum ||
      !/^      sha256 "[a-f0-9]{64}"$/.test(checksum)
    ) {
      throw Error(`Unexpected formula block for ${archive}`);
    }
    lines[index + 1] = `      sha256 "${await sha256(join(archiveDir, archive))}"`;
  }
  const updated = lines.join("\n");
  if (updated === original) return false;
  await writeFile(formulaPath, updated);
  return true;
}

if (import.meta.main) {
  const [tag, archiveDir, formulaPath] = Bun.argv.slice(2);
  if (!tag || !archiveDir || !formulaPath || Bun.argv.length !== 5) {
    throw Error("Usage: bun scripts/update-homebrew.ts vX.Y.Z ARCHIVE_DIR FORMULA_PATH");
  }
  await updateHomebrew(tag, archiveDir, formulaPath);
}
