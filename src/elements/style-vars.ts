import { noChange, type ElementPart } from "lit";
import { Directive, directive, type PartInfo } from "lit/directive.js";

type Vars = Record<string, string>;

/**
 * Like Lit's `styleMap`, but sets each property on its own from the start. `styleMap` writes one
 * string at first, and then a single odd theme value hides every value that comes after it.
 */
class StyleVars extends Directive {
  private last: Vars = {};

  constructor(info: PartInfo) {
    super(info);
  }

  render(_vars: Vars): unknown {
    return noChange;
  }

  update(part: unknown, [vars]: [Vars]): unknown {
    const { style } = (part as ElementPart).element as HTMLElement;
    for (const k of Object.keys(this.last)) if (!(k in vars)) style.removeProperty(k);
    for (const [k, v] of Object.entries(vars)) if (this.last[k] !== v) style.setProperty(k, v);
    this.last = vars;
    return noChange;
  }
}

export const styleVars = directive(StyleVars);
