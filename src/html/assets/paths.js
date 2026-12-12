// Paths in development, embedded assets in Bun's compiled executable.
import bundlePath from "./vendor/mermaid.bundle.mjs" with { type: "file" };

export { bundlePath };
