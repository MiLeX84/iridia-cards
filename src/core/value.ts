import {
  currencyOf,
  formatDay,
  formatRelative,
  formatTime,
  judged,
  readValue,
  toNumber,
  withUnit,
  type Value,
} from "./format";
import { domainOf, type Hass } from "./ha";
import { choice, entity, list, number, text, type Options } from "./options";
import { matchRule, ruleOptions, type Rule } from "./tone";

/** How one value is read and written, the same in every card that shows values. */
export interface ValueItem {
  entity?: string;
  attribute?: string;
  unit?: string;
  decimals?: number;
  format?: "auto" | "time" | "date" | "datetime" | "relative";
  template?: string;
  second?: string;
  second_text?: string;
  second_attribute?: string;
  second_unit?: string;
  second_decimals?: number;
  second_format?: ValueItem["format"];
  second_rules?: Rule[];
  /** May be a template. */
  icon?: string;
  color?: string;
  turn?: string;
  turn_by?: number;
  old_after?: number;
  old_by?: string;
  rules?: Rule[];
}

export interface Shown extends Value {
  rule?: Rule;
  /** The second line, and the colour that a rule gives it. */
  note?: string;
  noteColor?: string;
  /** After the rules and templates. */
  icon?: string;
  color?: string;
  /** Degrees, clockwise. */
  turn?: number;
  /** Not updated for longer than `old_after`. */
  old: boolean;
}

export const formatOption = (name: string, label: string) =>
  choice(
    name,
    label,
    [
      ["auto", "Automatic"],
      ["time", "Time"],
      ["date", "Day"],
      ["datetime", "Day and time"],
      ["relative", "How long ago"],
    ],
    "auto",
  );

export const valueOptions: Options = [
  text("attribute", "Attribute", { help: "Shows an attribute instead of the state." }),
  text("unit", "Unit", {
    help: "Energy and power are converted to the unit chosen here. MWh is shown as kWh unless you choose MWh.",
  }),
  number("decimals", "Decimals", 0, 5),
  formatOption("format", "Date or time as"),
  text("template", "Template", {
    selector: { template: {} },
    help: "Its result is shown instead of the state.",
  }),
  entity("second", "Second line: entity"),
  text("second_text", "Second line: text", {
    help: "{value} is the value, {name} an attribute of that name. May be a template.",
  }),
  text("second_attribute", "Second line: attribute"),
  text("second_unit", "Second line: unit"),
  number("second_decimals", "Second line: decimals", 0, 5),
  formatOption("second_format", "Second line: date or time as"),
  list("second_rules", "Second line: colour rules", ruleOptions, "color", { subtitle: "label" }),
  entity("turn", "Icon turns with", undefined, {
    help: "Something in degrees or compass letters, such as the wind direction. For a weather entity: its wind.",
  }),
  number("turn_by", "Turn further by", -360, 360, {
    unit: "°",
    help: "180 makes an arrow point to where the wind goes.",
  }),
  number("old_after", "Mark as old after", 0, 8760, { unit: "h", step: 0.5 }),
  text("old_by", "Attribute with the time of the reading", { help: "Empty: the last update." }),
  list("rules", "Colour rules", ruleOptions, "color", {
    subtitle: "label",
    help: "Colours by value. The last rule that fits wins.",
  }),
];

export const isTemplate = (s: unknown): s is string => typeof s === "string" && /\{\{|\{%/.test(s);

/** The templates that an item needs. */
export const templatesOf = (i: ValueItem): string[] =>
  [i.template, i.second_text, i.icon, i.color].filter(isTemplate);

/** The entities that an item shows. */
export const entitiesOf = (i: ValueItem): (string | undefined)[] => [i.entity, i.second, i.turn];

/** `{value}` becomes the value of an entity, `{name}` its attribute of that name. */
export function fillText(
  hass: Hass | undefined,
  text: string,
  id?: string,
  value = () => withUnit(readValue(hass, id)),
): string {
  return text.replace(/\{(\w*)\}/g, (_m, key: string) => {
    if (!key || key === "value") return value();
    const a = id ? hass?.states[id]?.attributes[key] : undefined;
    return Array.isArray(a) ? a.join(", ") : String(a ?? "–");
  });
}

/** Dates as Home Assistant writes them: ISO, "2026-01-31 07:00:00" or "07:00:00". */
function parseDate(raw: string): number {
  const clock = /^(\d\d):(\d\d)(:\d\d)?$/.exec(raw);
  if (clock) return new Date().setHours(Number(clock[1]), Number(clock[2]), 0, 0);
  // Without a time zone it is local time, also when there is only a day.
  return Date.parse(/^\d{4}-\d\d-\d\d$/.test(raw) ? `${raw}T00:00` : raw.replace(" ", "T"));
}

function asDate(hass: Hass | undefined, raw: string, format: ValueItem["format"]) {
  const t = parseDate(raw);
  if (!Number.isFinite(t)) return undefined;
  if (format === "relative") return formatRelative(hass, t);
  if (format === "time") return formatTime(hass, t);
  return format === "date" ? formatDay(hass, t) : `${formatDay(hass, t)}, ${formatTime(hass, t)}`;
}

const COMPASS = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");

/** The angle of an icon that turns with an entity, in degrees. */
function angle(hass: Hass | undefined, i: ValueItem): number | undefined {
  const e = i.turn ? hass?.states[i.turn] : undefined;
  if (!e) return undefined;
  const raw = domainOf(e.entity_id) === "weather" ? e.attributes.wind_bearing : e.state;
  const letters = COMPASS.indexOf(String(raw).toUpperCase());
  const deg = toNumber(raw) ?? (letters < 0 ? undefined : letters * 22.5);
  return deg === undefined ? undefined : (deg + (i.turn_by ?? 0) + 720) % 360;
}

/** The second line, when it is not a template. */
function second(hass: Hass | undefined, i: ValueItem) {
  const id = i.second ?? i.entity;
  const v = showValue(hass, {
    entity: id,
    attribute: i.second_attribute,
    unit: i.second_unit,
    decimals: i.second_decimals,
    format: i.second_format,
    rules: i.second_rules,
  });
  const text = i.second_text ?? "{value}";
  // Words of a rule take the place of {value}, or of the whole line when it has none.
  const words = v.rule?.label;
  const note =
    words !== undefined && !/\{(value)?\}/.test(text)
      ? words
      : fillText(hass, text, id, () => words ?? withUnit(v));
  return { note, rule: v.rule };
}

/** Everything a card shows of a value. `rendered` holds the results of the templates. */
export function showValue(
  hass: Hass | undefined,
  i: ValueItem,
  rendered: Record<string, string> = {},
  now = Date.now(),
): Shown {
  const e = i.entity ? hass?.states[i.entity] : undefined;
  let raw: unknown = i.attribute ? e?.attributes[i.attribute] : e?.state;
  let v: Value;
  if (i.template) {
    raw = isTemplate(i.template) ? (rendered[i.template] ?? "") : i.template;
    v = { text: String(raw) || "–", unit: i.unit ?? "", available: raw !== "" };
    const num = toNumber(raw);
    if (num !== undefined) {
      const fake = { entity_id: "", state: String(raw), attributes: {} } as never;
      // A template rounds by itself, so its text stays as it is unless decimals were chosen.
      const own = i.decimals === undefined && !currencyOf(i.unit ?? "");
      const n = readValue({ ...hass, states: { t: fake } }, "t", { ...i, attribute: undefined });
      v = own ? { ...n, text: v.text } : n;
    }
  } else v = readValue(hass, i.entity, i);
  if (i.format && i.format !== "auto" && v.available) {
    const text = asDate(hass, String(raw), i.format);
    if (text) v = { text, unit: "", available: true };
  }
  const rule = matchRule(i.rules, judged(v, raw));
  const read = i.old_by ? e?.attributes[i.old_by] : e?.last_updated;
  const age = now - Date.parse(String(read));
  const old = i.old_after !== undefined && age > i.old_after * 3600_000;
  const fill = (s?: string) => (isTemplate(s) ? rendered[s]?.trim() || undefined : s);
  let note: string | undefined;
  let noteColor: string | undefined;
  if (old) note = `Updated ${formatRelative(hass, now - age, now)}`;
  else if (rule?.note) note = rule.note;
  else if (isTemplate(i.second_text)) note = rendered[i.second_text];
  else if (i.second || i.second_text || i.second_attribute || i.second_rules) {
    const s = second(hass, i);
    note = s.note;
    noteColor = s.rule?.color;
  }
  return {
    ...v,
    rule,
    note,
    noteColor,
    old,
    icon: rule?.icon ?? fill(i.icon),
    color: rule?.color ?? fill(i.color),
    turn: angle(hass, i),
  };
}
