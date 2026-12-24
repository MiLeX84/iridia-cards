/** Small helpers for the graphs that the cards draw themselves. */

export type Value = number | undefined;

const f = (n: number): string => n.toFixed(1);

/** The lowest and highest of all values, with a little room, or undefined without any. */
export function extent(rows: readonly (readonly Value[])[], room = 0.06, least = 1) {
  let low = Infinity;
  let high = -Infinity;
  for (const r of rows)
    for (const v of r) {
      if (v === undefined) continue;
      if (v < low) low = v;
      if (v > high) high = v;
    }
  if (low > high) return undefined;
  const more = Math.max(0, least - (high - low)) / 2;
  low -= more;
  high += more;
  const pad = (high - low) * room;
  return { low: low - pad, high: high + pad };
}

/**
 * Lines through values that stand in equal steps. A gap in the values is a gap
 * in the line, and a value on its own becomes a short dash.
 */
export function line(
  values: readonly Value[],
  x: (i: number) => number,
  y: (v: number) => number,
): string {
  let out = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === undefined) {
      pen = false;
      return;
    }
    out += `${pen ? "L" : "M"}${f(x(i))} ${f(y(v))}`;
    if (!pen && values[i + 1] === undefined) out += `h1`;
    pen = true;
  });
  return out;
}

/** The surface between such lines and a floor. */
export function under(
  values: readonly Value[],
  x: (i: number) => number,
  y: (v: number) => number,
  floor: number,
): string {
  let out = "";
  let first: number | undefined;
  for (let i = 0; i <= values.length; i++) {
    const v = values[i];
    if (v !== undefined) {
      out += first === undefined ? `M${f(x(i))} ${f(floor)}` : "";
      first ??= i;
      out += `L${f(x(i))} ${f(y(v))}`;
    } else if (first !== undefined) {
      out += `L${f(x(i - 1))} ${f(floor)}Z`;
      first = undefined;
    }
  }
  return out;
}

/** Round numbers for an axis, `n` steps or fewer. */
export function ticks(low: number, high: number, n: number): number[] {
  const rough = (high - low) / Math.max(1, n);
  if (!(rough > 0) || !Number.isFinite(rough)) return [];
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * size).find((s) => s >= rough * 0.999)!;
  const out: number[] = [];
  for (let k = Math.ceil(low / step - 1e-9); k * step <= high + step * 1e-9; k++)
    out.push(Number((k * step).toPrecision(12)) || 0);
  return out;
}

/** The value at a place from 0 to 1, or the closest one before it. */
export function valueAt(values: readonly Value[], at: number, back = 3): Value {
  const i = Math.min(values.length - 1, Math.max(0, Math.round(at)));
  for (let k = i; k >= Math.max(0, i - back); k--) if (values[k] !== undefined) return values[k];
  return undefined;
}

const HOUR = 3600_000;

/** Times for the axis: whole hours or midnights that leave room for `n` labels. */
export function timeTicks(start: number, end: number, n: number): { t: number; day: boolean }[] {
  const hours = (end - start) / HOUR / Math.max(1, n);
  const step = [1, 2, 3, 4, 6, 12].find((h) => h >= hours);
  const out: { t: number; day: boolean }[] = [];
  const d = new Date(start);
  if (step) {
    d.setMinutes(0, 0, 0);
    d.setHours(Math.floor(d.getHours() / step) * step);
    for (; d.getTime() <= end; d.setHours(d.getHours() + step))
      if (d.getTime() >= start) out.push({ t: d.getTime(), day: false });
    return out;
  }
  const days = Math.ceil(hours / 24);
  d.setHours(0, 0, 0, 0);
  for (; d.getTime() <= end; d.setDate(d.getDate() + days))
    if (d.getTime() >= start) out.push({ t: d.getTime(), day: true });
  return out;
}
