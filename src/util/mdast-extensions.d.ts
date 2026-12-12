// These remark plugins emit custom nodes but don't augment mdast themselves.
import type { Literal, Parent, PhrasingContent } from "mdast";

interface DescriptionList extends Parent {
  type: "descriptionlist";
  children: (DescriptionItem<"descriptionterm"> | DescriptionItem<"descriptiondetails">)[];
}

interface DescriptionItem<T extends "descriptionterm" | "descriptiondetails"> extends Parent {
  type: T;
  children: PhrasingContent[];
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
    descriptionterm: DescriptionItem<"descriptionterm">;
    descriptiondetails: DescriptionItem<"descriptiondetails">;
    descriptionlist: DescriptionList;
    subscript: ScriptNode<"subscript">;
    superscript: ScriptNode<"superscript">;
    wikiLink: WikiLink;
  }
}
