import { cssSafe } from "./colors";

/** The colours of a whole page. `iridia-view` sets them for everything on it. */
export interface Palette {
  /** CSS background of the page. */
  scene?: string;
  /** Surface of the cards. */
  tint?: string;
  /** How solid the cards are, 0 to 1. */
  fill?: number;
  /** How strong the edges of the cards are, 0 to 1. */
  line?: number;
  accent?: string;
  /** Buttons and sliders of lights that are on. Without it they take the accent. */
  lights?: string;
  /** Text. A dark text colour switches the cards to their light mode. */
  text?: string;
  /** Edges of the cards. */
  edge?: string;
  /** Other values for the colour names, such as `solar` or `red`. */
  colors?: Record<string, string>;
}

const glow = (at: string, c: string, size = "60% 55%") =>
  `radial-gradient(${size} at ${at}, ${c}, transparent 72%)`;

export const PALETTES = {
  hearth: {
    scene: [
      glow("8% 0%", "rgba(232,140,66,.40)"),
      glow("100% 45%", "rgba(168,64,52,.34)"),
      glow("40% 110%", "rgba(206,120,58,.26)"),
      "linear-gradient(165deg, #241713 0%, #2e1c19 50%, #1a1210 100%)",
    ].join(", "),
    tint: "#38211a",
    accent: "#ffb454",
    text: "#fbf3ea",
  },
  wine: {
    scene: [
      glow("0% 0%", "rgba(190,52,84,.50)"),
      glow("100% 30%", "rgba(226,140,96,.24)"),
      glow("60% 110%", "rgba(110,30,86,.45)"),
      "linear-gradient(165deg, #150409 0%, #17060d 55%, #0b0306 100%)",
    ].join(", "),
    tint: "#3d1424",
    fill: 0.6,
    line: 0.26,
    accent: "#f4a98a",
    text: "#fcf0ec",
    colors: { solar: "#f3bd6a", battery: "#8fc7a4", home: "#e58ab4", light: "#f6c98a" },
  },
  clay: {
    scene: [
      glow("10% 0%", "rgba(255,196,140,.42)"),
      glow("100% 60%", "rgba(214,104,72,.40)"),
      "linear-gradient(165deg, #7c4a35 0%, #8d5540 45%, #623628 100%)",
    ].join(", "),
    tint: "#2c130b",
    fill: 0.66,
    line: 0.24,
    accent: "#ffcb8e",
    text: "#fff6ec",
    colors: { solar: "#ffd06b", battery: "#7fdcc0", home: "#d9b8ff", heat: "#ffa27a" },
  },
  cream: {
    scene: [
      glow("8% 0%", "rgba(255,226,178,.75)"),
      glow("100% 50%", "rgba(238,170,126,.50)"),
      "linear-gradient(165deg, #f6e2c4 0%, #eccda9 55%, #dfb38c 100%)",
    ].join(", "),
    tint: "#fffaf1",
    fill: 0.8,
    accent: "#e08a3c",
    text: "#38261a",
    colors: {
      solar: "#b06f00",
      battery: "#0c8577",
      home: "#7a4fd6",
      import: "#4a55d1",
      export: "#0c7bbd",
      car: "#c43d74",
      heat: "#c5490f",
      water: "#07829a",
      light: "#a86800",
    },
  },
  retro: {
    scene:
      "radial-gradient(circle at 100% 100%, #2a170f 0 12vmin, #7d3322 12vmin 21vmin, #8c5024 21vmin 30vmin, #8a6a2e 30vmin 39vmin, #33574f 39vmin 48vmin, transparent 48.2vmin), radial-gradient(70% 60% at 0% 0%, rgba(226,129,47,.30), transparent 72%), linear-gradient(165deg, #170c07 0%, #1b0f07 55%, #0e0704 100%)",
    tint: "#38200f",
    fill: 0.66,
    line: 0.26,
    accent: "#eab04a",
    text: "#fbeed6",
    edge: "#e9c48c",
    colors: {
      solar: "#f0b83f",
      battery: "#62b3a4",
      home: "#e8764a",
      export: "#8dbfc9",
      import: "#8dbfc9",
      car: "#e39a86",
      heat: "#e8623d",
      water: "#79b9b0",
      light: "#f0b83f",
      green: "#a3b85a",
    },
  },
  synthwave: {
    scene: [
      glow("50% 104%", "rgba(255,138,76,.62)", "70% 34%"),
      glow("50% 96%", "rgba(255,62,150,.45)", "95% 50%"),
      "linear-gradient(180deg, #080216 0%, #0f0428 45%, #2c0a44 80%, #5a1452 100%)",
    ].join(", "),
    tint: "#230d49",
    fill: 0.62,
    line: 0.26,
    accent: "#ff7ac8",
    lights: "#ffb347",
    text: "#fbeeff",
    edge: "#ff9ddb",
    colors: {
      solar: "#ffb347",
      battery: "#5ee6e0",
      home: "#b58cff",
      export: "#6cb8ff",
      import: "#8c9bff",
      car: "#ff7ac8",
      heat: "#ff7a6b",
      water: "#5ee6e0",
      light: "#ffb347",
    },
  },
  cyber: {
    scene: [
      "repeating-linear-gradient(0deg, rgba(111,235,253,.055) 0 1px, transparent 1px 44px)",
      "repeating-linear-gradient(90deg, rgba(111,235,253,.055) 0 1px, transparent 1px 44px)",
      glow("0% 0%", "rgba(111,235,253,.24)", "50% 50%"),
      glow("100% 30%", "rgba(255,0,255,.22)", "45% 55%"),
      glow("45% 108%", "rgba(250,238,69,.14)", "50% 35%"),
      "linear-gradient(165deg, #04070c 0%, #080b14 55%, #030408 100%)",
    ].join(", "),
    tint: "#08131c",
    accent: "#6febfd",
    text: "#eefcff",
    edge: "#6febfd",
    colors: {
      solar: "#faee45",
      battery: "#6febfd",
      home: "#ff4dff",
      export: "#4d9dff",
      import: "#4d9dff",
      car: "#ff4dff",
      heat: "#ff5c8a",
      water: "#6febfd",
      light: "#faee45",
      green: "#54f5a5",
      red: "#ff4d6d",
      orange: "#ffb02e",
    },
  },
  neon: {
    scene: [
      glow("0% 10%", "rgba(255,45,140,.38)", "50% 55%"),
      glow("100% 0%", "rgba(48,96,255,.36)", "50% 55%"),
      glow("60% 110%", "rgba(140,50,255,.42)", "65% 50%"),
      "linear-gradient(165deg, #07030e 0%, #0b0518 55%, #040208 100%)",
    ].join(", "),
    tint: "#140a28",
    accent: "#ff5fb0",
    lights: "#ffe645",
    text: "#f8f0ff",
    edge: "#c9a4ff",
    colors: {
      solar: "#ffe645",
      battery: "#57d9ff",
      home: "#b07cff",
      export: "#5b8cff",
      import: "#5b8cff",
      car: "#ff5fb0",
      heat: "#ff6f91",
      water: "#57d9ff",
      light: "#ffe645",
    },
  },
  arctic: {
    scene: [
      glow("20% 0%", "rgba(110,214,220,.32)", "70% 45%"),
      glow("100% 20%", "rgba(96,140,240,.26)"),
      "linear-gradient(170deg, #030a14 0%, #051120 55%, #02070e 100%)",
    ].join(", "),
    tint: "#112e49",
    fill: 0.62,
    line: 0.26,
    accent: "#9fe0ff",
    text: "#eff8ff",
    edge: "#c4e8ff",
    colors: { solar: "#ffe08a", battery: "#6fe3d2", home: "#b3b8ff", light: "#ffe3a1" },
  },
  midnight: {
    scene: [
      glow("50% -10%", "rgba(88,116,150,.24)", "80% 45%"),
      "linear-gradient(180deg, #06080b 0%, #000000 100%)",
    ].join(", "),
    tint: "#171d25",
    fill: 0.8,
    accent: "#9dbfe6",
    text: "#f1f5f9",
    colors: { solar: "#efc868", battery: "#6cc7b5", home: "#a9a3ec", light: "#f3d489" },
  },
} satisfies Record<string, Palette>;

/** Names that mean the same thing in the cards that pick their own colours. */
const SAME: Record<string, string> = {
  amber: "solar",
  teal: "battery",
  "deep-purple": "home",
  "light-blue": "export",
  pink: "car",
  cyan: "water",
};

/** The CSS variables of a palette: its name, or an object with your own colours. */
export function paletteVars(value: unknown): Record<string, string> {
  const p: Palette | undefined =
    typeof value === "string"
      ? (PALETTES as Record<string, Palette>)[value]
      : value && typeof value === "object"
        ? (value as Palette)
        : undefined;
  const out: Record<string, string> = {};
  if (!p) return out;
  const set = (name: string, v: unknown) => {
    const css = cssSafe(v);
    if (css) out[name] = css;
  };
  set("--iridia-scene", p.scene);
  set("--iridia-tint", p.tint);
  set("--iridia-accent", p.accent);
  set("--iridia-edge", p.edge);
  set("--iridia-lights", p.lights);
  if (typeof p.fill === "number") out["--iridia-fill"] = String(p.fill);
  if (typeof p.line === "number") out["--iridia-line"] = String(p.line);
  set("--primary-text-color", p.text);
  if (p.text && out["--primary-text-color"])
    set("--secondary-text-color", `color-mix(in srgb, ${p.text} 80%, transparent)`);
  if (out["--iridia-tint"]) {
    // For cards that are not ours, and iridia-chart.
    out["--ha-card-background"] =
      `color-mix(in srgb, ${out["--iridia-tint"]} ${Math.round((p.fill ?? 0.52) * 100)}%, transparent)`;
    out["--ha-card-border-color"] =
      `color-mix(in srgb, ${out["--iridia-edge"] ?? out["--primary-text-color"] ?? "#fff"} ${Math.round((p.line ?? 0.2) * 100)}%, transparent)`;
  }
  const colors = p.colors ?? {};
  for (const [name, same] of Object.entries(SAME)) set(`--iridia-color-${name}`, colors[same]);
  for (const [name, v] of Object.entries(colors))
    if (/^[a-z-]+$/.test(name)) set(`--iridia-color-${name}`, v);
  return out;
}
