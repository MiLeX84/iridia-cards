import { describe, expect, it } from "vitest";
import { flows, perUnit, watts } from "../src/cards/flow";
import { greeting, levelOf, sortAlerts } from "../src/cards/glance";
import { fillRoom, lightsForOn, popupOf, roomPopup, shortName } from "../src/cards/rooms";
import { heat } from "../src/cards/weather";
import { canTap, tappable, type Tappable } from "../src/core/actions";
import { brightness, color, cssSafe, withAlpha } from "../src/core/colors";
import { formatNumber, formatPower, readValue } from "../src/core/format";
import { lookVars } from "../src/core/looks";
import { isActive, matchRule } from "../src/core/tone";
import { fillText, showValue } from "../src/core/value";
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
    // The history of a sensor in kW has to be scaled as well, or its graph is flat.
    expect(["sensor.a", "sensor.b", "sensor.none"].map((id) => perUnit(h, id))).toEqual([
      1000, 1, 1,
    ]);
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
  it("leaves lights for turning on by hand out of all on, but not out of all off", () => {
    const lights = ["light.a", "light.b"];
    const room = { area: "den", lights, manual_lights: ["light.b"] };
    expect(lightsForOn(fillRoom(h, room))).toEqual(["light.a"]);
    const [first] = roomPopup(fillRoom(h, room)).cards!;
    expect(first.buttons).toMatchObject([
      { name: "All on", tap_action: { target: { entity_id: ["light.a"] } } },
      { name: "All off", tap_action: { target: { entity_id: lights } } },
    ]);
    const none = { ...room, manual_lights: lights };
    const [only] = roomPopup(fillRoom(h, none)).cards!;
    expect(only.buttons).toMatchObject([{ name: "All off" }]);
    expect(only.buttons).toHaveLength(1);
  });
});

describe("what a person puts in a room", () => {
  const h = fakeHass(
    {
      "scene.den_evening": ["2026-01-01T10:00:00", { friendly_name: "Den evening" }],
      "scene.movie": ["unknown", { friendly_name: "Movie" }],
      "light.a": ["on"],
      "light.status_led": ["on"],
    },
    {
      areas: { den: { area_id: "den", name: "Den" } },
      entities: Object.fromEntries(
        ["scene.den_evening", "light.a", "light.status_led"].map((id) => [
          id,
          { entity_id: id, area_id: "den" },
        ]),
      ),
    },
  );
  it("shows the scenes of the area as buttons, without the room's name", () => {
    const [first] = roomPopup(fillRoom(h, { area: "den", lights: [] }), h).cards!;
    expect(first).toMatchObject({
      type: "custom:iridia-buttons",
      buttons: [{ entity: "scene.den_evening", name: "Evening" }],
    });
    expect(shortName(h, "scene.movie", "Den")).toBe("Movie");
  });
  it("takes chosen scenes instead, and leaves entities out", () => {
    const f = fillRoom(h, { area: "den", scenes: ["scene.movie"], exclude: ["light.status_led"] });
    expect(f).toMatchObject({ scenes: ["scene.movie"], lights: ["light.a"] });
  });
  it("puts any card below the automatic ones, or shows only those", () => {
    const cards = [{ type: "markdown", content: "Hi" }];
    const types = (room: object) =>
      popupOf(fillRoom(h, { area: "den", ...room }), h).cards!.map((c) => c.type);
    expect(types({ cards })).toEqual([...types({}), "markdown"]);
    expect(types({ cards, only_my_cards: true })).toEqual(["markdown"]);
    expect(types({ popup: { cards } })).toEqual(["markdown"]);
    expect(popupOf(fillRoom(h, { area: "den", popup: { mode: "side" } }), h)).toMatchObject({
      mode: "side",
      title: "Den",
      cards: roomPopup(fillRoom(h, { area: "den" }), h).cards,
    });
  });
});

describe("the second line, dates, templates and age", () => {
  const h = fakeHass({
    "sensor.soc": ["80", { unit_of_measurement: "%", target: 90, areas: ["Hall", "Den"] }],
    "sensor.next": ["2026-01-31 07:05:00"],
  });
  const at = Date.parse("2026-01-31T12:00:00Z");
  h.states["sensor.soc"].last_updated = "2026-01-31T09:00:00Z";
  it("fills values and attributes into a text", () => {
    expect(fillText(h, "{value} of {target}, {areas}, {none}", "sensor.soc")).toBe(
      "80 % of 90, Hall, Den, –",
    );
  });
  it("shows another entity, a rule or a fixed text on the second line", () => {
    const e = { entity: "sensor.next" };
    expect(showValue(h, { ...e, second: "sensor.soc" }).note).toBe("80 %");
    expect(showValue(h, { ...e, second_text: "Alarm" }).note).toBe("Alarm");
    expect(
      showValue(h, { entity: "sensor.soc", rules: [{ above: 50, note: "Plenty" }] }).note,
    ).toBe("Plenty");
  });
  it("marks a value that is too old", () => {
    const i = { entity: "sensor.soc", old_after: 2 };
    expect(showValue(h, i, {}, at)).toMatchObject({ old: true, note: "Updated 3 hours ago" });
    expect(showValue(h, { ...i, old_after: 4 }, {}, at).old).toBe(false);
  });
  it("takes the time of the reading from an attribute", () => {
    h.states["sensor.soc"].attributes.read_at = "2026-01-29T12:00:00Z";
    const i = { entity: "sensor.soc", old_after: 24, old_by: "read_at" };
    expect(showValue(h, i, {}, at)).toMatchObject({ old: true, note: "Updated 2 days ago" });
  });
  it("converts energy and power to the unit that was chosen", () => {
    const e = fakeHass({ "sensor.year": ["4.25", { unit_of_measurement: "MWh" }] });
    const i = { entity: "sensor.year", unit: "kWh", rules: [{ above: 4000, color: "red" }] };
    expect(showValue(e, i)).toMatchObject({ text: "4,250", unit: "kWh", rule: { color: "red" } });
    // Without a choice MWh is shown as kWh; choosing MWh keeps it.
    expect(readValue(e, "sensor.year")).toMatchObject({ text: "4,250", unit: "kWh" });
    expect(readValue(e, "sensor.year", { unit: "MWh" })).toMatchObject({
      text: "4.3",
      unit: "MWh",
    });
  });
  it("writes money as the language does", () => {
    const m = fakeHass({
      "sensor.cost": ["3.2", { unit_of_measurement: "EUR" }],
      "sensor.back": ["-0.001", { unit_of_measurement: "€" }],
      "sensor.price": ["0.35", { unit_of_measurement: "€/kWh" }],
    });
    expect(readValue(m, "sensor.cost")).toMatchObject({ text: "€3.20", unit: "", num: 3.2 });
    expect(readValue(m, "sensor.back").text).toBe("€0.00");
    expect(readValue(m, "sensor.price")).toMatchObject({ text: "0.35", unit: "€/kWh" });
    const template = "{{ 1 }}";
    const t = showValue(m, { template, unit: "€" }, { [template]: "-12.5" });
    expect(t).toMatchObject({ text: "-€12.50", unit: "", num: -12.5 });
    m.locale!.number_format = "decimal_comma";
    expect(readValue(m, "sensor.cost").text.replace(/\s/g, " ")).toBe("3,20 €");
  });
  it("gives the second line its own decimals, words, date and colour", () => {
    const i = { entity: "sensor.soc", second: "sensor.next" };
    expect(showValue(h, { ...i, second_format: "time", second_text: "At {value}" }).note).toBe(
      "At 07:05",
    );
    expect(
      showValue(h, { entity: "sensor.soc", second_attribute: "target", second_decimals: 1 }).note,
    ).toBe("90.0");
    const second_rules = [{ above: 50, label: "Plenty", color: "green" }];
    const s = showValue(h, { entity: "sensor.soc", second_text: "Now {value}", second_rules });
    expect(s).toMatchObject({ note: "Now Plenty", noteColor: "green" });
  });
  it("changes the icon by a rule or a template", () => {
    const i = { entity: "sensor.soc", icon: "mdi:battery", color: "teal" };
    expect(showValue(h, i)).toMatchObject({ icon: "mdi:battery", color: "teal" });
    const rules = [{ above: 50, icon: "mdi:battery-high", color: "green" }];
    expect(showValue(h, { ...i, rules })).toMatchObject({
      icon: "mdi:battery-high",
      color: "green",
    });
    const icon = "{{ 'mdi:fire' }}";
    expect(showValue(h, { ...i, icon }, { [icon]: "mdi:fire" }).icon).toBe("mdi:fire");
    expect(showValue(h, { ...i, icon }).icon).toBeUndefined();
  });
  it("turns an icon with the wind", () => {
    const w = fakeHass({
      "sensor.deg": ["270"],
      "sensor.txt": ["NNE"],
      "sensor.none": ["unavailable"],
      "weather.home": ["sunny", { wind_bearing: 90 }],
    });
    const turn = (id: string, turn_by?: number) => showValue(w, { turn: id, turn_by }).turn;
    expect(turn("sensor.deg", 180)).toBe(90);
    expect(turn("sensor.txt")).toBe(22.5);
    expect(turn("weather.home")).toBe(90);
    expect(turn("sensor.none")).toBeUndefined();
  });
  it("shows dates as a time", () => {
    expect(showValue(h, { entity: "sensor.next", format: "time" }).text).toBe("07:05");
  });
  it("shows the result of a template, as a number when it is one", () => {
    const template = "{{ 1 + 1 }}";
    expect(showValue(h, { template }).available).toBe(false);
    expect(showValue(h, { template, unit: "kW", decimals: 1 }, { [template]: "2" })).toMatchObject({
      text: "2.0",
      unit: "kW",
      num: 2,
    });
    expect(showValue(h, { template }, { [template]: "Soon" }).text).toBe("Soon");
  });
  it("knows rules with several states and with all but some", () => {
    expect(matchRule([{ state: ["a", "b"], color: "red" }], "b")?.color).toBe("red");
    expect(matchRule([{ state_not: ["locked", "locking"], color: "red" }], "locked")).toBe(
      undefined,
    );
    expect(matchRule([{ state_not: "locked", color: "red" }], "open")?.color).toBe("red");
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

describe("alerts", () => {
  const h = fakeHass({
    "binary_sensor.door": ["on", { device_class: "door" }],
    "binary_sensor.leak": ["on", { device_class: "moisture" }],
    "sensor.soil": ["10", { device_class: "moisture" }],
    "sensor.bin": ["today"],
  });
  h.states["sensor.bin"].last_changed = "2026-01-02T00:00:00Z";
  h.states["binary_sensor.door"].last_changed = "2026-01-01T00:00:00Z";
  const list = [
    { entity: "sensor.bin", level: "info" as const },
    { entity: "binary_sensor.door" },
    { entity: "sensor.soil" },
    { entity: "binary_sensor.leak" },
  ];
  const order = (by: "level" | "list" | "newest") =>
    sortAlerts(h, list, by).map((a) => a.entity.split(".")[1]);
  it("takes the level that was chosen, else one that suits the sensor", () => {
    expect(list.map((a) => levelOf(h, a))).toEqual(["info", "warning", "warning", "critical"]);
    expect(levelOf(h, { entity: "binary_sensor.leak", level: "info" })).toBe("info");
    expect(levelOf(h, { entity: "sensor.bin", important: true })).toBe("critical");
  });
  it("sorts by level, by the list or by time", () => {
    expect(order("level")).toEqual(["leak", "door", "soil", "bin"]);
    expect(order("list")).toEqual(["bin", "door", "soil", "leak"]);
    expect(order("newest")).toEqual(["bin", "door", "soil", "leak"]);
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
