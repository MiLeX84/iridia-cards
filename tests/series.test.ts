import { describe, expect, it } from "vitest";
import {
  decodeStates,
  increases,
  loadStates,
  loadStatistics,
  numeric,
  periodOf,
  spanOf,
  thin,
  type Point,
} from "../src/core/series";
import { fakeHass } from "./hass";

describe("time shown", () => {
  const now = new Date(2026, 5, 15, 14, 30).getTime();
  it("goes from midnight to midnight for today", () => {
    const s = spanOf("today", now);
    expect(new Date(s.start).getHours()).toBe(0);
    expect(s.end).toBe(now);
    expect(new Date(s.until).getDate()).toBe(16);
  });
  it("starts long ranges at the start of a day", () => {
    const s = spanOf("7d", now);
    expect(new Date(s.start).getHours()).toBe(0);
    expect(new Date(s.start).getDate()).toBe(9);
  });
  it("chooses a period that gives a readable number of points", () => {
    expect(periodOf("24h", false)).toBeUndefined();
    expect(periodOf("7d", false)).toBe("hour");
    expect(periodOf("24h", true)).toBe("hour");
    expect(periodOf("30d", true)).toBe("day");
    expect(periodOf("1y", true)).toBe("month");
  });
});

describe("points", () => {
  it("reads numbers and on/off, and skips the rest", () => {
    expect(numeric("4.2")).toBe(4.2);
    expect(numeric("on")).toBe(1);
    expect(numeric("off")).toBe(0);
    expect(numeric("unavailable")).toBeUndefined();
    expect(
      decodeStates([
        { s: "1", lu: 10 },
        { s: "unknown", lu: 11 },
        { s: "2", lc: 12, lu: 13 },
      ]),
    ).toEqual([
      [10000, 1],
      [12000, 2],
    ]);
    expect(decodeStates([{ a: { t: 5 }, lu: 10 }], "t")).toEqual([[10000, 5]]);
  });
  it("adds up a meter and survives a reset", () => {
    const pts: Point[] = [
      [0, 10],
      [10, 12],
      [110, 15],
      [120, 1],
    ];
    expect(increases(pts, 100, 0)).toEqual([
      [0, 2],
      [100, 4],
    ]);
  });
  it("thins out a long list and keeps its average and its end", () => {
    const pts = Array.from({ length: 5000 }, (_, i): Point => [i, i % 2]);
    const out = thin(pts, 500);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out[out.length - 1][0]).toBe(4999);
    expect(out[10][1]).toBeCloseTo(0.5);
    expect(thin(pts.slice(0, 3), 500)).toHaveLength(3);
  });
});

describe("loading", () => {
  const span = { start: 0, end: 1000, until: 1000 };
  it("keeps the order and gives an empty list for what has no history", async () => {
    const h = fakeHass(
      {},
      {
        callWS: <T>() => Promise.resolve({ "sensor.b": [{ s: "3", lu: 1 }] } as T),
      },
    );
    expect(await loadStates(h, [{ entity: "sensor.a" }, { entity: "sensor.b" }], span)).toEqual([
      [],
      [[1000, 3]],
    ]);
  });
  it("uses the change for meters and the mean for the rest", async () => {
    const h = fakeHass(
      {},
      {
        callWS: <T>() =>
          Promise.resolve({
            a: [{ start: 5, mean: null, change: 2 }],
            b: [
              { start: 5, mean: 7, change: null },
              { start: 6, mean: null },
            ],
          } as T),
      },
    );
    const got = await loadStatistics(
      h,
      [
        { entity: "a", meter: true },
        { entity: "b", meter: false },
      ],
      span,
      "hour",
    );
    expect(got).toEqual([[[5, 2]], [[5, 7]]]);
  });
});
