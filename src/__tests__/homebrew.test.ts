import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { updateHomebrew } from "../../scripts/update-homebrew.js";

// Keep the fixture independent of a sibling checkout. Each platform has
// different binary bytes, and creation order differs from formula order.
const assets = {
  "linux-x64": new Uint8Array([0, 255, 1]),
  "darwin-x64": new Uint8Array([0, 255, 2]),
  "darwin-arm64": new Uint8Array([0, 255, 3]),
};
const oldHash = "a".repeat(64);
function formula(version: string, released = false) {
  function block(arch: string, name: keyof typeof assets) {
    const hash = released ? Bun.SHA256.hash(assets[name], "hex") : oldHash;
    return `    on_${arch} do
      url "https://github.com/pders01/mdv/releases/download/v#{version}/mdv-${name}.tar.gz"
      sha256 "${hash}"
    end`;
  }
  return `class Mdv < Formula
  # Keep this reference to version "0.32.2" intact.
  version "${version}"
  on_macos do
${block("arm", "darwin-arm64")}
${block("intel", "darwin-x64")}
  end

  on_linux do
${block("intel", "linux-x64")}
  end

  def install
    bin.install "mdv"
  end
end
`;
}

let dir: string;
let file: string;
const original = formula("0.32.2");
const update = (tag = "v0.32.11") => updateHomebrew(tag, dir, file);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "mdv-homebrew-"));
  file = join(dir, "mdv.rb");
  await writeFile(file, original);
  for (const [platform, bytes] of Object.entries(assets)) {
    await writeFile(join(dir, `mdv-${platform}.tar.gz`), bytes);
  }
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("updates the stable version and exactly the three corresponding SHA-256 values", async () => {
  expect(await update()).toBe(true);
  expect(await readFile(file, "utf8")).toBe(formula("0.32.11", true));
  expect(await update()).toBe(false);
});

test("repairs stale checksums for an already released version", async () => {
  expect(await update("v0.32.2")).toBe(true);
  expect(await readFile(file, "utf8")).toBe(formula("0.32.2", true));
});

test("rejects malformed, prerelease and older tags before editing", async () => {
  for (const tag of ["0.32.11", "v0.32.11-rc.1", "v0.32.03", "v0.32.1", "v0.31.99"]) {
    await expect(update(tag)).rejects.toThrow();
  }
  expect(await readFile(file, "utf8")).toBe(original);
});

test("a missing or empty final archive leaves the entire formula unchanged", async () => {
  const linux = join(dir, "mdv-linux-x64.tar.gz");
  await rm(linux);
  await expect(update()).rejects.toThrow("mdv-linux-x64.tar.gz");
  await writeFile(linux, "");
  await expect(update()).rejects.toThrow("empty archive");
  expect(await readFile(file, "utf8")).toBe(original);
});

test("refuses ambiguous or mismatched formula blocks without writing", async () => {
  for (const invalid of [
    original.replace("  version", '  version "0.30.0"\n  version'),
    original.replace("on_arm do", "on_intel do"),
    original.replace("on_linux do", "on_macos do"),
    original.replace("linux-x64", "darwin-x64"),
    original.replace(oldHash, "broken"),
    original.replace("sha256", "# sha256"),
    original + `  sha256 "${oldHash}"\n`,
  ]) {
    await writeFile(file, invalid);
    await expect(update()).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe(invalid);
  }
});
