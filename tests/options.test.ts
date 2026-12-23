import { describe, expect, it } from "vitest";
import { CARDS } from "../src/cards";
import { CLASSIC } from "../src/classic";
import {
  check,
  expandLists,
  isList,
  items,
  shortenLists,
  withDefaults,
  withoutDefaults,
} from "../src/core/options";
import { schemaOf } from "../src/core/editor";
import { fakeHass } from "./hass";

const slider = CARDS.find((c) => c.info.type === "iridia-slider")!.info;

describe("options of every card", () => {
  for (const { info } of CARDS) {
    it(`${info.type}: names are used once and the stub passes the checks`, () => {
      const names = info.options.map((o) => o.name);
      expect(new Set(names).size).toBe(names.length);
      const stub = info.stub(fakeHass({ "light.a": ["on"], "sensor.b": ["4"] }));
      expect(check(info.options, stub)).toBeUndefined();
      expect(info.stub(undefined)).toBeTypeOf("object");
    });
    it(`${info.type}: the form shows every option once`, () => {
      const flat = (s: { name: string; schema?: unknown[] }[]): string[] =>
        s.flatMap((f) => [f.name, ...flat((f.schema ?? []) as typeof s)]).filter(Boolean);
      const config = withDefaults(info.options, {});
      const shown = info.options.filter((o) => !o.yaml && (!o.when || o.when(config)));
      const form = flat(schemaOf(info, config) as { name: string }[]);
      expect(form.sort()).toEqual(shown.map((o) => o.name).sort());
    });
    it(`${info.type}: flags are on or off, never undecided`, () => {
      for (const o of info.options)
        if ("boolean" in o.selector) expect(typeof o.default, o.name).toBe("boolean");
    });
  }
  it("gives every card a name of its own", () => {
    const types = [...CARDS.map((c) => c.info.type), ...CLASSIC.map((c) => c.type)];
    expect(new Set(types).size).toBe(types.length);
    expect(types.every((t) => t.startsWith("iridia-"))).toBe(true);
  });
});

describe("defaults", () => {
  it("fills them in and takes them out again", () => {
    const written = { type: "custom:iridia-slider", entities: ["light.a"], icons: false };
    const full = withDefaults(slider.options, written);
    expect(full).toMatchObject({ icons: false, names: true, layout: "bars", pop_out: false });
    expect(withoutDefaults(slider.options, full)).toEqual(written);
  });
  it("drops empty fields but keeps options it does not know", () => {
    expect(
      withoutDefaults(slider.options, { title: "", icon: undefined, grid_options: {} }),
    ).toEqual({ grid_options: {} });
  });
});

describe("lists", () => {
  it("takes plain ids and objects", () => {
    expect(items(["light.a", { entity: "light.b", name: "B" }, null])).toEqual([
      { entity: "light.a" },
      { entity: "light.b", name: "B" },
    ]);
    expect(items(undefined)).toEqual([]);
    expect(items("light.a")).toEqual([{ entity: "light.a" }]);
  });
  it("goes to the form and back without change", () => {
    const c = { entities: ["light.a", { entity: "light.b", name: "B" }] };
    const form = expandLists(slider.options, c);
    expect(form.entities).toEqual([{ entity: "light.a" }, { entity: "light.b", name: "B" }]);
    expect(shortenLists(slider.options, form)).toEqual(c);
  });
  it("does not store defaults of list items", () => {
    const form = { entities: [{ entity: "light.a", control: "auto", name: "" }] };
    expect(shortenLists(slider.options, form)).toEqual({ entities: ["light.a"] });
  });
  it("has a field for every key in the short form", () => {
    for (const { info } of CARDS)
      for (const o of info.options)
        if (isList(o)) expect(o.fields.length, `${info.type}.${o.name}`).toBeGreaterThan(1);
  });
});

describe("checks", () => {
  it("says what is missing or not known", () => {
    expect(check(slider.options, {})).toContain('"entities" is missing');
    expect(check(slider.options, { entities: [], layout: "round" })).toContain(
      "bars, columns, dial",
    );
    expect(check(slider.options, { entities: [], names: "yes" })).toContain("true or false");
    expect(check(slider.options, { entities: [], blur: "a lot" })).toContain("number");
    expect(check(slider.options, { entities: [], blur: 12 })).toBeUndefined();
  });
});
