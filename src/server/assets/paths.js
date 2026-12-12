// Bun's file loader returns a path in development and embeds the file in
// compiled binaries. Plain JS/HTML imports would execute or bundle these.
import templatePath from "./template.html" with { type: "file" };
import appCssPath from "./app.css" with { type: "file" };
import clientJsPath from "./client.js" with { type: "file" };
import faviconPath from "./favicon.svg" with { type: "file" };
import bundlePath from "./vendor/mermaid.bundle.mjs" with { type: "file" };

export { templatePath, appCssPath, clientJsPath, faviconPath, bundlePath };
