import { css, type CSSResult } from "lit";
import { choice, colour, flag, number, text, type Option } from "./options";

/** Glass settings of each look: how full, how blurred, how strong the edge. */
export const LOOKS = {
  glass: { fill: 0.46, blur: 22, line: 0.2 },
  clear: { fill: 0.2, blur: 8, line: 0.32 },
  smoked: { fill: 0.72, blur: 26, line: 0.12 },
  solid: { fill: 1, blur: 0, line: 0.1 },
  outline: { fill: 0.08, blur: 0, line: 0.5 },
} as const;

export type Look = keyof typeof LOOKS | "theme" | "none";

export interface LookConfig {
  look?: Look;
  accent?: string;
  opacity?: number;
  blur?: number;
  radius?: number;
  padding?: number;
  tint?: string;
  shadow?: boolean;
}

export const lookOptions: Option[] = [
  choice(
    "look",
    "Look",
    [
      ["auto", "Automatic (glass, or what the theme sets)"],
      "glass",
      "clear",
      "smoked",
      "solid",
      "outline",
      ["theme", "Theme card background"],
      ["none", "No background"],
    ],
    "auto",
    { section: "look", help: "How the card's surface looks." },
  ),
  { ...colour("accent", "Accent colour"), section: "look", help: "Any colour name or CSS colour." },
  number("opacity", "Fill", 0, 100, {
    unit: "%",
    section: "look",
    help: "0 is clear, 100 is solid.",
  }),
  number("blur", "Blur", 0, 60, { unit: "px", section: "look" }),
  number("radius", "Corner radius", 0, 60, { unit: "px", section: "look" }),
  number("padding", "Inner space", 0, 40, { unit: "px", section: "look" }),
  text("tint", "Glass tint", { section: "look", help: "A CSS colour that tints the surface." }),
  { ...flag("shadow", "Shadow", true), section: "look" },
];

/** CSS variables for a look. A theme can set the same ones as `iridia-…` for all cards. */
export function lookVars(c: LookConfig & { look?: string }): Record<string, string> {
  const out: Record<string, string> = {};
  const look = LOOKS[c.look as keyof typeof LOOKS];
  if (look) {
    out["--ir-fill"] = String(look.fill);
    out["--ir-blur"] = `${look.blur}px`;
    out["--ir-line"] = String(look.line);
  }
  if (c.opacity !== undefined) out["--ir-fill"] = String(c.opacity / 100);
  if (c.blur !== undefined) out["--ir-blur"] = `${c.blur}px`;
  if (c.radius !== undefined) out["--ir-radius"] = `${c.radius}px`;
  if (c.padding !== undefined) out["--ir-pad"] = `${c.padding}px`;
  return out;
}

/** At most `n` columns, and fewer where they would get narrower than `min` pixels. */
export const atMost = (n: number | undefined, min: number, gap = 10): string =>
  n
    ? `grid-template-columns:repeat(auto-fill,minmax(min(100%,max(${min}px,(100% - ${(n - 1) * gap}px)/${n} - 0.1px)),1fr))`
    : "";

/**
 * A darker step of the same hue, so light text stays readable on a filled bar.
 * Yellow turns towards gold, because dark yellow looks olive.
 */
export const dim = (c: string): string =>
  `oklch(from ${c} calc(l * 0.76) calc(c * 0.95) calc(h - 26 * max(0, 1 - max(h - 102, 102 - h) / 18)) / 0.92)`;

/** The surface and the small parts that every card shares. */
export const shell: CSSResult = css`
  :host {
    display: block;
    height: 100%;
    color: var(--primary-text-color, #f4f8f8);
    --ir-ink: var(--primary-text-color, #f4f8f8);
    --ir-soft: color-mix(in srgb, var(--ir-ink) 80%, transparent);
    --ir-tint: var(--iridia-tint, #0c1e28);
    --ir-edge: var(--iridia-edge, #fff);
    --ir-fill: var(--iridia-fill, 0.46);
    --ir-blur: var(--iridia-blur, 22px);
    --ir-line: var(--iridia-line, 0.2);
    --ir-radius: var(--iridia-radius, var(--ha-card-border-radius, 24px));
    --ir-pad: var(--iridia-pad, 18px);
    --ir-track: color-mix(in srgb, var(--ir-ink) 14%, transparent);
    --ir-accent: var(--iridia-accent, #ffb454);
    --ir-accent-text: var(--ir-accent);
    --ir-lights: var(--iridia-lights, var(--ir-accent));
    --ir-on-accent: #1d1408;
    --ir-inner: min(18px, var(--ir-radius));
    --ir-ok: #5ad48a;
    --ir-warn: #ffb03a;
    --ir-alert: #ff7b72;
    --ir-cool: #6cc3ff;
  }
  :host([light]) {
    --ir-tint: var(--iridia-tint, #ffffff);
    --ir-accent-text: color-mix(in srgb, var(--ir-accent) 45%, #10262e);
    --ir-track: color-mix(in srgb, var(--ir-ink) 10%, transparent);
    --ir-ok: #12834a;
    --ir-warn: #a85b00;
    --ir-alert: #c62f2f;
    --ir-cool: #0c6fb3;
  }
  :host([hidden]) {
    display: none;
  }
  * {
    box-sizing: border-box;
    min-width: 0;
  }
  ha-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    --ir-stretch: var(--iridia-stretch, 0px);
    min-height: var(--ir-stretch);
    /* Home Assistant animates every property of a card, the height included. */
    transition: none;
    padding: var(--ir-pad);
    color: var(--ir-ink);
    font-size: 15px;
    line-height: 1.4;
    border-radius: var(--ir-radius);
    border: 1px solid color-mix(in srgb, var(--ir-edge) calc(var(--ir-line) * 100%), transparent);
    background: color-mix(in srgb, var(--ir-tint) calc(var(--ir-fill) * 100%), transparent);
    -webkit-backdrop-filter: blur(var(--ir-blur)) saturate(1.5);
    backdrop-filter: blur(var(--ir-blur)) saturate(1.5);
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--ir-edge) calc(var(--ir-line) * 110%), transparent),
      0 12px 32px rgb(0 0 0 / 0.16);
    container-type: inline-size;
    overflow: visible;
  }
  :host([light]) ha-card:not(.flat, .look-theme, .look-none) {
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.6),
      0 8px 24px rgb(16 38 46 / 0.1);
  }
  :host([light]) ha-card:not(.look-theme, .look-none) {
    border-color: color-mix(
      in srgb,
      rgb(255 255 255 / calc(var(--ir-line) * 2)) 70%,
      rgb(16 38 46 / 0.2)
    );
  }
  /* Only the outer card fills the height that iridia-view gives. */
  ha-card > * {
    --iridia-stretch: 0px;
  }
  ha-card.flat {
    box-shadow: none;
  }
  ha-card.look-theme {
    background: var(--ha-card-background, var(--card-background-color, #1c1c1c));
    border: var(--ha-card-border-width, 1px) solid
      var(--ha-card-border-color, var(--divider-color, transparent));
    box-shadow: var(--ha-card-box-shadow, none);
    -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);
    backdrop-filter: var(--ha-card-backdrop-filter, none);
  }
  ha-card.look-none {
    background: none;
    border-color: transparent;
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    padding: 0;
  }
  :host([still]) * {
    transition: none !important;
    animation: none !important;
  }
  ha-icon {
    display: inline-flex;
    flex: none;
    --mdc-icon-size: 21px;
  }
  button {
    font: inherit;
    color: inherit;
    text-align: start;
    background: none;
    border: 0;
    padding: 0;
    margin: 0;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    -webkit-touch-callout: none;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
  }
  button:disabled {
    cursor: default;
  }
  :focus-visible {
    outline: 2px solid var(--ir-ink);
    outline-offset: 2px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 28px;
  }
  .head > ha-icon {
    color: var(--ir-accent-text);
  }
  .head h3 {
    flex: 1;
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    line-height: 1.3;
  }
  .go {
    --mdc-icon-size: 20px;
    vertical-align: -4px;
    margin-inline-start: 2px;
    color: var(--ir-soft);
  }
  .head .icon {
    width: 40px;
    height: 40px;
    margin: -6px -8px -6px 0;
  }
  .icon {
    display: grid;
    place-items: center;
    border-radius: 12px;
    color: var(--ir-soft);
  }
  .icon ha-icon {
    --mdc-icon-size: 20px;
  }
  @media (hover: hover) {
    .icon:hover {
      background: var(--ir-track);
      color: var(--ir-ink);
    }
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: safe center;
    gap: 12px;
  }
  .one {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .soft {
    color: var(--ir-soft);
    font-size: 14px;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  .big {
    font-size: 28px;
    font-weight: 600;
    line-height: 1.12;
    font-variant-numeric: tabular-nums;
  }
  .big small {
    font-size: 0.56em;
    font-weight: 500;
    color: var(--ir-soft);
    margin-inline-start: 3px;
  }
  .tile {
    background: var(--ir-track);
    border: 1px solid color-mix(in srgb, var(--ir-edge) 8%, transparent);
    border-radius: var(--ir-inner);
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
    align-self: start;
    background: var(--ir-track);
    border-radius: 13px;
    padding: 3px;
  }
  .seg button {
    min-height: 36px;
    padding: 0 13px;
    border-radius: 10px;
    font-size: 14px;
  }
  .seg [aria-pressed="true"],
  .seg [aria-selected="true"] {
    background: var(--ir-ink);
    color: var(--ir-tint);
    font-weight: 600;
  }
  .note {
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--ir-track);
    font-size: 14px;
  }
  .out {
    align-items: center;
    justify-content: center;
    text-align: center;
    min-height: 130px;
  }
  .pill {
    min-height: 44px;
    padding: 0 18px;
    border-radius: 22px;
    background: var(--ir-ink);
    color: var(--ir-tint);
    font-weight: 600;
  }
`;
