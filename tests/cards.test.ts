import { describe, expect, it } from "vitest";
import { flows, watts } from "../src/cards/flow";
import { greeting } from "../src/cards/glance";
import { fillRoom, roomPopup } from "../src/cards/rooms";
import { heat } from "../src/cards/weather";
import { canTap, tappable, type Tappable } from "../src/core/actions";
import { brightness, color, cssSafe, withAlpha } from "../src/core/colors";
import { formatNumber, formatPower, readValue } from "../src/core/format";
import { lookVars } from "../src/core/looks";
import { isActive, matchRule } from "../src/core/tone";
import { fakeHass } from "./hass";

describe("energy flow", () => {
  const total = (f: ReturnType<typeof flows>) => Object.values(f).reduce((a, b) => a + b, 0);
  it("feeds the home first, then the battery, then the grid", () => {
    expect(flows({ solar: 5000, home: 1000, battery: -2500, grid: -1500 })).toMatchObject({
      solarHome: 1000,
      solarBattery: 2500,
      solarGrid: 1500,
      gridHome: 0,
      batteryHome: 0,
    });
  });
  it("shares the home between battery and grid at night", () => {
    expect(flows({ solar: 0, home: 3000, battery: 2000, grid: 1000 })).toMatchObject({
      batteryHome: 2000,
      gridHome: 1000,
    });
  });
  it("charges the battery from the grid", () => {
    expect(flows({ solar: 0, home: 500, battery: -3000, grid: 3500 })).toMatchObject({
      gridBattery: 3000,
      gridHome: 500,
    });
  });
  it("never gives a negative flow, whatever the sensors say", () => {
    for (const p of [
      { solar: -20, home: 300, battery: 0, grid: 300 },
      { solar: 100, home: 0, battery: 500, grid: 900 },
      { solar: 0, home: 0, battery: 0, grid: 0 },
    ]) {
      const f = flows(p);
      expect(Math.min(...Object.values(f))).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(total(f))).toBe(true);
    }
  });
  it("reads any unit as watts", () => {
    const h = fakeHass({
      "sensor.a": ["1.5", { unit_of_measurement: "kW" }],
      "sensor.b": ["200", { unit_of_measurement: "W" }],
      "sensor.c": ["unavailable"],
    });
    expect(watts(h, "sensor.a")).toBe(1500);
    expect(watts(h, "sensor.b")).toBe(200);
    expect(watts(h, "sensor.c")).toBeUndefined();
    expect(formatPower(h, 1500)).toEqual(["1.5", "kW"]);
    expect(formatPower(h, 200)).toEqual(["200", "W"]);
  });
});

describe("rooms", () => {
  const h = fakeHass(
    {
      "sensor.t": ["21", { device_class: "temperature" }],
      "sensor.h": ["50", { device_class: "humidity" }],
      "light.a": ["on"],
      "light.b": ["off"],
      "climate.c": ["heat"],
      "sensor.other": ["1", { device_class: "temperature" }],
    },
    {
      areas: { den: { area_id: "den", name: "Den", icon: "mdi:sofa" } },
      devices: { d1: { area_id: "den" } },
      entities: {
        a: { entity_id: "sensor.t", area_id: "den" },
        b: { entity_id: "sensor.h", device_id: "d1" },
        c: { entity_id: "light.a", device_id: "d1" },
        d: { entity_id: "light.b", area_id: "den", hidden: true },
        e: { entity_id: "climate.c", area_id: "den" },
        f: { entity_id: "sensor.other", device_id: "d1", area_id: "attic" },
      },
    },
  );
  it("fills a room from its area and its devices, without hidden entities", () => {
    const f = fillRoom(h, { area: "den" });
    expect(f).toMatchObject({
      name: "Den",
      icon: "mdi:sofa",
      temperature: "sensor.t",
      humidity: "sensor.h",
      lights: ["light.a"],
    });
    expect(f.all).not.toContain("sensor.other");
  });
  it("lets what was written win", () => {
    const f = fillRoom(h, { area: "den", name: "Cave", temperature: "climate.c", lights: [] });
    expect(f).toMatchObject({ name: "Cave", temperature: "climate.c", lights: [] });
  });
  it("builds a pop-up from what the room has", () => {
    const p = roomPopup(fillRoom(h, { area: "den" }));
    expect(p.title).toBe("Den");
    expect(p.cards!.map((c) => c.type)).toEqual([
      "custom:iridia-slider",
      "custom:iridia-slider",
      "custom:iridia-graph",
    ]);
  });
  it("adds one button to turn off all lights when there is more than one", () => {
    const lights = ["light.a", "light.b"];
    const [first] = roomPopup(fillRoom(h, { area: "den", lights })).cards!;
    expect(first.type).toBe("custom:iridia-buttons");
    expect(first.buttons).toMatchObject([
      { name: "All on" },
      {
        name: "All off",
        tap_action: { perform_action: "homeassistant.turn_off", target: { entity_id: lights } },
      },
    ]);
  });
});

describe("rules, colours and values", () => {
  it("uses the last rule that fits", () => {
    const rules = [
      { above: 400, color: "green" },
      { above: 800, color: "orange" },
      { state: "error", color: "red" },
    ];
    expect(matchRule(rules, "300")).toBeUndefined();
    expect(matchRule(rules, "500")?.color).toBe("green");
    expect(matchRule(rules, 900)?.color).toBe("orange");
    expect(matchRule(rules, "error")?.color).toBe("red");
    expect(matchRule([{ color: "red" }], "1")).toBeUndefined();
  });
  it("keeps colours that could break out of a style", () => {
    expect(cssSafe("red; background: url(x)")).toBeUndefined();
    expect(cssSafe("url(http://x)")).toBeUndefined();
    expect(color("rgb(1 2 3)", true)).toBe("rgb(1 2 3)");
    expect(color("}", true, "blue")).toBe("blue");
    expect(color("teal", true)).not.toBe(color("teal", false));
  });
  it("reads light and dark, and adds see-through", () => {
    expect(brightness("rgb(255, 255, 255)")).toBeCloseTo(1);
    expect(brightness("rgb(16, 38, 46)")).toBeLessThan(0.2);
    expect(withAlpha("#ff8000", 0.5)).toBe("rgba(255,128,0,0.5)");
    expect(withAlpha("rgb(1, 2, 3)", 0.5)).toBe("rgba(1,2,3,0.5)");
  });
  it("shows numbers the way the person reads them", () => {
    const de = fakeHass(
      { "sensor.a": ["1234.56", { unit_of_measurement: "W" }] },
      { locale: { language: "de", number_format: "decimal_comma" } },
    );
    expect(readValue(de, "sensor.a", { decimals: 1 })).toMatchObject({
      text: "1.234,6",
      unit: "W",
    });
    expect(formatNumber(fakeHass({}), 0.123)).toBe("0.12");
    expect(readValue(de, "sensor.none")).toMatchObject({ available: false });
  });
  it("knows what is on", () => {
    const h = fakeHass({
      "light.a": ["on"],
      "lock.b": ["locked"],
      "sensor.c": ["5"],
      "cover.d": ["open"],
    });
    expect(Object.values(h.states).map(isActive)).toEqual([true, false, false, true]);
  });
});

describe("small things", () => {
  it("greets by the hour", () => {
    expect(greeting(8, "Sam")).toBe("Good morning, Sam");
    expect(greeting(20)).toBe("Good evening");
  });
  it("gives cold and hot a colour, also outside the scale", () => {
    expect(heat(-40)).toBe(heat(-10));
    expect(heat(60)).toBe(heat(35));
    expect(heat(5)).toMatch(/^rgb\(\d+ \d+ \d+\)$/);
  });
  it("opens the details when no action is set, and nothing when told so", () => {
    expect(tappable<Tappable>({ entity: "light.a" }).tap_action).toEqual({ action: "more-info" });
    expect(canTap({ tap_action: { action: "none" } })).toBe(false);
  });
  it("only sets the glass values that differ from the theme", () => {
    expect(lookVars({ look: "auto" as never })).toEqual({});
    expect(lookVars({ look: "clear", blur: 3 })).toMatchObject({
      "--ir-blur": "3px",
      "--ir-fill": "0.2",
    });
  });
});
