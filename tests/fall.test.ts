import { describe, expect, it } from "vitest";
import { Fall, type Falling } from "../src/house/fall";

const PER = 8;
const make = (kind: Falling = "rain", most = 200) => new Fall({ kind, most, spread: 40, top: 14 });
const run = (f: Fall, seconds: number, goal: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) f.step(1 / 60, goal);
};
const places = (f: Fall) =>
  Array.from({ length: f.o.most }, (_, i) => `${f.drops[i * PER]} ${f.drops[i * PER + 2]}`);

describe("rain and snow", () => {
  it("lands every drop somewhere new", () => {
    const f = make();
    f.fill(200);
    const seen = new Set<string>();
    const before = Array.from({ length: 200 }, () => 99);
    let starts = 0;
    for (let n = 0; n < 600; n++) {
      f.step(1 / 60, 200);
      for (let i = 0; i < 200; i++) {
        const y = f.drops[i * PER + 1];
        if (y > before[i]) {
          starts++;
          seen.add(places(f)[i]);
        }
        before[i] = y;
      }
    }
    expect(starts).toBeGreaterThan(1000);
    expect(seen.size).toBe(starts);
  });

  it("gives each drop its own speed and length", () => {
    const f = make();
    f.fill(200);
    for (const k of [4, 6])
      expect(new Set(Array.from({ length: 200 }, (_, i) => f.drops[i * PER + k])).size).toBe(200);
  });

  it("starts and ends softly", () => {
    const f = make();
    f.fill(0);
    f.step(0.1, 200);
    expect(f.flying).toBeLessThan(80);
    run(f, 6, 200);
    expect(f.flying).toBeGreaterThan(190);
    f.step(0.1, 0);
    expect(f.flying).toBeGreaterThan(100);
    run(f, 4, 0);
    expect(f.flying).toBe(0);
  });

  it("splashes where rain lands, but not snow", () => {
    const wet = make();
    wet.fill(200);
    run(wet, 3, 200);
    expect(wet.rings.some((v, i) => i % 4 === 3 && v > 0)).toBe(true);
    const snow = make("snow");
    snow.fill(200);
    run(snow, 30, 200);
    expect(snow.rings.some(Boolean)).toBe(false);
    expect(snow.drops.every(Number.isFinite)).toBe(true);
  });
});
