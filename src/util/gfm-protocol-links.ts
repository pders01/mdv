import type { Parent, Root } from "mdast";
import type { VFile } from "vfile";

/** GFM §6.9. remark-gfm recognizes the address, but leaves the protocol
 * outside the link and uses mailto: even for XMPP. Extend only literal
 * addresses; never rewrite explicit links, escapes, or code. */
export function gfmProtocolLinks() {
  return (tree: Root, file: VFile) => {
    const source = String(file.value);
    if (!/(?:mailto|xmpp):/i.test(source)) return;

    function visit(parent: Parent) {
      let trimmed = false;
      const children = parent.children;
      for (const [i, link] of children.entries()) {
        if (link.type !== "link") {
          if ("children" in link) visit(link);
          continue;
        }
        const before = children[i - 1];
        const after = children[i + 1];
        const label = link.children[0];
        if (before?.type !== "text" || !before.position || label?.type !== "text" || !link.position)
          continue;
        const { start, end } = link.position;
        const scheme = before.value.match(/\b(?:mailto|xmpp):$/i)?.[0];
        if (
          !scheme ||
          start.offset === undefined ||
          end.offset === undefined ||
          link.url !== "mailto:" + label.value ||
          source.slice(start.offset - scheme.length, end.offset) !== scheme + label.value
        )
          continue;

        const left = {
          line: start.line,
          column: start.column - scheme.length,
          offset: start.offset - scheme.length,
        };
        before.value = before.value.slice(0, -scheme.length);
        before.position.end = left;
        link.position.start = left;
        let destination = scheme + label.value;
        if (scheme.toLowerCase() === "xmpp:" && after?.type === "text" && after.position) {
          const resource = after.value.match(/^\/[a-z0-9@.]+/i)?.[0];
          if (resource && source.startsWith(resource, end.offset)) {
            const right = {
              line: end.line,
              column: end.column + resource.length,
              offset: end.offset + resource.length,
            };
            destination += resource;
            after.value = after.value.slice(resource.length);
            after.position.start = right;
            link.position.end = right;
          }
        }
        trimmed = true;
        link.url = destination;
        label.value = destination;
        label.position = link.position;
      }
      if (trimmed)
        parent.children = children.filter((node) => node.type !== "text" || node.value !== "");
    }
    visit(tree);
  };
}
