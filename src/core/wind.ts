import type { Point } from "./series";

/** One moment of wind: where it came from, how fast, and its strongest gust. */
export interface Sample {
  deg: number;
  speed?: number;
  gust?: number;
}

export interface Sector {
  name: string;
  /** Middle of the direction, in degrees from the north. */
  deg: number;
  /** Part of the time, 0 to 1. Calm moments count in the whole, but in no direction. */
  share: number;
  /** The same share, split by strength. */
  levels: number[];
  mean?: number;
  gust?: number;
}

export interface Rose {
  sectors: Sector[];
  calm: number;
  /** The direction it came from most, if any. */
  main?: number;
  /** How much it keeps to one direction, 0 to 1. */
  steady: number;
  gust?: number;
  count: number;
}

const NAMES = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
const RAD = Math.PI / 180;

export const turn = (deg: number): number => ((deg % 360) + 360) % 360;

export const sectorOf = (deg: number, n: number): number => Math.round(turn(deg) / (360 / n)) % n;

export const nameOfDirection = (deg: number, n = 16): string =>
  NAMES[(sectorOf(deg, n) * 16) / n] ?? "";

/** The angle nearest to `from` that points the same way as `to`, so an arrow takes the short way. */
export const nearest = (from: number, to: number): number =>
  from + ((((to - from) % 360) + 540) % 360) - 180;

/** Limits between the four strengths, and what counts as calm, in the unit of the sensor. */
export function limitsFor(unit: string): { limits: number[]; calm: number } {
  const u = unit.toLowerCase();
  if (u === "m/s") return { limits: [1.5, 4, 7], calm: 0.3 };
  if (u === "mph") return { limits: [3, 10, 15], calm: 0.6 };
  if (u === "kn") return { limits: [3, 8, 14], calm: 0.5 };
  if (u === "ft/s") return { limits: [5, 14, 23], calm: 1 };
  if (u === "beaufort") return { limits: [2, 3, 4], calm: 0.5 };
  return { limits: [5, 15, 25], calm: 1 };
}

/** The average of directions: 350° and 10° make 0°, not 180°. */
export function meanDirection(degs: readonly number[]): { deg: number; steady: number } {
  let x = 0;
  let y = 0;
  for (const d of degs) {
    x += Math.cos(d * RAD);
    y += Math.sin(d * RAD);
  }
  return {
    deg: turn(Math.atan2(y, x) / RAD),
    steady: degs.length ? Math.hypot(x, y) / degs.length : 0,
  };
}

type How = "mean" | "max" | "direction";

/**
 * One value for each step of time. Recorded states hold until the next one, so a step without
 * a new state keeps the last; statistics (`hold` false) leave a gap where nothing was measured.
 */
export function steps(
  points: readonly Point[],
  start: number,
  end: number,
  size: number,
  how: How,
  hold: boolean,
): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  let i = 0;
  let last: number | undefined;
  for (let t = start; t < end; t += size) {
    const here: number[] = [];
    for (; i < points.length && points[i][0] < t + size; i++) {
      if (points[i][0] >= t) here.push(points[i][1]);
      last = points[i][1];
    }
    if (!here.length) out.push(hold ? last : undefined);
    else if (how === "max") out.push(Math.max(...here));
    else if (how === "direction") out.push(meanDirection(here).deg);
    else out.push(here.reduce((a, b) => a + b, 0) / here.length);
  }
  return out;
}

export function roseOf(
  samples: readonly Sample[],
  n: number,
  limits: readonly number[],
  calm: number,
): Rose {
  const all = Array.from({ length: n }, () => ({
    levels: Array.from({ length: limits.length + 1 }, () => 0),
    sum: 0,
    count: 0,
    gust: undefined as number | undefined,
  }));
  let still = 0;
  let gust: number | undefined;
  const blowing: number[] = [];
  for (const s of samples) {
    const top = s.gust ?? s.speed;
    if (top !== undefined) gust = Math.max(gust ?? 0, top);
    if (s.speed !== undefined && s.speed < calm) {
      still++;
      continue;
    }
    const a = all[sectorOf(s.deg, n)];
    blowing.push(s.deg);
    a.count++;
    a.levels[s.speed === undefined ? 0 : limits.filter((l) => s.speed! >= l).length]++;
    a.sum += s.speed ?? 0;
    if (top !== undefined) a.gust = Math.max(a.gust ?? 0, top);
  }
  const count = samples.length;
  const measured = samples.some((s) => s.speed !== undefined);
  const best = Math.max(...all.map((a) => a.count));
  return {
    sectors: all.map((a, i) => ({
      name: NAMES[(i * 16) / n],
      deg: (i * 360) / n,
      share: count ? a.count / count : 0,
      levels: a.levels.map((l) => (count ? l / count : 0)),
      mean: a.count && measured ? a.sum / a.count : undefined,
      gust: a.gust,
    })),
    calm: count ? still / count : 0,
    main: best ? all.findIndex((a) => a.count === best) : undefined,
    steady: meanDirection(blowing).steady,
    gust,
    count,
  };
}

const at = (r: number, deg: number): string =>
  `${(r * Math.sin(deg * RAD)).toFixed(2)} ${(-r * Math.cos(deg * RAD)).toFixed(2)}`;

/** A petal around 0,0 from `r0` out to `r1`, with a rounded end. North is up. */
export function petal(r0: number, r1: number, from: number, to: number, round = 7): string {
  const half = ((to - from) / 2) * RAD;
  const c = Math.max(0, Math.min(round, (r1 - r0) / 2, r1 * half * 0.95));
  const inset = c / r1 / RAD;
  return [
    `M${at(r0, from)}`,
    `L${at(r1 - c, from)}`,
    `Q${at(r1, from)} ${at(r1, from + inset)}`,
    `A${r1} ${r1} 0 0 1 ${at(r1, to - inset)}`,
    `Q${at(r1, to)} ${at(r1 - c, to)}`,
    `L${at(r0, to)}`,
    `A${r0} ${r0} 0 0 0 ${at(r0, from)}Z`,
  ].join("");
}

/** The way the wind turned, from the oldest at `r0` to the newest at `r1`, as short pieces. */
export function trail(degs: readonly number[], r0: number, r1: number): string[] {
  if (degs.length < 3) return [];
  // A few neighbours together take the flutter out, but keep a real turn.
  const line: number[] = [];
  degs.forEach((_, i) => {
    const d = meanDirection(degs.slice(Math.max(0, i - 4), i + 5)).deg;
    line.push(i ? nearest(line[i - 1], d) : d);
  });
  const out: string[] = [];
  const last = line.length - 1;
  for (let i = 0; i < last; i++) {
    const parts = Math.max(1, Math.ceil(Math.abs(line[i + 1] - line[i]) / 6));
    const dots = Array.from({ length: parts + 1 }, (_, k) => {
      const p = (i + k / parts) / last;
      return at(r0 + (r1 - r0) * p, line[i] + ((line[i + 1] - line[i]) * k) / parts);
    });
    out.push(`M${dots.join("L")}`);
  }
  return out;
}

/** The most useful fact in a few words: what it did most. */
export function mostly(rose: Rose): string {
  if (!rose.count || rose.main === undefined) return rose.count ? "Calm" : "";
  if (rose.calm > 0.6) return "Mostly calm";
  if (rose.steady < 0.35) return "From all sides";
  const { name, share } = rose.sectors[rose.main];
  return `Mostly ${name} (${Math.round(share * 100)}%)`;
}
