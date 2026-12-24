import { toNumber } from "./format";
import type { HassEntity } from "./ha";
import type { Point } from "./series";

const TIME = ["period_start", "start", "datetime", "time", "from", "startsAt"];
const VALUE = ["pv_estimate", "value", "price", "price_per_kwh", "power", "total"];

/** A list of times with values, in any of the shapes that sensors use for forecasts and prices. */
export function pairs(raw: unknown): Point[] {
  if (raw && typeof raw === "object" && !Array.isArray(raw))
    // { "2026-01-01T10:00:00Z": 1.2, … }
    return pairs(Object.entries(raw));
  if (!Array.isArray(raw)) return [];
  const out: Point[] = [];
  for (const one of raw) {
    let t: unknown;
    let v: unknown;
    if (Array.isArray(one)) [t, v] = one;
    else if (one && typeof one === "object") {
      const o = one as Record<string, unknown>;
      t = o[TIME.find((k) => k in o) ?? ""];
      v = o[VALUE.find((k) => k in o) ?? ""];
    }
    const at = typeof t === "number" ? (t < 1e11 ? t * 1000 : t) : Date.parse(String(t));
    const n = toNumber(v);
    if (Number.isFinite(at) && n !== undefined) out.push([at, n]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** The list in the attribute that was named, or else in the first ones that hold such a list. */
export function pairsOf(e: HassEntity | undefined, attribute?: string): Point[] {
  if (!e) return [];
  if (attribute) return pairs(e.attributes[attribute]);
  const seen = new Map<number, number>();
  for (const v of Object.values(e.attributes)) {
    if (!v || typeof v !== "object") continue;
    // Prices often come as one list for today and one for tomorrow.
    for (const [t, n] of pairs(v)) if (!seen.has(t)) seen.set(t, n);
  }
  return [...seen].sort((a, b) => a[0] - b[0]);
}
