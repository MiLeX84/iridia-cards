/**
 * Every card describes its options once, in a list. From that list come the
 * defaults, the visual editor, the checks and the tables in the documentation.
 */

import type { Hass } from "./ha";

export type Section = "content" | "power" | "house" | "show" | "look" | "behaviour";

export interface Option {
  name: string;
  label: string;
  help?: string;
  /** A Home Assistant selector, e.g. { boolean: {} }. */
  selector: Record<string, unknown>;
  default?: unknown;
  section?: Section;
  required?: boolean;
  /** Shown in the editor only when this is true. */
  when?(config: Record<string, unknown>): boolean;
  /** Left out of the editor, because it can only be written as YAML. */
  yaml?: boolean;
  /** For a list that may stay empty: what is then shown, so the editor can write it out. */
  fill?(hass: Hass, config: Record<string, unknown>): unknown[];
}

export type Options = readonly Option[];

export const flag = (name: string, label: string, on: boolean, help?: string): Option => ({
  name,
  label,
  help,
  selector: { boolean: {} },
  default: on,
  section: "show",
});

export const choice = (
  name: string,
  label: string,
  values: readonly (string | readonly [value: string, label: string])[],
  first: string,
  more: Partial<Option> = {},
): Option => ({
  name,
  label,
  default: first,
  selector: {
    select: {
      mode: "dropdown",
      options: values.map((v) =>
        typeof v === "string"
          ? { value: v, label: v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, " ") }
          : { value: v[0], label: v[1] },
      ),
    },
  },
  ...more,
});

export const number = (
  name: string,
  label: string,
  min: number,
  max: number,
  more: Partial<Option> & { step?: number; unit?: string } = {},
): Option => {
  const { step = 1, unit, ...rest } = more;
  return {
    name,
    label,
    selector: { number: { min, max, step, mode: "box", unit_of_measurement: unit } },
    ...rest,
  };
};

export const text = (name: string, label: string, more: Partial<Option> = {}): Option => ({
  name,
  label,
  selector: { text: {} },
  ...more,
});

export const icon = (name = "icon", label = "Icon"): Option => ({
  name,
  label,
  selector: { icon: {} },
});

export const colour = (name = "color", label = "Colour", help?: string): Option => ({
  name,
  label,
  help,
  selector: { ui_color: {} },
});

export const action = (name: string, label: string): Option => ({
  name,
  label,
  selector: { ui_action: {} },
  section: "behaviour",
});

export const entity = (
  name: string,
  label: string,
  domains?: readonly string[],
  more: Partial<Option> = {},
): Option => ({
  name,
  label,
  selector: { entity: domains ? { filter: [{ domain: domains }] } : {} },
  ...more,
});

/** A list of things with a small form each: entities, values, buttons, … */
export const list = (
  name: string,
  label: string,
  fields: Options,
  title: string,
  more: Partial<Option> & { subtitle?: string } = {},
): Option & { fields: Options } => {
  const { subtitle, ...rest } = more;
  return {
    name,
    label,
    fields,
    selector: {
      object: {
        multiple: true,
        label_field: title,
        description_field: subtitle,
        fields: Object.fromEntries(
          fields
            .filter((f) => !f.yaml && !("cards" in f.selector))
            .map((f) => [f.name, { label: f.label, required: f.required, selector: f.selector }]),
        ),
      },
    },
    ...rest,
  };
};

export const isList = (o: Option): o is Option & { fields: Options } => "fields" in o;

const same = (a: unknown, b: unknown): boolean =>
  a === b || (typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));

export const defaultsOf = (options: Options): Record<string, unknown> =>
  Object.fromEntries(
    options.filter((o) => o.default !== undefined).map((o) => [o.name, o.default]),
  );

/** The config with every default filled in. */
export function withDefaults<T extends Record<string, unknown>>(options: Options, config: T): T {
  const out: Record<string, unknown> = { ...defaultsOf(options) };
  for (const [k, v] of Object.entries(config)) if (v !== undefined && v !== null) out[k] = v;
  return out as T;
}

/** The config without options that are empty or on their default, so the YAML stays short. */
export function withoutDefaults(
  options: Options,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const def = defaultsOf(options);
  const empty = (v: unknown) => v === undefined || v === null || v === "";
  return Object.fromEntries(
    Object.entries(config).filter(([k, v]) => !empty(v) && !(k in def && same(v, def[k]))),
  );
}

/** Lists may hold plain entity ids as a short form: `- light.lamp`. */
export function items<T extends { entity?: string }>(value: unknown): T[] {
  if (value === undefined || value === null) return [];
  const list = Array.isArray(value) ? value : [value];
  return list
    .filter((v) => v !== null && v !== undefined)
    .map((v) => (typeof v === "string" ? { entity: v } : v) as T);
}

/** Plain ids in a list become small objects, which the form can show, and back again. */
export function expandLists(options: Options, config: Record<string, unknown>) {
  return mapLists(options, manyOf(options, config), (v, key, o) =>
    typeof v === "string" && key
      ? { [key]: v }
      : v && typeof v === "object"
        ? manyOf(o.fields, v as Record<string, unknown>)
        : v,
  );
}

/** A field that takes several also accepts one without a list, but the form only shows lists. */
function manyOf(options: Options, config: Record<string, unknown>): Record<string, unknown> {
  const out = { ...config };
  for (const o of options) {
    const [kind] = Object.values(o.selector) as ({ multiple?: boolean } | null)[];
    const v = out[o.name];
    if (
      kind?.multiple &&
      !isList(o) &&
      v !== undefined &&
      v !== null &&
      v !== "" &&
      !Array.isArray(v)
    )
      out[o.name] = [v];
  }
  return out;
}

export function shortenLists(options: Options, config: Record<string, unknown>) {
  return mapLists(options, config, (v, key, o) => {
    if (!key || typeof v !== "object" || v === null) return v;
    const kept = withoutDefaults(o.fields, v as Record<string, unknown>);
    const keys = Object.keys(kept);
    return keys.length === 1 && keys[0] === key ? kept[key] : kept;
  });
}

function mapLists(
  options: Options,
  config: Record<string, unknown>,
  each: (value: unknown, key: string, option: Option & { fields: Options }) => unknown,
): Record<string, unknown> {
  const out = { ...config };
  for (const o of options) {
    const v = out[o.name];
    if (!isList(o) || !Array.isArray(v)) continue;
    const key = o.fields.find((f) => ["entity", "area"].includes(f.name))?.name;
    out[o.name] = v.map((x) => each(x, key ?? "", o));
  }
  return out;
}

/** Problems in a config, in words that say what to do. */
export function check(options: Options, config: Record<string, unknown>): string | undefined {
  for (const o of options) {
    const v = config[o.name];
    if (v === undefined || v === null) {
      if (o.required) return `"${o.name}" is missing (${o.label.toLowerCase()}).`;
      continue;
    }
    const s = o.selector as { select?: { options: { value: string }[]; multiple?: boolean } };
    if (s.select && !s.select.multiple) {
      const allowed = s.select.options.map((x) => x.value);
      if (!allowed.includes(String(v)))
        return `"${o.name}: ${String(v)}" is not known. Use one of: ${allowed.join(", ")}.`;
    }
    if ("number" in s && !Number.isFinite(Number(v))) return `"${o.name}" must be a number.`;
    if ("boolean" in s && typeof v !== "boolean") return `"${o.name}" must be true or false.`;
  }
  return undefined;
}
