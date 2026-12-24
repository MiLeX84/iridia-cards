import type { Hass } from "./ha";
import { toNumber } from "./format";

export type Point = [time: number, value: number];
export type Period = "5minute" | "hour" | "day" | "week" | "month";

const H = 3600_000;
const D = 24 * H;

export const RANGES = {
  today: { label: "Today", ms: D },
  "1h": { label: "1 hour", ms: H },
  "6h": { label: "6 hours", ms: 6 * H },
  "24h": { label: "24 hours", ms: D },
  "3d": { label: "3 days", ms: 3 * D },
  "7d": { label: "7 days", ms: 7 * D },
  "30d": { label: "30 days", ms: 30 * D },
  "90d": { label: "90 days", ms: 90 * D },
  "1y": { label: "1 year", ms: 365 * D },
} as const;
export type Range = keyof typeof RANGES;

export interface Span {
  start: number;
  end: number;
  /** End of the axis; later than `end` for today. */
  until: number;
}

export function spanOf(range: Range, now = Date.now()): Span {
  if (range === "today") {
    const start = new Date(now).setHours(0, 0, 0, 0);
    const until = new Date(start).setDate(new Date(start).getDate() + 1);
    return { start, end: now, until };
  }
  let start = now - RANGES[range].ms;
  // Whole days read better than a first day that is cut in half.
  if (RANGES[range].ms >= 7 * D) start = new Date(start + D).setHours(0, 0, 0, 0);
  return { start, end: now, until: now };
}

/** Meters count up; their graph shows how much was added per hour, day or month. */
export const isMeter = (hass: Hass | undefined, id: string): boolean =>
  ["total", "total_increasing"].includes(String(hass?.states[id]?.attributes.state_class ?? ""));

export const hasStatistics = (hass: Hass | undefined, id: string): boolean =>
  !!hass?.states[id]?.attributes.state_class;

/** How to load a graph: `undefined` means the recorded states themselves. */
export function periodOf(range: Range, bars: boolean): Period | undefined {
  const ms = RANGES[range].ms;
  if (bars) return ms <= 6 * H ? "5minute" : ms <= 3 * D ? "hour" : ms <= 90 * D ? "day" : "month";
  return ms <= 3 * D ? undefined : ms <= 30 * D ? "hour" : "day";
}

const ON = new Set(["on", "open", "home", "playing", "heat", "cool", "unlocked", "detected"]);
const OFF = new Set(["off", "closed", "not_home", "idle", "paused", "locked", "clear"]);

/** A state as a number; on and off become 1 and 0. */
export function numeric(state: unknown): number | undefined {
  const n = toNumber(state);
  if (n !== undefined) return n;
  return ON.has(String(state)) ? 1 : OFF.has(String(state)) ? 0 : undefined;
}

interface RawState {
  s?: string;
  a?: Record<string, unknown>;
  lu?: number;
  lc?: number;
}

export function decodeStates(raw: RawState[], attribute?: string): Point[] {
  const out: Point[] = [];
  for (const r of raw) {
    const t = attribute ? r.lu : (r.lc ?? r.lu);
    const v = numeric(attribute ? r.a?.[attribute] : r.s);
    if (t !== undefined && v !== undefined) out.push([Math.round(t * 1000), v]);
  }
  return out;
}

export async function loadStates(
  hass: Hass,
  ids: { entity: string; attribute?: string }[],
  { start, end }: Span,
): Promise<Point[][]> {
  if (!hass.callWS || !ids.length) return ids.map(() => []);
  const attributes = ids.some((i) => i.attribute);
  const res = await hass.callWS<Record<string, RawState[]>>({
    type: "history/history_during_period",
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
    entity_ids: [...new Set(ids.map((i) => i.entity))],
    minimal_response: !attributes,
    no_attributes: !attributes,
    significant_changes_only: false,
  });
  return ids.map((i) => decodeStates(res[i.entity] ?? [], i.attribute));
}

interface Stat {
  start: number;
  mean?: number | null;
  min?: number | null;
  max?: number | null;
  change?: number | null;
  state?: number | null;
}

export async function loadStatistics(
  hass: Hass,
  ids: { entity: string; meter: boolean }[],
  { start, end }: Span,
  period: Period,
  /** The highest value of each period instead of the average. */
  how: "mean" | "max" | "direction" = "mean",
): Promise<Point[][]> {
  if (!hass.callWS || !ids.length) return ids.map(() => []);
  const res = await hass.callWS<Record<string, Stat[]>>({
    type: "recorder/statistics_during_period",
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
    statistic_ids: [...new Set(ids.map((i) => i.entity))],
    period,
    types: ["mean", "change", "state", ...(how === "max" ? ["max"] : [])],
  });
  return ids.map((i) =>
    (res[i.entity] ?? []).flatMap((s): Point[] => {
      const v = i.meter ? s.change : ((how === "max" ? s.max : s.mean) ?? s.state);
      return v === null || v === undefined ? [] : [[s.start, v]];
    }),
  );
}

/** Sums the increases of a meter from its raw states, for meters without statistics. */
export function increases(points: Point[], bucket: number, start: number): Point[] {
  const sums = new Map<number, number>();
  for (let i = 1; i < points.length; i++) {
    const by = points[i][1] - points[i - 1][1];
    const t = start + Math.floor((points[i][0] - start) / bucket) * bucket;
    // A drop is a reset: the meter started again from zero.
    sums.set(t, (sums.get(t) ?? 0) + (by >= 0 ? by : points[i][1]));
  }
  return [...sums].sort((a, b) => a[0] - b[0]);
}

export const PERIOD_MS: Record<Period, number> = {
  "5minute": 5 * 60_000,
  hour: H,
  day: D,
  week: 7 * D,
  month: 30 * D,
};

/** Averages points into at most `n` buckets, so a busy sensor stays quick to draw. */
/** SVG path of a small line without axes, in a box of `w` by `h`. */
export function sparkline(points: Point[], w: number, h: number): string {
  if (points.length < 2) return "";
  const values = points.map((p) => p[1]);
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const [first] = points[0];
  const time = points[points.length - 1][0] - first || 1;
  return points
    .map(([t, v], i) => {
      const x = ((t - first) / time) * w;
      const y = h - 2 - ((v - low) / range) * (h - 4);
      return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("");
}

export function thin(points: Point[], n: number): Point[] {
  if (points.length <= n) return points;
  const t0 = points[0][0];
  const size = (points[points.length - 1][0] - t0) / n || 1;
  const out: Point[] = [];
  let at = -1;
  let sum = 0;
  let count = 0;
  let last = 0;
  for (const [t, v] of points) {
    const b = Math.min(n - 1, Math.floor((t - t0) / size));
    if (b !== at && count) {
      out.push([last, sum / count]);
      sum = count = 0;
    }
    at = b;
    sum += v;
    count++;
    last = t;
  }
  out.push([last, sum / count]);
  return out;
}
