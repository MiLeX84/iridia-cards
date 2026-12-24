import { describe, expect, it } from "vitest";
import { flows } from "../src/cards/flow";
import { area, lanes, ribbonPath, ribbons, type Box } from "../src/core/ribbons";

const box = (y: number, h: number, x = 0): Box => ({ x, y, w: 100, h });
const boxes = {
  solar: box(0, 90),
  battery: box(100, 90),
  grid: box(200, 90),
  home: box(0, 290, 300),
};
const make = (solar: number, home: number, battery: number, grid: number) =>
  ribbons(flows({ solar, home, battery, grid }), boxes, 15);

describe("ribbons of the energy flow", () => {
  it("go the way the power goes", () => {
    const names = (r: ReturnType<typeof make>) => r.map((x) => `${x.from}>${x.to}`);
    expect(names(make(8000, 2000, -4000, -2000))).toEqual([
      "solar>home",
      "solar>battery",
      "solar>grid",
    ]);
    expect(names(make(0, 4000, -3000, 7000))).toEqual(["grid>home", "grid>battery"]);
    expect(names(make(0, 1000, 3000, -2000))).toEqual(["battery>home", "battery>grid"]);
    expect(make(0, 0, 0, 0)).toEqual([]);
  });
  it("are twice as thick for twice the power", () => {
    const [a, b] = make(3000, 4500, 1500, 0);
    expect(a.w / b.w).toBeCloseTo(2);
  });
  it("stay inside every tile, side by side", () => {
    for (const all of [make(8000, 2000, -4000, -2000), make(2000, 6000, 2000, 2000)])
      for (const e of ["solar", "battery", "grid", "home"] as const) {
        const spans = all
          .filter((r) => r.from === e || r.to === e)
          .map((r) => [r.from === e ? r.y1 : r.y2, r.w] as const)
          .sort((p, q) => p[0] - q[0]);
        spans.forEach(([y, w], i) => {
          expect(y - w / 2).toBeGreaterThanOrEqual(boxes[e].y);
          expect(y + w / 2).toBeLessThanOrEqual(boxes[e].y + boxes[e].h);
          if (i) expect(y - w / 2).toBeGreaterThan(spans[i - 1][0] + spans[i - 1][1] / 2);
        });
      }
  });
  it("arrive at the home in the order of the tiles", () => {
    const y = make(2000, 6000, 2000, 2000).map((r) => r.y2);
    expect([...y].sort((a, b) => a - b)).toEqual(y);
  });
  it("draw without broken numbers", () => {
    for (const r of make(8000, 2000, -4000, -2000))
      for (const off of lanes(r.w)) expect(ribbonPath(r, 100, 300, off)).not.toMatch(/NaN/);
    expect(lanes(3)).toEqual([0]);
  });
});

describe("the small graph of a tile", () => {
  it("keeps zero in sight, also below it", () => {
    expect(area([[0, 5]], 1)).toEqual({ line: "", fill: "" });
    const { line, fill } = area(
      [
        [0, -100],
        [10, 300],
      ],
      1,
    );
    expect(line).toBe("M0.0 97.0L100.0 3.0");
    expect(fill).toContain("L100 73.5L0 73.5Z");
  });
});
