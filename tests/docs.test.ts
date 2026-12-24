import { colorNames } from "../src/core/colors";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parse } from "yaml";
import { CARDS } from "../src/cards";
import { check, isList, type Option, type Options, type Section } from "../src/core/options";
import { ruleOptions } from "../src/core/tone";

/**
 * docs/cards.md is made from the option lists in the code, so it is always right.
 * `npm run docs` writes it again.
 */
const FILE = new URL("../docs/cards.md", import.meta.url);

const kind = (o: Option): string => {
  const s = o.selector as {
    select?: { multiple?: boolean; options: { value: string }[] };
    number?: { unit_of_measurement?: string };
    entity?: { multiple?: boolean };
  };
  if (s.select)
    return `${s.select.multiple ? "any of " : ""}${s.select.options.map((x) => `\`${x.value}\``).join(", ")}`;
  if (s.number)
    return `number${s.number.unit_of_measurement ? ` (${s.number.unit_of_measurement})` : ""}`;
  if ("boolean" in o.selector) return "`true` or `false`";
  if (s.entity) return s.entity.multiple ? "list of entities" : "entity";
  if ("ui_color" in o.selector) return "colour";
  if ("ui_action" in o.selector) return "action";
  if ("cards" in o.selector) return "list of cards";
  if ("icon" in o.selector) return "icon";
  if ("area" in o.selector) return "area";
  if (isList(o))
    return o.fields === ruleOptions ? "list of [colour rules](#colour-rules)" : "list, see below";
  if ("object" in o.selector) return "object";
  return "text";
};

const value = (v: unknown): string =>
  v === undefined ? "" : `\`${Array.isArray(v) ? `[${v.join(", ")}]` : String(v)}\``;

const table = (options: Options): string =>
  [
    "| Option | What it does | Value | Default |",
    "|---|---|---|---|",
    ...options.map(
      (o) =>
        `| \`${o.name}\`${o.required ? " (needed)" : ""} | ${o.label}.${o.help ? ` ${o.help}` : ""} | ${kind(o)} | ${value(o.default)} |`,
    ),
  ].join("\n");

const TITLES: [Section, string][] = [
  ["content", "Content"],
  ["power", "Values, cables and texts"],
  ["house", "The house"],
  ["show", "Flags"],
  ["look", "Look"],
  ["behaviour", "Taps"],
];

function page(): string {
  const shared = CARDS[0].info.options.filter((o) =>
    CARDS.filter((c) => !["iridia-popup", "iridia-glance"].includes(c.info.type)).every((c) =>
      c.info.options.includes(o),
    ),
  );
  const out = [
    "# Every card and option",
    "",
    "Made from the code by `npm run docs`. Everything here is also in the visual editor.",
    "A list of entities may hold plain ids (`- light.lamp`) or an entry with options (`- entity: light.lamp`).",
    "",
    "## On every card",
    "",
    table(shared),
    "",
    "## Colours and icons",
    "",
    `A colour is a CSS colour or one of these names: ${colorNames.map((n) => `\`${n}\``).join(", ")}.`,
    "",
    "On `iridia-tiles` and in the values of `iridia-glance`, `icon` and `color` may also be a template.",
  ];
  out.push(
    "",
    "## Colour rules",
    "",
    "For every `rules` list below. The last rule that fits wins.",
    "",
    table(ruleOptions),
  );
  for (const { info } of CARDS) {
    const own = info.options.filter((o) => !shared.includes(o));
    out.push("", `## ${info.type}`, "", info.description);
    for (const [id, title] of TITLES) {
      const list = own.filter((o) => (o.section ?? "content") === id);
      if (list.length) out.push("", `### ${title}`, "", table(list));
    }
    for (const o of own.filter(isList))
      out.push("", `### Each entry of \`${o.name}\``, "", table(o.fields));
  }
  return `${out.join("\n")}\n`;
}

it("docs/cards.md matches the options in the code", () => {
  const text = page();
  if (process.env.UPDATE_DOCS) writeFileSync(FILE, text);
  expect(readFileSync(FILE, "utf8")).toBe(text);
});

/** Names in a config that no option has, also inside its lists. */
const unknown = (options: Options, config: Record<string, unknown>): string[] =>
  Object.entries(config).flatMap(([key, v]) => {
    const o = options.find((x) => x.name === key);
    if (!o) return key === "type" ? [] : [key];
    if (!isList(o) || !Array.isArray(v)) return [];
    return v.flatMap((x) =>
      x && typeof x === "object" ? unknown(o.fields, x).map((n) => `${key}.${n}`) : [],
    );
  });

const examples = [
  ...readFileSync(new URL("../README.md", import.meta.url), "utf8").matchAll(
    /```yaml\n([^]*?)```/g,
  ),
]
  .map((m) => parse(m[1]) as Record<string, unknown>)
  .flatMap((c) => [c, ...((c.cards as Record<string, unknown>[] | undefined) ?? [])])
  .filter((c) => CARDS.some((x) => `custom:${x.info.type}` === c.type));

it("finds the examples in the README", () => expect(examples.length).toBeGreaterThan(15));

it.each(examples.map((c) => [c.type, c]))("README example of %s works", (type, config) => {
  const { info } = CARDS.find((x) => `custom:${x.info.type}` === type)!;
  expect(check(info.options, config as Record<string, unknown>)).toBeUndefined();
  expect(unknown(info.options, config as Record<string, unknown>)).toEqual([]);
});
