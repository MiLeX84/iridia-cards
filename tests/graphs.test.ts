import { describe, expect, it } from "vitest";
import { ranked } from "../src/cards/compare";
import { bandsOf, dailyBands, daySpan, energyOf } from "../src/cards/day";
import { solarShare, slotTimes, sumOf, trimmed, type Slot } from "../src/cards/history";
import { pairs, pairsOf } from "../src/core/pairs";
import { extent, line, ticks, timeTicks, under, valueAt } from "../src/core/plot";
import { fakeHass } from "./hass";

const HOUR = 3600_000;
const same = (n: number) => n;

describe("drawing helpers", () => {
  it("find the lowest and highest, with room and never flat", () => {
    expect(extent([[1, undefined], [3]], 0)).toEqual({ low: 1, high: 3 });
    expect(extent([[5]], 0)).toEqual({ low: 4.5, high: 5.5 });
    expect(extent([[undefined]])).toBeUndefined();
  });
  it("leave a gap where values are missing", () => {
    expect(line([1, 2, undefined, 4], same, same)).toBe("M0.0 1.0L1.0 2.0M3.0 4.0h1");
    expect(under([1, 2, undefined, 4], same, same, 9)).toBe(
      "M0.0 9.0L0.0 1.0L1.0 2.0L1.0 9.0ZM3.0 9.0L3.0 4.0L3.0 9.0Z",
    );
  });
  it("choose round numbers for an axis", () => {
    expect(ticks(-2100, 4300, 4)).toEqual([-2000, 0, 2000, 4000]);
    expect(ticks(0, 0.3, 3)).toEqual([0, 0.1, 0.2, 0.3]);
    expect(ticks(-100, 8700, 4)).toEqual([0, 2500, 5000, 7500]);
    expect(ticks(5, 5, 3)).toEqual([]);
  });
  it("choose whole hours, or midnights for longer times", () => {
    const start = new Date(2026, 0, 5, 13, 20).getTime();
    const day = timeTicks(start, start + 24 * HOUR, 5).map((t) => new Date(t.t).getHours());
    expect(day).toEqual([18, 0, 6, 12]);
    const month = timeTicks(start, start + 30 * 24 * HOUR, 5);
    expect(month.every((t) => t.day && new Date(t.t).getHours() === 0)).toBe(true);
    expect(month.length).toBeLessThanOrEqual(5);
  });
  it("read the value at a place, or the last one just before", () => {
    expect(valueAt([1, 2, undefined], 2)).toBe(2);
    expect(valueAt([1, undefined, undefined, undefined, undefined], 4)).toBeUndefined();
    expect(valueAt([1, 2], 9)).toBe(2);
    expect(valueAt([], 0)).toBeUndefined();
  });
});

describe("rows to compare", () => {
  it("can be sorted, and those without a value go last", () => {
    const now = [21, undefined, 23, 19];
    expect(ranked(now, "list")).toEqual([0, 1, 2, 3]);
    expect(ranked(now, "high")).toEqual([2, 0, 3, 1]);
    expect(ranked(now, "low")).toEqual([3, 0, 2, 1]);
  });
});

describe("lists of times and values", () => {
  const t = Date.parse("2026-01-01T10:00:00Z");
  it("are read in every common shape", () => {
    const iso = "2026-01-01T10:00:00Z";
    for (const raw of [
      [[iso, 2]],
      [[t, "2"]],
      [{ period_start: iso, pv_estimate: 2 }],
      [{ start: iso, end: iso, value: 2 }],
      { [iso]: 2 },
    ])
      expect(pairs(raw)).toEqual([[t, 2]]);
    expect(pairs(["a", 3, null, { x: 1 }])).toEqual([]);
  });
  it("are found without naming the attribute, today and tomorrow together", () => {
    const h = fakeHass({
      "sensor.p": [
        "1",
        {
          options: ["a", "b"],
          tomorrow: [[t + HOUR, 3]],
          today: [[t, 2]],
        },
      ],
    });
    expect(pairsOf(h.states["sensor.p"])).toEqual([
      [t, 2],
      [t + HOUR, 3],
    ]);
    expect(pairsOf(h.states["sensor.p"], "today")).toEqual([[t, 2]]);
    expect(pairsOf(undefined)).toEqual([]);
  });
});

describe("prices over the day", () => {
  const start = new Date(2026, 0, 5).getTime();
  const at = (h: number) => new Date(2026, 0, 5, h).getTime();
  const prices = [
    { from: "08:00", price: 31 },
    { from: "17:00", price: 33 },
    { from: "19:00", price: 31 },
    { from: "23:00", price: 16 },
  ];
  it("go on after midnight with the last price of the day before", () => {
    const bands = dailyBands(prices, start, at(24));
    expect(bands.map((b) => b.price)).toEqual([16, 31, 33, 31, 16]);
    expect(bands[0]).toMatchObject({ start, end: at(8) });
    expect(bands[4].end).toBe(at(24));
  });
  it("cover any other time as well", () => {
    const bands = dailyBands(prices, at(20), at(32));
    expect(bands.map((b) => b.price)).toEqual([31, 16]);
    expect(dailyBands([{ from: "soon", price: 3 }], start, at(24))).toEqual([]);
  });
  it("join equal neighbours and end with the last hour", () => {
    const list = [5, 5, 7].map((price, i) => ({ t: at(i), price }));
    expect(bandsOf(list, start, at(24))).toEqual([
      { start, end: at(2), price: 5, color: undefined },
      { start: at(2), end: at(3), price: 7, color: undefined },
    ]);
  });
});

describe("a day of power", () => {
  it("runs from midnight to midnight, or the last 24 hours", () => {
    const now = new Date(2026, 0, 5, 16, 2).getTime();
    const today = daySpan("today", now);
    expect(new Date(today.start).getHours()).toBe(0);
    expect(today.end).toBe(now);
    const before = daySpan("yesterday", now);
    expect(before.until).toBe(today.start);
    expect(before.end).toBe(before.until);
    const last = daySpan("24h", now);
    expect(last.until - last.start).toBe(24 * HOUR);
  });
  it("adds up to energy, in and out apart", () => {
    const rows = [...Array<number>(12).fill(2000), ...Array<number>(12).fill(-1000), undefined];
    expect(energyOf(rows)).toBeCloseTo(2);
    expect(energyOf(rows, -1)).toBeCloseTo(1);
  });
});

describe("energy per day and month", () => {
  const slot = (t: number, solar?: number): Slot => ({ t, solar, more: [solar] });
  it("counts back whole days and months, also from the 31st", () => {
    const now = new Date(2026, 2, 31, 15).getTime();
    const months = slotTimes("year", now).map((t) => new Date(t));
    expect(months).toHaveLength(12);
    expect(months.map((d) => d.getMonth())).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2]);
    expect(months.every((d) => d.getDate() === 1 && d.getHours() === 0)).toBe(true);
    const days = slotTimes("month", now);
    expect(days).toHaveLength(30);
    expect(new Date(days[29]).getDate()).toBe(31);
  });
  it("starts where the meters start, but keeps four", () => {
    const some = [0, 1, 2, 3, 4, 5].map((t) => slot(t, t < 1 ? undefined : t));
    expect(trimmed(some)).toHaveLength(5);
    expect(trimmed(some.map((s, i) => slot(i, i > 4 ? s.solar : undefined)))).toHaveLength(4);
    expect(trimmed([slot(0)])).toHaveLength(1);
  });
  it("adds up what is there", () => {
    const sum = sumOf([slot(1, 2), slot(2), slot(3, 5)]);
    expect(sum).toMatchObject({ solar: 7, home: undefined, more: [7] });
    expect(sumOf([])).toMatchObject({ solar: undefined, more: [] });
  });
  it("says how much solar covered", () => {
    const s = { t: 0, more: [] };
    expect(solarShare({ ...s, home: 10, import: 4 })).toBeCloseTo(0.6);
    expect(solarShare({ ...s, home: 10, import: 14 })).toBe(0);
    expect(solarShare({ ...s, home: 0, import: 4 })).toBeUndefined();
  });
});
