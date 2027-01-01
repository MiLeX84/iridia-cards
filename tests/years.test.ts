import { describe, expect, it } from "vitest";
import { byYear, csvOf, linesOf } from "../src/cards/years";

const at = (y: number, m: number) => new Date(y, m - 1, 1).getTime();
const now = new Date(2027, 1, 10).getTime();

describe("months and years", () => {
  const kwh: [number, number][] = [
    [at(2025, 11), 10],
    [at(2026, 1), 20],
    [at(2026, 12), 30],
    [at(2027, 1), 5],
  ];
  const money: [number, number][] = [
    [at(2026, 12), 6],
    [at(2027, 1), 1.5],
  ];

  it("adds up per year, from the first month with data to this one", () => {
    const years = byYear([kwh, money], now);
    expect(years.map((y) => [y.year, y.months.length, y.total])).toEqual([
      [2025, 2, [10, undefined]],
      [2026, 12, [50, 6]],
      [2027, 2, [5, 1.5]],
    ]);
    expect(years[0].months.map((m) => m.month)).toEqual([10, 11]);
    expect(years[1].months[1].values).toEqual([undefined, undefined]);
  });

  it("keeps the month when the server is in another time zone", () => {
    const h = 3_600_000;
    for (const off of [-11 * h, 11 * h])
      expect(byYear([[[at(2026, 12) + off, 1]]], now)[0].months[0].month).toBe(11);
  });

  it("shows as many lines for every year, so that the card keeps its height", () => {
    const months = (from: [number, number][], until: Date) => {
      const all = byYear([from], until.getTime());
      return all.map((y) => linesOf(y, all).map((m) => m.month));
    };
    const first: [number, number][] = [[at(2026, 10), 1]];
    expect(months(first, new Date(2026, 11, 5))).toEqual([[9, 10, 11]]);
    expect(months(first, new Date(2027, 0, 1))).toEqual([
      [9, 10, 11],
      [0, 1, 2],
    ]);
    expect(months(first, new Date(2027, 5, 1))).toEqual([
      [6, 7, 8, 9, 10, 11],
      [0, 1, 2, 3, 4, 5],
    ]);
    const long = months(first, new Date(2028, 1, 1));
    expect(long.map((m) => m.length)).toEqual([12, 12, 12]);
    expect(long[0]).toEqual(long[1]);
  });

  it("is empty without data", () => {
    expect(byYear([[], []], now)).toEqual([]);
  });

  it("makes a table for a spreadsheet", () => {
    const lines = csvOf(byYear([kwh, money], now), ["Sold, grid (kWh)", "Earned (€)"]).split(
      "\r\n",
    );
    expect(lines[0]).toBe('Month,"Sold, grid (kWh)",Earned (€)');
    expect(lines[1]).toBe("2025-11,10.00,");
    expect(lines).toContain("2026-12,30.00,6.00");
    expect(lines).toContain("2026 total,50.00,6.00");
    expect(lines.at(-1)).toBe("2027 total,5.00,1.50");
  });
});
