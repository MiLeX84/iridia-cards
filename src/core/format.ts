import type { Hass, HassEntity } from "./ha";
import { isUnavailable } from "./ha";

const NUMBER_LOCALE: Record<string, string | undefined> = {
  comma_decimal: "en-US",
  decimal_comma: "de",
  space_comma: "fr",
  quote_decimal: "de-CH",
  system: undefined,
};

export function numberLocale(hass?: Hass): string | undefined {
  const f = hass?.locale?.number_format ?? "language";
  return f in NUMBER_LOCALE ? NUMBER_LOCALE[f] : (hass?.locale?.language ?? hass?.language);
}

export function toNumber(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string" || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** Decimals that suit the size of a number when nobody chose any. */
export const autoDecimals = (n: number): number => {
  const a = Math.abs(n);
  return Number.isInteger(n) || a >= 100 ? 0 : a >= 1 ? 1 : 2;
};

export function formatNumber(hass: Hass | undefined, n: number, decimals?: number): string {
  const d = Math.max(0, Math.min(10, decimals ?? autoDecimals(n)));
  return new Intl.NumberFormat(numberLocale(hass), {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
    useGrouping: hass?.locale?.number_format !== "none",
  }).format(n);
}

export interface Value {
  text: string;
  unit: string;
  num?: number;
  available: boolean;
}

export interface ValueOptions {
  attribute?: string;
  decimals?: number;
  unit?: string;
}

const POWERS: Record<string, [kind: string, size: number]> = {
  W: ["power", 1],
  kW: ["power", 1e3],
  MW: ["power", 1e6],
  Wh: ["energy", 1],
  kWh: ["energy", 1e3],
  MWh: ["energy", 1e6],
  GWh: ["energy", 1e9],
};

/** What to multiply by to go from one unit of power or energy to another, else 1. */
export function unitFactor(from: unknown, to: unknown): number {
  const a = POWERS[String(from).trim()];
  const b = POWERS[String(to).trim()];
  return a && b && a[0] === b[0] ? a[1] / b[1] : 1;
}

/** An entity's state or attribute, ready to show, in the person's number format. */
export function readValue(hass: Hass | undefined, id?: string, o: ValueOptions = {}): Value {
  const e = id ? hass?.states[id] : undefined;
  if (!e || (!o.attribute && isUnavailable(e))) {
    const text = e && hass?.formatEntityState ? hass.formatEntityState(e) : "–";
    return { text, unit: "", available: false };
  }
  const raw = o.attribute ? e.attributes[o.attribute] : e.state;
  if (raw === undefined || raw === null) return { text: "–", unit: "", available: false };
  const native = (e.attributes.unit_of_measurement as string | undefined) ?? "";
  const factor = o.attribute ? 1 : unitFactor(native, o.unit);
  const read = toNumber(raw);
  const num = read === undefined ? undefined : read * factor;
  const unit =
    o.unit ??
    (o.attribute ? "" : ((e.attributes.unit_of_measurement as string | undefined) ?? "").trim());
  if (num === undefined) {
    const text = o.attribute ? String(raw) : formatState(hass, e);
    return { text, unit: o.unit ?? "", available: true };
  }
  // The sensor's own number of decimals suits only its own unit.
  const own = o.attribute || factor !== 1 ? undefined : nativeDecimals(hass, e);
  return { text: formatNumber(hass, num, o.decimals ?? own), unit, num, available: true };
}

/** Decimals that Home Assistant shows for this sensor (its display precision). */
function nativeDecimals(hass: Hass | undefined, e: HassEntity): number | undefined {
  const reg = hass?.entities?.[e.entity_id] as { display_precision?: number } | undefined;
  return reg?.display_precision ?? undefined;
}

const TIMESTAMP = /^\d{4}-\d\d-\d\dT/;

export function formatState(hass: Hass | undefined, e: HassEntity): string {
  if (e.attributes.device_class === "timestamp" || TIMESTAMP.test(e.state)) {
    const t = Date.parse(e.state);
    if (Number.isFinite(t)) return formatRelative(hass, t);
  }
  return hass?.formatEntityState?.(e) ?? titleCase(e.state);
}

export const titleCase = (s: string): string => {
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const lang = (hass?: Hass) => hass?.locale?.language ?? hass?.language;

const hour12 = (hass?: Hass): boolean | undefined =>
  ({ "12": true, "24": false })[hass?.locale?.time_format ?? ""];

export const formatTime = (hass: Hass | undefined, t: number | Date): string =>
  new Intl.DateTimeFormat(lang(hass), {
    hour: is12(hass) ? "numeric" : "2-digit",
    minute: "2-digit",
    hour12: hour12(hass),
  }).format(t);

const is12 = (hass?: Hass): boolean =>
  hour12(hass) ??
  new Intl.DateTimeFormat(lang(hass), { hour: "numeric" }).resolvedOptions().hour12 === true;

/** A time for an axis: "6 PM" or "18:00". */
export const formatHour = (hass: Hass | undefined, t: number): string =>
  is12(hass) && new Date(t).getMinutes() === 0
    ? new Intl.DateTimeFormat(lang(hass), { hour: "numeric", hour12: true }).format(t)
    : formatTime(hass, t);

export const formatDay = (
  hass: Hass | undefined,
  t: number | Date,
  o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
): string => new Intl.DateTimeFormat(lang(hass), o).format(t);

export function formatRelative(hass: Hass | undefined, t: number, now = Date.now()): string {
  const s = (t - now) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  const f = new Intl.RelativeTimeFormat(lang(hass), { numeric: "auto" });
  for (const [u, size] of units) if (Math.abs(s) >= size) return f.format(Math.round(s / size), u);
  return f.format(0, "minute");
}

/** Power as W or kW, whichever is easier to read. */
export function formatPower(hass: Hass | undefined, watts: number, decimals = 1): [string, string] {
  return Math.abs(watts) >= 1000
    ? [formatNumber(hass, watts / 1000, decimals), "kW"]
    : [formatNumber(hass, Math.round(watts), 0), "W"];
}
