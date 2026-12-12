/** Verify the release artifact serves the stylesheet and every font it references.
 * Test the binary, not startServer in the source checkout. */
import { resolve } from "node:path";
import { strict as assert } from "node:assert";

const binary = process.argv[2];
if (!binary) throw new Error("Usage: bun scripts/check-assets.ts <executable>");
const server = Bun.spawn([resolve(binary), "serve", "--host", "127.0.0.1", "--port", "0", "-"], {
  stdin: new Blob(["$x^2$\n"]),
  stderr: "pipe",
});
const timeout = setTimeout(() => server.kill(), 15000);
try {
  let banner = "";
  for await (const chunk of server.stderr) {
    banner += new TextDecoder().decode(chunk);
    const origin = banner.match(/http:\/\/127\.0\.0\.1:\d+(?=\D)/)?.[0];
    if (!origin) continue;
    const page = await (await fetch(origin)).text();
    assert.match(page, /class="katex"/);
    const base = origin + "/_static/vendor/katex/";
    const css = await (await fetch(base + "katex.min.css")).text();
    const fonts = new Set(
      Array.from(css.matchAll(/url\(["']?(fonts\/[\w.-]+)/g), (match) => match[1]),
    );
    assert(fonts.size > 0, "missing KaTeX stylesheet or fonts");
    for (const font of fonts) {
      const response = await fetch(base + font);
      assert(response.ok && (await response.bytes()).length > 0, "missing " + font);
    }
    console.log("Verified KaTeX stylesheet and", fonts.size, "fonts");
    break;
  }
  assert.match(banner, /http:\/\/127\.0\.0\.1:\d+\D/);
} finally {
  clearTimeout(timeout);
  server.kill();
  await server.exited;
}
