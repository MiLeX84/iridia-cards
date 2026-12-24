/** What a person can set up without code: values, cables, things and the line about what goes on. */
import type { Way } from "./story";

export type Kind = "solar" | "grid" | "battery" | "home" | "car";
export const KINDS: readonly Kind[] = ["solar", "battery", "grid", "home", "car"];

export type Place =
  "auto" | "none" | "front" | "back" | "left" | "right" | "roof_front" | "roof_back";

/** Changes one of the five usual values, or adds one. */
export interface ValueConfig {
  value?: Kind | "own";
  entity?: string;
  invert?: boolean;
  name?: string;
  icon?: string;
  color?: string;
  color_below?: string;
  text?: string;
  second?: string;
  unit?: string;
  decimals?: number;
  above?: string;
  below?: string;
  arrow_above?: string;
  arrow_below?: string;
  idle?: string;
  idle_below?: number;
  label?: boolean;
  on?: Place;
  at?: number;
  up?: number;
  size?: number;
  tap_action?: unknown;
  hold_action?: unknown;
}

export interface CableConfig {
  entity?: string;
  invert?: boolean;
  from?: string;
  from_wall?: string;
  from_at?: number;
  from_up?: number;
  to?: string;
  to_wall?: string;
  to_at?: number;
  to_up?: number;
  route?: "auto" | "ground";
  color?: string;
  color_below?: string;
  idle_below?: number;
}

export interface StatusRule {
  when?: string | string[];
  entity?: string;
  state?: string;
  above?: number;
  below?: number;
  text?: string;
  color?: string;
}

/** A value that has its own fixed place on the house. */
export interface Pin {
  key: string;
  on: Exclude<Place, "auto" | "none">;
  at?: number;
  up?: number;
  size?: number;
}

/** `none` leaves something out that would show by itself. */
export const isNone = (s: unknown): boolean => typeof s === "string" && s.trim() === "none";

const SLOT = /\{([\w.]+)\}/g;

/** `{word}` becomes what `read` knows for it; an unknown one stays, so a typing error shows. */
export const fill = (text: string, read: (key: string) => string | undefined): string =>
  text.replace(SLOT, (all, key: string) => read(key) ?? all);

/** The entities that a text shows, such as `{sensor.pool}`. */
export const entitiesIn = (text: unknown): string[] =>
  typeof text === "string" && !/\{\{|\{%/.test(text)
    ? [...text.matchAll(SLOT)].map((m) => m[1]).filter((k) => k.includes("."))
    : [];

export const keyOf = (v: ValueConfig, i: number): string =>
  v.value && v.value !== "own" ? v.value : `own${i}`;

/** The way for a number, with the person's own words and arrows. */
export function ownWay(v: ValueConfig, n: number, limit: number, usual?: Way): Way | undefined {
  if (Math.abs(n) < limit || n === 0) return usual && !usual.arrow ? usual : undefined;
  const word = (n > 0 ? v.above : v.below) ?? usual?.word;
  const arrow = (n > 0 ? v.arrow_above : v.arrow_below) ?? usual?.arrow;
  if (!word || isNone(word)) return undefined;
  return { word, arrow: isNone(arrow) ? undefined : (arrow as Way["arrow"]) };
}

export interface Facts {
  grid: number;
  battery: number;
  car: number;
  solar: number;
  least: number;
  level?: number;
  plugged: boolean;
  heatPump: boolean;
  night: boolean;
}

export const SITUATIONS = [
  ["importing", "Importing"],
  ["exporting", "Exporting"],
  ["grid_idle", "Grid idle"],
  ["charging", "Battery charging"],
  ["discharging", "Battery discharging"],
  ["battery_idle", "Battery idle"],
  ["battery_full", "Battery full"],
  ["car_charging", "Car charging"],
  ["car_giving", "Car giving power"],
  ["car_plugged", "Car plugged in"],
  ["solar", "Solar gives power"],
  ["no_solar", "No solar power"],
  ["heat_pump", "Heat pump runs"],
  ["night", "Night"],
  ["day", "Day"],
] as const;

/** All that is true right now. */
export function situations(f: Facts): Set<string> {
  const { least } = f;
  const all: Record<(typeof SITUATIONS)[number][0], boolean> = {
    importing: f.grid >= least,
    exporting: f.grid <= -least,
    grid_idle: Math.abs(f.grid) < least,
    charging: f.battery <= -least,
    discharging: f.battery >= least,
    battery_idle: Math.abs(f.battery) < least,
    battery_full: (f.level ?? 0) >= 99,
    car_charging: f.car >= least,
    car_giving: f.car <= -least,
    car_plugged: f.plugged,
    solar: f.solar >= least,
    no_solar: f.solar < least,
    heat_pump: f.heatPump,
    night: f.night,
    day: !f.night,
  };
  return new Set(Object.entries(all).flatMap(([k, on]) => (on ? [k] : [])));
}

/** The first rule that fits. Everything in a rule must be true; an empty rule always fits. */
export const ruleFor = (
  rules: StatusRule[],
  now: Set<string>,
  state: (id: string) => string | undefined,
): StatusRule | undefined =>
  rules.find((r) => {
    if (!r.text) return false;
    if (![r.when ?? []].flat().every((w) => now.has(w))) return false;
    if (!r.entity) return true;
    const s = state(r.entity);
    if (s === undefined) return false;
    if (r.state !== undefined && r.state !== "" && String(r.state) !== s) return false;
    const n = Number(s);
    if (r.above !== undefined && !(n > r.above)) return false;
    return r.below === undefined || n < r.below;
  });
