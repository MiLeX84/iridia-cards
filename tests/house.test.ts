import { describe, expect, it } from "vitest";
import { isRunning } from "../src/cards/house";
import {
  buildHouse,
  carIsHere,
  layPanels,
  placeSigns,
  outside,
  skyOf,
  wallLength,
  wallsBetween,
  VIEWS,
  type Has,
  type HouseConfig,
  type View,
} from "../src/house/model";
import { through } from "../src/house/car";
import { fakeHass } from "./hass";

const size: HouseConfig = { length: 11, depth: 7.5, wall_height: 2.6, roof_pitch: 38 };
const none: Has = { solar: false, grid: false, battery: false, car: false, heatPump: false };
const all: Has = { solar: true, grid: true, battery: true, car: true, heatPump: true };

describe("the house from its measurements", () => {
  it("gets windows, one front door and panels when none are described", () => {
    const h = buildHouse(size, all, "front_right");
    expect(h.openings.filter((o) => o.kind === "door")).toHaveLength(1);
    expect(new Set(h.openings.map((o) => o.wall)).size).toBe(4);
    expect(h.panels).toHaveLength(2);
    expect(h.panels.every((p) => p.side === "front")).toBe(true);
    expect(h.ridge).toBeCloseTo(2.6 + 3.75 * Math.tan((38 * Math.PI) / 180));
  });
  it("shows only things there are sensors for", () => {
    expect(buildHouse(size, none, "front_right").things).toEqual([]);
    expect(buildHouse(size, none, "front_right").panels).toEqual([]);
    const kinds = buildHouse(size, { ...none, car: true }, "front_right").things.map((t) => t.kind);
    expect(kinds).toEqual(["charger", "car"]);
  });
  it("keeps every window inside its wall, for any size and floor", () => {
    for (const wall_height of [2.2, 2.6, 5.2, 7.8])
      for (const length of [4, 11, 30]) {
        const h = buildHouse({ ...size, length, wall_height }, all, "back_left");
        for (const o of h.openings) {
          expect(o.at - o.width / 2).toBeGreaterThanOrEqual(0);
          expect(o.at + o.width / 2).toBeLessThanOrEqual(wallLength(h, o.wall) + 1e-9);
          expect(o.sill + o.height).toBeLessThanOrEqual(wall_height + 1e-9);
        }
      }
  });
  it("puts what is described before what is usual, on the gable in view", () => {
    for (const view of Object.keys(VIEWS) as View[]) {
      const h = buildHouse(
        { ...size, equipment: [{ kind: "battery", wall: "front", at: 1 }] },
        all,
        view,
      );
      expect(h.things.filter((t) => t.kind === "battery")).toMatchObject([
        { kind: "battery", wall: "front", at: 1, away: 0 },
      ]);
      const gable = view.endsWith("right") ? "right" : "left";
      expect(h.things.find((t) => t.kind === "charger")!.wall).toBe(gable);
    }
  });
  it("survives numbers that make no sense", () => {
    const h = buildHouse(
      {
        length: -5,
        depth: 1e9,
        wall_height: NaN,
        roof_pitch: 200,
        openings: [{ width: 99, at: -4 }],
      },
      all,
      "front_left",
    );
    expect([h.length, h.depth, h.wall]).toEqual([4, 25, 2.6]);
    expect(Object.values(h.openings[0]).every((v) => typeof v !== "number" || v >= 0)).toBe(true);
  });
});

describe("solar panels", () => {
  const rows = [
    { side: "back" as const, count: 12, lying: false },
    { side: "back" as const, count: 12, lying: false },
    { side: "back" as const, count: 7, lying: true },
  ];
  it("shrink until all rows fit on the roof, without overlap", () => {
    const p = layPanels(rows, 12, 4.4);
    expect(p).toHaveLength(31);
    for (const a of p) {
      expect(a.x).toBeGreaterThan(0);
      expect(a.x + a.w).toBeLessThan(12);
      expect(a.y).toBeGreaterThan(0);
      expect(a.y + a.h).toBeLessThan(4.4);
    }
    expect(p[1].x).toBeGreaterThan(p[0].x + p[0].w);
    expect(p[12].y).toBeGreaterThan(p[0].y + p[0].h);
    expect(p[30].w).toBeGreaterThan(p[30].h);
  });
  it("keep their real size on a large roof, and may be missing", () => {
    expect(layPanels(rows.slice(0, 1), 40, 9)[0]).toMatchObject({ w: 1.13, h: 1.72 });
    expect(layPanels([], 10, 4)).toEqual([]);
  });
});

describe("what the sensors say", () => {
  it("knows when the car is there", () => {
    for (const s of ["on", "home", "EV Connected", "Charging", "Charged", undefined])
      expect(carIsHere(s), String(s)).toBe(true);
    for (const s of ["off", "not_home", "EV Disconnected", "Unplugged", "unavailable"])
      expect(carIsHere(s), s).toBe(false);
  });
  it("believes the rain sensor more than the weather service", () => {
    const at = (weather: string | undefined, state?: string, unit = "mm/h") =>
      outside(weather, state === undefined ? undefined : { state, unit });
    expect(at("rainy")).toEqual({ state: "rainy", sky: "rain", amount: 0.6 });
    expect(at("pouring").amount).toBe(1);
    expect(at("rainy", "0.0")).toEqual({ state: "cloudy", sky: "cloudy", amount: 0 });
    expect(at("lightning-rainy", "0").state).toBe("lightning");
    expect(at("sunny", "0")).toMatchObject({ state: "sunny", sky: "clear" });
    expect(at("sunny", "0.4")).toMatchObject({ state: "rainy", sky: "rain" });
    expect(at("cloudy", "12")).toEqual({ state: "pouring", sky: "rain", amount: 1 });
    expect(at(undefined, "1").amount).toBeLessThan(at(undefined, "4").amount);
    expect(at("cloudy", "0.5", "in/h").amount).toBe(1);
    expect(at("cloudy", "on", "").sky).toBe("rain");
    expect(at("rainy", "off", "").sky).toBe("cloudy");
    expect(at("snowy", "0").sky).toBe("snow");
    expect(at("rainy", "nonsense").sky).toBe("rain");
  });

  it("reads the sky", () => {
    expect(
      ["sunny", "rainy", "lightning-rainy", "snowy-rainy", "cloudy", undefined].map(skyOf),
    ).toEqual(["clear", "rain", "rain", "snow", "cloudy", "clear"]);
  });
  it("knows whether the heat pump runs", () => {
    const h = fakeHass({
      "sensor.p": ["800"],
      "climate.idle": ["heat", { hvac_action: "idle" }],
      "climate.busy": ["heat", { hvac_action: "heating" }],
      "switch.off": ["off"],
      "sensor.gone": ["unavailable"],
    });
    expect(isRunning(h.states["sensor.p"], 800)).toBe(true);
    expect(isRunning(h.states["sensor.p"], 12)).toBe(false);
    expect(isRunning(h.states["climate.idle"], undefined)).toBe(false);
    expect(isRunning(h.states["climate.busy"], undefined)).toBe(true);
    expect(isRunning(h.states["switch.off"], undefined)).toBe(false);
    expect(isRunning(h.states["sensor.gone"], undefined)).toBe(false);
  });
});

describe("the way around the house", () => {
  const box = { length: 12, depth: 8 };
  it("takes the shorter side", () => {
    // From near the front corner of the left gable to the front
    expect(wallsBetween(box, "left", 7, "front", 2)).toEqual({
      ahead: true,
      walls: ["left", "front"],
    });
    expect(wallsBetween(box, "left", 1, "back", 11)).toEqual({
      ahead: false,
      walls: ["left", "back"],
    });
    expect(wallsBetween(box, "left", 7, "right", 1).walls).toEqual(["left", "front", "right"]);
    expect(wallsBetween(box, "left", 1, "right", 7).walls).toEqual(["left", "back", "right"]);
  });

  it("knows only the things it can draw", () => {
    const equipment = [{ kind: "pole" as never }, { kind: "gateway" as const }];
    const h = buildHouse({ ...size, equipment }, none, "front_right");
    expect(h.things.map((t) => t.kind)).toEqual(["gateway"]);
  });

  it("can leave out the car but keep the charger", () => {
    const has = { solar: true, grid: true, battery: true, car: true, heatPump: false };
    const kinds = (showCar: boolean, equipment?: { kind: "car" }[]) =>
      buildHouse(
        { length: 12, depth: 8, wall_height: 2.6, roof_pitch: 38, equipment },
        { ...has, showCar },
        "front_right",
      ).things.map((t) => t.kind);
    expect(kinds(true)).toContain("car");
    expect(kinds(false)).not.toContain("car");
    expect(kinds(false, [{ kind: "car" }])).not.toContain("car");
    expect(kinds(false)).toContain("charger");
  });
});

describe("the curves of the car", () => {
  it("go through their points and never swing past them", () => {
    const points: [number, number][] = [
      [0, 1],
      [1, 1.1],
      [1.2, 3],
      [4, 3],
      [5, 0],
    ];
    const f = through(points);
    for (const [x, y] of points) expect(f(x)).toBeCloseTo(y);
    for (let x = -1; x < 6; x += 0.05) {
      expect(f(x)).toBeGreaterThanOrEqual(0);
      expect(f(x)).toBeLessThanOrEqual(3 + 1e-9);
    }
    for (let x = 1.2; x < 4; x += 0.1) expect(f(x)).toBeCloseTo(3);
  });
});

describe("values on the walls", () => {
  const has = { solar: true, grid: true, battery: true, car: true, showCar: false, heatPump: true };
  const views = ["front_right", "front_left", "back_right", "back_left"] as const;
  const sizes = [
    { length: 12, depth: 7, wall_height: 2.4, roof_pitch: 35 },
    { length: 9, depth: 8, wall_height: 5.2, roof_pitch: 40 },
    { length: 20, depth: 10, wall_height: 3, roof_pitch: 20 },
  ];
  for (const size of sizes)
    for (const view of views)
      it(`fit and touch nothing: ${size.length} m, ${view}`, () => {
        const house = buildHouse(size, has, view);
        const signs = placeSigns(house, view);
        expect(Object.keys(signs).sort()).toEqual(["battery", "car", "grid", "home"]);
        const all = Object.values(signs);
        for (const s of all) {
          expect(s.h).toBeGreaterThanOrEqual(0.39);
          expect(s.x).toBeGreaterThan(0);
          expect(s.x + s.w).toBeLessThan(wallLength(house, s.wall));
          for (const o of house.openings.filter((o) => o.wall === s.wall))
            expect(
              s.x >= o.at + o.width / 2 ||
                s.x + s.w <= o.at - o.width / 2 ||
                s.y >= o.sill + o.height ||
                s.y + s.h <= o.sill,
            ).toBe(true);
          for (const t of all.filter((t) => t !== s && t.wall === s.wall))
            expect(
              s.x >= t.x + t.w || s.x + s.w <= t.x || s.y >= t.y + t.h || s.y + s.h <= t.y,
            ).toBe(true);
        }
      });
});
