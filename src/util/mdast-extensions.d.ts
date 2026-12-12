// These remark plugins emit custom nodes but don't augment mdast themselves.
import type { Literal, Parent, PhrasingContent } from "mdast";

interface DescriptionList extends Parent {
  type: "descriptionlist";
  children: { type: "descriptionterm" | "descriptiondetails"; children?: PhrasingContent[] }[];
}

interface ScriptNode<T extends "subscript" | "superscript"> extends Parent {
  type: T;
  children: PhrasingContent[];
}

interface WikiLink extends Literal {
  type: "wikiLink";
  data?: Literal["data"] & { alias?: string; permalink?: string };
}

declare module "mdast" {
  interface BlockContentMap {
    descriptionlist: DescriptionList;
  }
  interface PhrasingContentMap {
    subscript: ScriptNode<"subscript">;
    superscript: ScriptNode<"superscript">;
    wikiLink: WikiLink;
  }
  interface RootContentMap {
    descriptionlist: DescriptionList;
    subscript: ScriptNode<"subscript">;
    superscript: ScriptNode<"superscript">;
    wikiLink: WikiLink;
  }
}
