import { expect, test } from "bun:test";
import { resolve } from "node:path";

// Mermaid's transitive copy of marked may be hoisted and importable.
// It belongs to the bundled diagram runtime, never the reader.
for (const entry of ["stdout.ts", "html/export.ts", "server/index.ts", "tui.ts"]) {
  test(`${entry} respects the renderer import boundaries`, async () => {
    // Follow local modules, including re-exports. Type-only imports disappear
    // before resolution, and other tests' module caches cannot mask a dependency.
    const imports = new Set<string>();
    const build = await Bun.build({
      entrypoints: [resolve(import.meta.dir, "../..", entry)],
      target: "bun",
      packages: "external",
      plugins: [
        {
          name: "check-render-boundary",
          setup(builder) {
            builder.onResolve({ filter: /server\// }, ({ path, importer }) => {
              if (importer.includes("/src/html/")) imports.add(`${importer} imports ${path}`);
            });
            builder.onResolve(
              { filter: /^(?:@opentui\/|marked(?:\/|$))/ },
              ({ path, importer }) => {
                if (entry === "tui.ts" && path.startsWith("@opentui/")) return;
                imports.add(`${importer} imports ${path}`);
              },
            );
          },
        },
      ],
    });
    expect(build.success).toBe(true);
    expect([...imports]).toEqual([]);
  });
}
