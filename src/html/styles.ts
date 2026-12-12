import { printCssPath, readerCssPath } from "./assets/paths.js";

/** The same document goes to the browser or a file. Print preview applies
 * the paper rules on screen too; the server only adds the preview frame.
 */
export async function documentStyles(preview = false): Promise<string> {
  const [reader, paper] = await Promise.all([
    Bun.file(readerCssPath).text(),
    Bun.file(printCssPath).text(),
  ]);
  return reader + (preview ? paper : `@media print {\n${paper}}\n`);
}
