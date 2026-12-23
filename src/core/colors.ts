/**
 * Colours by name. The names are the ones Home Assistant's own colour picker
 * uses; each has a step for dark and one for light surfaces.
 */
const NAMED: Record<string, [dark: string, light: string]> = {
  red: ["#f2716b", "#d23b3b"],
  pink: ["#f285b0", "#cf3f7c"],
  purple: ["#c58af0", "#9a3fc9"],
  "deep-purple": ["#a78bfa", "#6d45d9"],
  indigo: ["#8a96fb", "#4a55d1"],
  blue: ["#5aa2f7", "#1f6fd1"],
  "light-blue": ["#6cc3ff", "#0c7bbd"],
  cyan: ["#4fd0e3", "#07829a"],
  teal: ["#35c9b0", "#0c8573"],
  green: ["#5ad48a", "#12834a"],
  "light-green": ["#9bd55f", "#548a14"],
  lime: ["#d6e36a", "#748000"],
  yellow: ["#ffd65c", "#a67700"],
  amber: ["#ffb454", "#b86e00"],
  orange: ["#ff9a4d", "#c55a0b"],
  "deep-orange": ["#ff8064", "#c9421f"],
  brown: ["#c39a83", "#7c5340"],
  "light-grey": ["#d3dade", "#7d878c"],
  grey: ["#aab4ba", "#667177"],
  "dark-grey": ["#8a959b", "#4b555a"],
  "blue-grey": ["#9fb3c0", "#4d6573"],
  black: ["#000000", "#000000"],
  white: ["#ffffff", "#ffffff"],
  // By meaning, so one kind of thing has one colour everywhere.
  solar: ["#f5b82e", "#a06a00"],
  battery: ["#35c9b8", "#0c8577"],
  home: ["#a77bff", "#6d45d9"],
  import: ["#7b86f5", "#4a55d1"],
  export: ["#4fb3ff", "#0c7bbd"],
  car: ["#f48fb1", "#cf3f7c"],
  heat: ["#ff8a5c", "#c5490f"],
  water: ["#4dd0e1", "#07829a"],
  light: ["#ffc94d", "#a06a00"],
};

/** Order of the colours given to things without one of their own. */
export const SERIES = ["amber", "blue", "teal", "pink", "deep-purple", "lime", "red", "cyan"];

/** One colour per kind of energy. */
export const ENERGY = {
  solar: "amber",
  battery: "teal",
  home: "deep-purple",
  grid: "light-blue",
  car: "pink",
} as const;

export const colorNames = Object.keys(NAMED);

/** A named colour, any CSS colour, or the fallback. "primary"/"accent" follow the theme. */
export function color(value: unknown, dark: boolean, fallback = "var(--ir-accent)"): string {
  if (Array.isArray(value) && value.length === 3) return `rgb(${value.join(" ")})`;
  if (typeof value !== "string" || !value || value === "none" || value === "state") return fallback;
  if (value === "primary") return "var(--primary-color)";
  if (value === "accent") return "var(--accent-color)";
  const named = NAMED[value];
  // A theme or the palette of a view can give the names other values.
  if (named) return `var(--iridia-color-${value}, ${named[dark ? 0 : 1]})`;
  return cssSafe(value) ?? fallback;
}

/** Text that is safe inside one CSS declaration. */
export function cssSafe(value: unknown): string | undefined {
  const v = String(value ?? "").trim();
  return v && !/[;{}<>]|url\(|\/\*/i.test(v) ? v : undefined;
}

/** The computed form (rgb) of a colour, for a canvas, which cannot read variables. */
export function computed(el: HTMLElement, value: string): string {
  if (!value.includes("var(") && !value.includes("color-mix")) return value;
  const probe = document.createElement("i");
  probe.style.color = value;
  probe.style.display = "none";
  (el.shadowRoot ?? el).append(probe);
  const out = getComputedStyle(probe).color;
  probe.remove();
  // A mixed colour comes back as color(srgb …), which the chart library does not know.
  const m = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/.exec(out);
  if (m) {
    const [r, g, b] = m.slice(1, 4).map((n) => Math.round(Number(n) * 255));
    return `rgba(${r},${g},${b},${m[4] ?? 1})`;
  }
  return out || "#888";
}

/** Replaces the CSS variables in the colours of a chart option by what they stand for. */
export function computeColors(el: HTMLElement, value: unknown): unknown {
  if (typeof value === "string")
    return /^(var|color-mix)\(/.test(value) ? computed(el, value) : value;
  if (Array.isArray(value)) {
    // Rows of numbers hold no colours.
    const first: unknown = value[0];
    if (typeof first === "number" || (Array.isArray(first) && typeof first[1] === "number"))
      return value;
    return value.map((v) => computeColors(el, v));
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, computeColors(el, v)]));
  return value;
}

/** Relative brightness 0..1 of an rgb() colour. */
export function brightness(rgb: string): number {
  const m = rgb.match(/[\d.]+/g);
  if (!m || m.length < 3) return 1;
  const k = rgb.startsWith("color(") ? 1 : 255;
  const [r, g, b] = m.map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / k;
}

export function withAlpha(value: string, alpha: number): string {
  const hex = /^#([\da-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(value);
  if (m) {
    const [r, g, b] = m[1].split(/[\s,/]+/);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return value;
}
