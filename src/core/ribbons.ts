import type { Flows } from "../cards/flow";
import type { Point } from "./series";

/** The things on the left of the energy flow, from top to bottom. */
export type Source = "solar" | "battery" | "grid";
export type End = Source | "home";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Ribbon {
  from: End;
  to: End;
  watts: number;
  /** Thickness. */
  w: number;
  /** Middle of the ribbon at both ends. */
  y1: number;
  y2: number;
}

const LINKS: [keyof Flows, End, End][] = [
  ["solarHome", "solar", "home"],
  ["batteryHome", "battery", "home"],
  ["gridHome", "grid", "home"],
  ["solarBattery", "solar", "battery"],
  ["solarGrid", "solar", "grid"],
  ["batteryGrid", "battery", "grid"],
  ["gridBattery", "grid", "battery"],
];

/** Below this much power (in watts) in total, ribbons stay thinner than they could be. */
const FULL = 2500;

/**
 * Where each ribbon starts, ends and how thick it is. At every tile the ribbons lie next to one
 * another, in the order in which they leave, so they cross as little as possible.
 */
export function ribbons(flows: Flows, boxes: Partial<Record<End, Box>>, least: number): Ribbon[] {
  const live = LINKS.filter(([k, a, b]) => boxes[a] && boxes[b] && flows[k] >= least).map(
    ([k, from, to]): Ribbon => ({ from, to, watts: flows[k], w: 0, y1: 0, y2: 0 }),
  );
  const ends = Object.keys(boxes) as End[];
  const at = (e: End) => live.filter((r) => r.from === e || r.to === e);
  // One scale for all, so twice the power is twice as thick everywhere.
  const scale = Math.min(
    ...ends.map((e) => {
      const all = at(e).reduce((t, r) => t + r.watts, 0);
      return (boxes[e]!.h * 0.6) / Math.max(all, FULL);
    }),
  );
  for (const r of live) r.w = Math.max(3, r.watts * scale);
  const middle = (e: End) => boxes[e]!.y + boxes[e]!.h / 2;
  for (const e of ends) {
    const other = (r: Ribbon): End => (r.from === e ? r.to : r.from);
    const rank = (r: Ribbon): number => {
      const o = other(r);
      if (e === "home") return middle(o);
      if (o === "home") return 0;
      // Upwards the nearest comes first; downwards the nearest comes last.
      const d = middle(o) - middle(e);
      return d < 0 ? -1e6 - d : 1e6 - d;
    };
    const all = at(e).sort((a, b) => rank(a) - rank(b));
    const gap = 4;
    let y = middle(e) - (all.reduce((t, r) => t + r.w, 0) + gap * (all.length - 1)) / 2;
    for (const r of all) {
      if (r.from === e) r.y1 = y + r.w / 2;
      else r.y2 = y + r.w / 2;
      y += r.w + gap;
    }
  }
  return live;
}

const f = (n: number): string => n.toFixed(1);

/** The line of a ribbon, or one beside it at distance `off`. `a` and `b`: both sides of the gap. */
export function ribbonPath(r: Ribbon, a: number, b: number, off = 0): string {
  const y1 = r.y1 + off;
  if (r.to === "home") {
    const m = (a + b) / 2;
    return `M${f(a)} ${f(y1)}C${f(m)} ${f(y1)} ${f(m)} ${f(r.y2 + off)} ${f(b)} ${f(r.y2 + off)}`;
  }
  // From one tile to another on the same side: out and back again.
  const down = r.y2 > r.y1 ? 1 : -1;
  const far = Math.abs(r.y2 - r.y1);
  const out = a + Math.min((b - a) * 0.74, 26 + far * 0.55) - off * down;
  const y2 = r.y2 - off;
  return `M${f(a)} ${f(y1)}C${f(out)} ${f(y1)} ${f(out)} ${f(y2)} ${f(a)} ${f(y2)}`;
}

/** Lines of light in a ribbon: how far each lies from its middle. */
export function lanes(w: number): number[] {
  const n = Math.max(1, Math.min(5, Math.round(w / 10)));
  return Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * w * 0.86);
}

/** A small graph with its zero line in it, in a box of 100 by 100. */
export function area(points: readonly Point[], floor: number): { line: string; fill: string } {
  if (points.length < 2) return { line: "", fill: "" };
  const v = points.map((p) => p[1]);
  const high = Math.max(...v, 0);
  const low = Math.min(...v, 0);
  const range = Math.max(high - low, floor);
  const [t0] = points[0];
  const time = points[points.length - 1][0] - t0 || 1;
  const y = (n: number) => f(97 - ((n - low) / range) * 94);
  const line = points
    .map(([t, n], i) => `${i ? "L" : "M"}${f(((t - t0) / time) * 100)} ${y(n)}`)
    .join("");
  return { line, fill: `${line}L100 ${y(0)}L0 ${y(0)}Z` };
}
