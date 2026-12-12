import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("stdout, standalone HTML and HTTP modules do not import OpenTUI or the legacy lexer", async () => {
  // Follow local modules, including re-exports. Type-only imports disappear
  // before resolution, and other tests' module caches cannot mask a dependency.
  const imports = new Set<string>();
  const build = await Bun.build({
    entrypoints: ["stdout.ts", "html/export.ts", "server/index.ts"].map((file) =>
      resolve(import.meta.dir, "../..", file),
    ),
    target: "bun",
    packages: "external",
    plugins: [
      {
        name: "check-render-boundary",
        setup(builder) {
          builder.onResolve({ filter: /server\// }, ({ path, importer }) => {
            if (importer.includes("/src/html/")) imports.add(`${importer} imports ${path}`);
          });
          builder.onResolve({ filter: /^(?:@opentui\/|marked(?:\/|$))/ }, ({ path, importer }) => {
            imports.add(`${importer} imports ${path}`);
          });
        },
      },
    ],
  });
  expect(build.success).toBe(true);
  expect([...imports]).toEqual([]);
});
