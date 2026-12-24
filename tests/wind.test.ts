import { describe, expect, it } from "vitest";
import { IridiaWind } from "../src/cards/wind";
import { check } from "../src/core/options";
import {
  limitsFor,
  meanDirection,
  mostly,
  nameOfDirection,
  nearest,
  petal,
  roseOf,
  sectorOf,
  steps,
  trail,
} from "../src/core/wind";
import { fakeHass } from "./hass";

const limits = [5, 15, 25];

describe("directions", () => {
  it("have names, also around the north", () => {
    expect([0, 359, 11, 12, 225, 348].map((d) => nameOfDirection(d))).toEqual([
      "N",
      "N",
      "N",
      "NNE",
      "SW",
      "NNW",
    ]);
    expect(nameOfDirection(340, 8)).toBe("N");
    expect(sectorOf(-90, 8)).toBe(6);
  });
  it("average across the north", () => {
    const { deg, steady } = meanDirection([350, 10]);
    expect(Math.min(deg, 360 - deg)).toBeCloseTo(0);
    expect(steady).toBeGreaterThan(0.95);
    expect(meanDirection([0, 180]).steady).toBeCloseTo(0);
  });
  it("turn the short way", () => {
    expect(nearest(350, 10)).toBe(370);
    expect(nearest(370, 350)).toBe(350);
    expect(nearest(-10, 340)).toBe(-20);
  });
});

describe("values in equal steps", () => {
  it("hold a recorded state until the next one", () => {
    const p: [number, number][] = [
      [0, 350],
      [5, 10],
      [30, 90],
    ];
    const s = steps(p, 0, 40, 10, "direction", true);
    expect(Math.min(s[0]!, 360 - s[0]!)).toBeCloseTo(0);
    expect(s.slice(1)).toEqual([10, 10, expect.closeTo(90)]);
    expect(steps(p, 0, 40, 10, "max", false)).toEqual([350, undefined, undefined, 90]);
  });
});

describe("the rose", () => {
  const rose = roseOf(
    [
      { deg: 225, speed: 10, gust: 20 },
      { deg: 230, speed: 30, gust: 41 },
      { deg: 270, speed: 4, gust: 9 },
      { deg: 90, speed: 0.2, gust: 2 },
    ],
    16,
    limits,
    1,
  );
  it("counts shares, strengths and calm", () => {
    expect(rose.main).toBe(10);
    expect(rose.sectors[10]).toMatchObject({
      name: "SW",
      share: 0.5,
      levels: [0, 0.25, 0, 0.25],
      mean: 20,
      gust: 41,
    });
    expect(rose.calm).toBe(0.25);
    expect(rose.gust).toBe(41);
    const sum = rose.sectors.reduce((a, s) => a + s.share, rose.calm);
    expect(sum).toBeCloseTo(1);
  });
  it("says what matters most", () => {
    expect(mostly(rose)).toBe("Mostly SW (50%)");
    const say = (...degs: number[]) =>
      mostly(
        roseOf(
          degs.map((deg) => ({ deg, speed: 9 })),
          8,
          limits,
          1,
        ),
      );
    expect(say(0, 90, 180, 270)).toBe("From all sides");
    expect(say()).toBe("");
    expect(mostly(roseOf([{ deg: 5, speed: 0 }], 8, limits, 1))).toBe("Calm");
  });
  it("works without a speed", () => {
    const r = roseOf([{ deg: 45 }], 8, limits, 1);
    expect(r.sectors[1]).toMatchObject({ share: 1, levels: [1, 0, 0, 0], mean: undefined });
    expect(r.gust).toBeUndefined();
  });
});

describe("the drawing", () => {
  it("never holds a broken number", () => {
    for (const r1 of [60, 60.01, 63, 128])
      expect(petal(60, r1, 200, 220)).not.toMatch(/NaN|Infinity/);
    const t = trail([350, 355, 5, 10, 20, 30], 135, 141);
    expect(t.length).toBe(5);
    expect(t.join()).not.toMatch(/NaN/);
    expect(trail([1, 2], 135, 141)).toEqual([]);
  });
});

describe("the wind card", () => {
  it("finds the sensors by itself", () => {
    const hass = fakeHass({
      "sensor.max_gust": ["40", { device_class: "wind_speed" }],
      "sensor.wind_gust": ["20", { device_class: "wind_speed" }],
      "sensor.wind_speed": ["10", { device_class: "wind_speed" }],
      "sensor.wind_dir": ["200", { state_class: "measurement_angle" }],
    });
    const { info } = IridiaWind;
    const stub = info.stub(hass);
    expect(stub).toEqual({
      title: "Wind",
      direction: "sensor.wind_dir",
      speed: "sensor.wind_speed",
      gust: "sensor.wind_gust",
    });
    expect(check(info.options, stub)).toBeUndefined();
    expect(info.suggest!(hass, "sensor.wind_speed")).toBeNull();
  });
  it("has strengths for each unit", () => {
    for (const u of ["km/h", "m/s", "mph", "kn", "Beaufort", ""]) {
      const { limits: l, calm } = limitsFor(u);
      expect(l).toHaveLength(3);
      expect(calm).toBeLessThan(l[0]);
    }
  });
});
