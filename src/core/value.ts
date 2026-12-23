import { formatDay, formatRelative, formatTime, readValue, toNumber, type Value } from "./format";
import type { Hass } from "./ha";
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
  old_after?: number;
  old_by?: string;
  rules?: Rule[];
}

export interface Shown extends Value {
  rule?: Rule;
  /** The second line. */
  note?: string;
  /** Not updated for longer than `old_after`. */
  old: boolean;
}

export const valueOptions: Options = [
  text("attribute", "Attribute", { help: "Shows an attribute instead of the state." }),
  text("unit", "Unit", {
    help: "A sensor in MWh, Wh, MW or W is converted to the kWh or kW chosen here.",
  }),
  number("decimals", "Decimals", 0, 5),
  choice(
    "format",
    "Date or time as",
    [
      ["auto", "Automatic"],
      ["time", "Time"],
      ["date", "Day"],
      ["datetime", "Day and time"],
      ["relative", "How long ago"],
    ],
    "auto",
  ),
  text("template", "Template", {
    selector: { template: {} },
    help: "Its result is shown instead of the state.",
  }),
  entity("second", "Second line: entity"),
  text("second_text", "Second line: text", {
    help: "{value} is the value, {name} an attribute of that name. May be a template.",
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
  [i.template, i.second_text].filter(isTemplate);

/** `{value}` becomes the value of an entity, `{name}` its attribute of that name. */
export function fillText(hass: Hass | undefined, text: string, id?: string): string {
  return text.replace(/\{(\w*)\}/g, (_m, key: string) => {
    if (!key || key === "value") {
      const v = readValue(hass, id);
      return v.unit ? `${v.text} ${v.unit}` : v.text;
    }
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
      const text = i.decimals === undefined ? v.text : undefined;
      const n = readValue({ ...hass, states: { t: fake } }, "t", i);
      v = { ...n, text: text ?? n.text, unit: i.unit ?? "" };
    }
  } else v = readValue(hass, i.entity, i);
  if (i.format && i.format !== "auto" && v.available) {
    const text = asDate(hass, String(raw), i.format);
    if (text) v = { text, unit: "", available: true };
  }
  const rule = matchRule(i.rules, v.num ?? raw);
  const read = i.old_by ? e?.attributes[i.old_by] : e?.last_updated;
  const age = now - Date.parse(String(read));
  const old = i.old_after !== undefined && age > i.old_after * 3600_000;
  let note: string | undefined;
  if (old) note = `Updated ${formatRelative(hass, now - age, now)}`;
  else if (rule?.note) note = rule.note;
  else if (isTemplate(i.second_text)) note = rendered[i.second_text];
  else if (i.second || i.second_text)
    note = fillText(hass, i.second_text ?? "{value}", i.second ?? i.entity);
  return { ...v, rule, note, old };
}
