/** Serve KaTeX's original directory layout so relative font URLs work.
 * build:binary embeds both assets at the executable root with --asset.
 * Never use require.resolve there: it can point at the build machine.
 */

import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";

const KATEX_PUBLIC_BASE = "/_static/vendor/katex";

export function collectKatexStaticAssets(): Record<string, string> {
  const dist = Bun.isStandaloneExecutable
    ? import.meta.dir
    : dirname(require.resolve("katex/dist/katex.min.css"));
  const assets: Record<string, string> = {};
  assets[`${KATEX_PUBLIC_BASE}/katex.min.css`] = join(dist, "katex.min.css");

  const fontsDir = join(dist, "fonts");
  for (const name of readdirSync(fontsDir)) {
    assets[`${KATEX_PUBLIC_BASE}/fonts/${name}`] = join(fontsDir, name);
  }
  return assets;
}

/**
 * `<link>` snippet for `{{headAssets}}`. Idempotent — safe to include even
 * on pages that don't reference math; the cost is one extra stylesheet
 * request that browsers cache.
 */
export function katexHeadAssets(): string {
  return `<link rel="stylesheet" href="${KATEX_PUBLIC_BASE}/katex.min.css">`;
}
