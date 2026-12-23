import { describe, expect, it } from "vitest";
import { controlOf, controlText, lightColor, snap } from "../src/core/control";
import { partAt } from "../src/elements/dial";
import { fakeHass } from "./hass";

describe("controlOf", () => {
  it("dims a light and turns it off at zero", () => {
    const h = fakeHass({ "light.a": ["on", { brightness: 128, supported_color_modes: ["hs"] }] });
    const c = controlOf(h, "light.a")!;
    expect(c.value).toBe(50);
    c.set(30);
    c.set(0);
    expect(h.calls).toEqual([
      ["light", "turn_on", { brightness_pct: 30 }, { entity_id: "light.a" }],
      ["light", "turn_off", undefined, { entity_id: "light.a" }],
    ]);
  });
  it("only switches a light that cannot dim", () => {
    const h = fakeHass({ "light.a": ["off", { supported_color_modes: ["onoff"] }] });
    controlOf(h, "light.a")!.set(40);
    expect(h.calls[0]).toEqual(["light", "turn_on", undefined, { entity_id: "light.a" }]);
  });
  it("moves a blind, or opens and closes one without a position", () => {
    const h = fakeHass({
      "cover.a": ["open", { current_position: 20 }],
      "cover.b": ["open", {}],
    });
    controlOf(h, "cover.a")!.set(60);
    controlOf(h, "cover.b")!.set(10);
    expect(h.calls.map((c) => c.slice(1, 3))).toEqual([
      ["set_cover_position", { position: 60 }],
      ["close_cover", undefined],
    ]);
  });
  it("keeps the other target when heating and cooling have one each", () => {
    const h = fakeHass({
      "climate.a": ["heat_cool", { temperature: null, target_temp_low: 19, target_temp_high: 24 }],
    });
    controlOf(h, "climate.a", "low")!.set(20);
    controlOf(h, "climate.a", "high")!.set(25);
    expect(h.calls.map((c) => c[2])).toEqual([
      { target_temp_low: 20, target_temp_high: 24 },
      { target_temp_low: 19, target_temp_high: 25 },
    ]);
  });
  it("uses a number's own service, limits and unit", () => {
    const h = fakeHass({
      "input_number.a": ["4.5", { min: 1, max: 9, step: 0.5, unit_of_measurement: "h" }],
    });
    const c = controlOf(h, "input_number.a")!;
    expect(c).toMatchObject({ min: 1, max: 9, step: 0.5, value: 4.5 });
    expect(controlText(h, c)).toBe("4.5 h");
    c.set(5);
    expect(h.calls[0].slice(0, 2)).toEqual(["input_number", "set_value"]);
  });
  it("knows what it cannot set", () => {
    const h = fakeHass({ "sensor.a": ["4"], "light.b": ["unavailable"] });
    expect(controlOf(h, "sensor.a")).toBeUndefined();
    expect(controlOf(h, "light.none")).toBeUndefined();
    const lost = controlOf(h, "light.b")!;
    expect(lost.available).toBe(false);
    expect(controlText(h, lost)).toBe("–");
  });
});

describe("texts and steps", () => {
  it("shows whole percents for a fan with three speeds", () => {
    const h = fakeHass({
      "fan.a": ["on", { percentage: 67, percentage_step: 33.333333 }],
      "cover.a": ["closed", { current_position: 0 }],
    });
    expect(controlText(h, controlOf(h, "fan.a")!)).toBe("67%");
    expect(controlText(h, controlOf(h, "cover.a")!)).toBe("Closed");
  });
  it("snaps to the step and stays inside the limits", () => {
    expect(snap(20.26, { min: 7, max: 35, step: 0.5 })).toBe(20.5);
    expect(snap(99, { min: 7, max: 35, step: 0.5 })).toBe(35);
    expect(snap(0.3, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
  });
  it("takes the colour of a light only while it is on", () => {
    const h = fakeHass({
      "light.a": ["on", { rgb_color: [255, 120, 0] }],
      "light.b": ["off", { rgb_color: [255, 120, 0] }],
    });
    expect(lightColor(h.states["light.a"])).toBe("rgb(255 120 0)");
    expect(lightColor(h.states["light.b"])).toBeUndefined();
  });
});

describe("dial", () => {
  it("turns a point into a part of the ring, with a gap at the bottom", () => {
    expect(partAt(0, -100)).toBeCloseTo(0.5);
    expect(partAt(-100, 0)).toBeCloseTo(1 / 6);
    expect(partAt(100, 0)).toBeCloseTo(5 / 6);
    expect(partAt(0, 100)).toBeUndefined();
  });
});
