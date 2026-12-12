/** Inspect the actual mdast nodes in each fixture: bun test/inspect-tokens.ts */
import { Glob } from "bun";
import type { RootContent } from "mdast";
import { parseDocument } from "../src/markdown.js";

const fixturesDir = `${import.meta.dir}/fixtures`;
const fixtures = Array.from(new Glob("**/*.md").scanSync(fixturesDir)).sort();
for (const fixture of fixtures) {
  const source = await Bun.file(`${fixturesDir}/${fixture}`).text();
  console.log("\nFIXTURE: " + fixture);
  for (const node of parseDocument(source).tree.children) printNode(node, 0);
}

function printNode(node: RootContent, depth: number) {
  const details = [];
  if ("depth" in node) details.push("depth=" + node.depth);
  if ("url" in node) details.push("url=" + node.url);
  if ("identifier" in node) details.push("id=" + node.identifier);
  if (node.type === "list") details.push(node.ordered ? "ordered" : "unordered");
  if (node.type === "code" && node.lang) details.push("lang=" + node.lang);
  if ("value" in node) details.push(JSON.stringify(node.value.slice(0, 60)));
  console.log("  ".repeat(depth) + `[${node.type}]`, ...details);
  if ("children" in node) {
    for (const child of node.children) printNode(child, depth + 1);
  }
}
