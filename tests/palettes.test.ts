import { describe, expect, it } from "vitest";
import { cssSafe } from "../src/core/colors";
import { PALETTES, paletteVars, type Palette } from "../src/core/palettes";

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("palettes", () => {
  it.each(Object.entries(PALETTES as Record<string, Palette>))("%s is readable", (_n, p) => {
    expect(cssSafe(p.scene)).toBeDefined();
    expect(contrast(p.text!, p.tint!)).toBeGreaterThan(7);
    // Dark text on buttons in the accent colour.
    expect(contrast(p.accent!, "#1d1408")).toBeGreaterThan(4.5);
    if (p.lights) expect(contrast(p.lights, "#1d1408")).toBeGreaterThan(4.5);
    for (const c of Object.values(p.colors ?? {})) expect(contrast(c, p.tint!)).toBeGreaterThan(3);
  });
  it("gives the colour names their values", () => {
    const v = paletteVars({ colors: { solar: "#abcdef", "x;y": "red", red: "a;b" } });
    expect(v).toEqual({ "--iridia-color-amber": "#abcdef", "--iridia-color-solar": "#abcdef" });
  });
  it("ignores names it does not know", () => {
    expect(paletteVars("nope")).toEqual({});
    expect(paletteVars(undefined)).toEqual({});
  });
});
