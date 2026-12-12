// Paths in development, embedded assets in Bun's compiled executable.
import bundlePath from "./vendor/mermaid.bundle.mjs" with { type: "file" };
import readerCssPath from "./reader.css" with { type: "file" };
import printCssPath from "./print.css" with { type: "file" };

export { bundlePath, readerCssPath, printCssPath };
