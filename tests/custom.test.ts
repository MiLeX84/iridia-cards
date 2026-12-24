import { describe, expect, it } from "vitest";
import { IridiaHouse } from "../src/cards/house";
import { schemaOf } from "../src/core/editor";
import { check, expandLists, shortenLists, withoutDefaults } from "../src/core/options";
import { entitiesIn, fill, ownWay, ruleFor, situations } from "../src/house/custom";
import { buildHouse, placeSigns } from "../src/house/model";
import { STARTERS, STARTER_KEYS } from "../src/house/starters";

const { info } = IridiaHouse;
const has = { solar: true, grid: true, battery: true, car: true, heatPump: true };

describe("own texts", () => {
  it("fill in what is known and leave the rest", () => {
    const read = (k: string) => ({ solar: "2 kW", "sensor.pool": "24 °C" })[k];
    expect(fill("Sun {solar}, pool {sensor.pool}, {typo}", read)).toBe(
      "Sun 2 kW, pool 24 °C, {typo}",
    );
    expect(entitiesIn("{sensor.pool} {solar}")).toEqual(["sensor.pool"]);
    expect(entitiesIn("{{ states('sensor.pool') }}")).toEqual([]);
  });
  it("use own words and arrows for each way", () => {
    const v = { above: "Buying", arrow_above: "down" };
    expect(ownWay(v, 500, 50, { word: "Importing", arrow: "left" })).toEqual({
      word: "Buying",
      arrow: "down",
    });
    expect(ownWay(v, -500, 50, { word: "Exporting", arrow: "right" })).toEqual({
      word: "Exporting",
      arrow: "right",
    });
    expect(ownWay(v, 20, 50)).toBeUndefined();
    expect(ownWay({ above: "none" }, 500, 50, { word: "Importing" })).toBeUndefined();
    expect(ownWay({}, 0, 50, { word: "Plugged in" })).toEqual({ word: "Plugged in" });
  });
});

describe("rules for the status line", () => {
  const now = situations({
    grid: -900,
    battery: -1200,
    car: 0,
    solar: 4000,
    least: 50,
    level: 60,
    plugged: true,
    heatPump: false,
    night: false,
  });
  const state = (id: string) => ({ "sensor.price": "0.31", "switch.pool": "on" })[id];
  const first = (...rules: Parameters<typeof ruleFor>[0]) => ruleFor(rules, now, state)?.text;
  it("take the first that fits", () => {
    expect(
      first(
        { when: ["importing"], text: "a" },
        { when: ["exporting", "charging"], text: "b" },
        { text: "c" },
      ),
    ).toBe("b");
    expect(first({ when: "night", text: "a" }, { text: "c" })).toBe("c");
    expect(first({ when: ["night"], text: "a" })).toBeUndefined();
  });
  it("look at an entity too", () => {
    expect(first({ entity: "sensor.price", above: 0.3, text: "dear" })).toBe("dear");
    expect(first({ entity: "sensor.price", below: 0.3, text: "cheap" })).toBeUndefined();
    expect(first({ entity: "switch.pool", state: "on", text: "pool" })).toBe("pool");
    expect(first({ entity: "switch.gone", text: "x" })).toBeUndefined();
  });
});

describe("things and places", () => {
  const box = { length: 11, depth: 8, wall_height: 2.6, roof_pitch: 38 };
  it("keep an own box as it was written", () => {
    const h = buildHouse(
      {
        ...box,
        equipment: [{ kind: "box", name: "Shed", wall: "left", at: 3, away: 4, width: 2 }],
      },
      { ...has, solar: false },
      "front_right",
    );
    expect(h.things[0]).toMatchObject({
      kind: "box",
      name: "Shed",
      away: 4,
      width: 2,
      height: 0.8,
    });
    expect(h.things.filter((t) => t.kind === "battery")).toHaveLength(1);
  });
  it("write a value where the person wants it, and leave out others", () => {
    const h = buildHouse(box, has, "front_right");
    const s = placeSigns(
      h,
      "front_right",
      [{ key: "own0", on: "back", at: 4, up: 1, size: 1 }],
      ["grid"],
    );
    expect(s.own0).toMatchObject({ wall: "back", y: 1, h: 1 });
    expect(s.grid).toBeUndefined();
    expect(s.home).toBeDefined();
  });
});

describe("the editor", () => {
  it("offers starters that are valid and only replace the house", () => {
    for (const { name, config } of STARTERS) {
      expect(check(info.options, config), name).toBeUndefined();
      for (const k of Object.keys(config)) expect(STARTER_KEYS).toContain(k);
      const h = buildHouse(config as never, has, config.view);
      expect(h.openings.length, name).toBeGreaterThan(3);
      expect(h.length).toBe(config.length);
    }
  });
  it("shows every option once", () => {
    const names = JSON.stringify(schemaOf(info, {})).match(/"name":"\w+"/g)!;
    for (const o of info.options)
      expect(names.filter((n) => n === `"name":"${o.name}"`)).toHaveLength(1);
  });
  it("keeps the kind of a thing and the entity of a value when it saves", () => {
    const c = {
      equipment: [{ kind: "battery", wall: "left" }],
      values: [
        { value: "own", entity: "sensor.pool", on: "front" },
        { value: "grid", above: "Buying" },
      ],
    };
    expect(shortenLists(info.options, withoutDefaults(info.options, c))).toEqual({
      equipment: [{ kind: "battery", wall: "left" }],
      values: [
        { entity: "sensor.pool", on: "front" },
        { value: "grid", above: "Buying" },
      ],
    });
  });
  it("shows one entity or one situation where several can be chosen", () => {
    const c = { solar: "sensor.sun", status_rules: [{ when: "night", text: "Sleep" }] };
    expect(expandLists(info.options, c)).toEqual({
      solar: ["sensor.sun"],
      status_rules: [{ when: ["night"], text: "Sleep" }],
    });
  });
});
