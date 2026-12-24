import { describe, expect, it } from "vitest";
import { HOLEY, SteadyWidth, pack, type PackItem } from "../src/core/pack";

const it1 = (span: number, height: number, wide = span): PackItem => ({
  sizes: Array.from({ length: wide - span + 1 }, (_, i) => ({ span: span + i, height })),
  grow: true,
});
const page = (columns: number) =>
  pack(
    [
      it1(2, 675),
      it1(1, 298),
      it1(1, 253),
      it1(2, 309),
      it1(1, 455, 2),
      { sizes: [{ span: 1, height: 0 }], grow: false },
    ].map((i) => ({
      ...i,
      sizes: i.sizes.map((s) => ({ ...s, span: Math.min(s.span, columns) })),
    })),
    columns,
    28,
  );

/** Share of the page that no section covers, gaps not counted. */
function empty({ boxes, height }: ReturnType<typeof pack>, columns: number): number {
  let used = 0;
  for (let c = 0; c < columns; c++) {
    const here = boxes.filter((b) => b.height && c >= b.col && c < b.col + b.span);
    used += here.reduce((t, b) => t + b.fill + 28, -28);
  }
  return 1 - used / (height * columns);
}

describe("filled layout", () => {
  it.each([2, 3, 4, 5, 6])("leaves no holes with %i columns", (n) => {
    const p = page(n);
    expect(empty(p, n)).toBeLessThan(0.01);
    for (const a of p.boxes)
      for (const b of p.boxes)
        if (a !== b && a.height && b.height) {
          const apart =
            a.col + a.span <= b.col ||
            b.col + b.span <= a.col ||
            a.y + a.fill <= b.y + 0.5 ||
            b.y + b.fill <= a.y + 0.5;
          expect(apart).toBe(true);
        }
  });
  it("starts with the first section on the left", () => {
    for (const n of [3, 4, 5, 6]) expect(page(n).boxes[0].col).toBe(0);
  });
  it("lets a section get wider only where it helps", () => {
    expect(page(4).boxes[4].span).toBe(2);
    expect(page(3).boxes[4].span).toBe(1);
    expect(page(6).height).toBe(675);
  });
  it("keeps the natural height of cards that cannot grow", () => {
    const p = pack(
      [
        { ...it1(1, 100), grow: false },
        { ...it1(1, 300), grow: false },
      ],
      2,
      10,
    );
    expect(p.boxes.map((b) => b.fill)).toEqual([100, 300]);
  });
  it("lets the next section stand beside a lone narrow one", () => {
    const climate = [
      it1(2, 80),
      it1(1, 500),
      it1(2, 560),
      it1(1, 640),
      it1(1, 400),
      it1(1, 420),
      it1(1, 600),
    ];
    expect(pack(climate, 2, 28).empty).toBeGreaterThan(HOLEY);
    const p = pack(climate, 2, 28, true);
    expect(empty(p, 2)).toBeLessThan(0.01);
    expect(p.empty).toBeLessThan(HOLEY);
    expect(p.boxes[0].y).toBe(0);
    expect(p.boxes[3].y).toBe(p.boxes[1].y);
    expect(p.boxes[2].y).toBeGreaterThan(p.boxes[1].y);
  });
  it("never moves a section on one column or without need", () => {
    const list = [it1(1, 300), it1(1, 100), it1(1, 200)];
    const y = pack(list, 1, 10, true).boxes.map((b) => b.y);
    expect(y).toEqual([0, 310, 420]);
    for (const n of [2, 3, 4]) {
      const items = [it1(Math.min(2, n), 300), it1(1, 200), it1(1, 200)];
      expect(pack(items, n, 10, true).boxes).toEqual(pack(items, n, 10).boxes);
    }
  });
  it("still places very many sections", () => {
    const p = pack(
      Array.from({ length: 40 }, () => it1(1, 100)),
      4,
      10,
    );
    expect(p.height).toBe(1090);
  });
});

describe("SteadyWidth", () => {
  it("stops a scrollbar loop at the narrower width", () => {
    const s = new SteadyWidth();
    expect([1840, 1823, 1840, 1823, 1840].map((w, i) => s.next(w, i * 16))).toEqual([
      1840, 1823, 1823, 1823, 1823,
    ]);
  });
  it("accepts the same width again and again", () => {
    const s = new SteadyWidth();
    expect([1840, 1840, 1840, 1823, 1823].map((w, i) => s.next(w, i * 16))).toEqual([
      1840, 1840, 1840, 1823, 1823,
    ]);
  });
  it("lets go when the window really changes", () => {
    const s = new SteadyWidth();
    [1840, 1823, 1840].forEach((w, i) => s.next(w, i * 16));
    expect(s.next(1500, 60)).toBe(1500);
    expect(s.next(1840, 80)).toBe(1840);
  });
  it("follows slow changes and big ones", () => {
    const s = new SteadyWidth();
    expect([s.next(1840, 0), s.next(1823, 100), s.next(1840, 5000)]).toEqual([1840, 1823, 1840]);
    const t = new SteadyWidth();
    expect([t.next(1840, 0), t.next(1600, 100), t.next(1840, 200)]).toEqual([1840, 1600, 1840]);
  });
});
