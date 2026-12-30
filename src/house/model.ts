/**
 * The house as plain numbers in metres, without any drawing.
 * x runs along the ridge, y goes up and z points to the front.
 */

import type { Pin } from "./custom";

export type Wall = "front" | "back" | "left" | "right";
export const WALLS: readonly Wall[] = ["front", "back", "left", "right"];

export type OpeningKind = "window" | "door" | "glass_door" | "bay";
export type ThingKind = "battery" | "heat_pump" | "charger" | "gateway" | "car" | "box" | "tank";
export const THINGS: readonly ThingKind[] = [
  "battery",
  "heat_pump",
  "charger",
  "gateway",
  "car",
  "box",
  "tank",
];

export interface Opening {
  wall: Wall;
  kind: OpeningKind;
  /** From the left corner of the wall to the middle, seen from outside. */
  at: number;
  width: number;
  height: number;
  /** Height of the lower edge above the ground. */
  sill: number;
  panes: number;
  /** How far a bay stands out. */
  out: number;
  /** Lights: the window glows when one is on. */
  light?: string | string[];
}

export interface PanelRow {
  side: Wall;
  count: number;
  lying: boolean;
}

export interface Thing {
  kind: ThingKind;
  wall: Wall;
  at: number;
  /** From the wall. For a gateway and a charger: its height on the wall. */
  away: number;
  /** For cables that begin or end here. */
  name?: string;
  /** Its power or state: moves the fan, the light in the battery or the lamp of a box. */
  entity?: string;
  invert?: boolean;
  /** 0 to 100, as a bar on its front. */
  level?: string;
  color?: string;
  lamp_color?: string;
  /** Written on the front of a box or a tank. */
  text?: string;
  /** Size of a box or a tank, and its height above the ground. */
  width: number;
  height: number;
  deep: number;
  up: number;
}

/** What the person writes. */
export interface HouseConfig {
  length: number;
  depth: number;
  wall_height: number;
  roof_pitch: number;
  openings?: Partial<Opening>[];
  panels?: Partial<PanelRow>[];
  equipment?: Partial<Thing>[];
}

/** Which things there are sensors for. */
export interface Has {
  solar: boolean;
  grid: boolean;
  battery: boolean;
  car: boolean;
  /** False: a charger without a car next to it. */
  showCar?: boolean;
  heatPump: boolean;
}

export interface House {
  length: number;
  depth: number;
  wall: number;
  /** In radians. */
  pitch: number;
  /** Height of the ridge. */
  ridge: number;
  openings: Opening[];
  panels: PanelRow[];
  things: Thing[];
}

/** Which wall the camera sees on its left and which on its right. */
export const VIEWS = {
  front_right: ["front", "right"],
  front_left: ["left", "front"],
  back_right: ["right", "back"],
  back_left: ["back", "left"],
} as const satisfies Record<string, readonly [Wall, Wall]>;
export type View = keyof typeof VIEWS;

export const wallLength = (h: { length: number; depth: number }, w: Wall): number =>
  w === "front" || w === "back" ? h.length : h.depth;

/** From left to right when somebody walks around the house and looks at it. */
const AROUND: readonly Wall[] = ["front", "right", "back", "left"];

/** The shortest way around the house from a place on one wall to a place on another. */
export function wallsBetween(
  h: { length: number; depth: number },
  from: Wall,
  a: number,
  to: Wall,
  b: number,
): { ahead: boolean; walls: Wall[] } {
  const go = (step: 1 | -1) => {
    const walls = [from];
    let i = AROUND.indexOf(from);
    let far = step > 0 ? wallLength(h, from) - a : a;
    while (AROUND[i] !== to) {
      i = (i + step + 4) % 4;
      walls.push(AROUND[i]);
      if (AROUND[i] !== to) far += wallLength(h, AROUND[i]);
    }
    return { walls, far: far + (step > 0 ? b : wallLength(h, to) - b) };
  };
  const right = go(1);
  const left = go(-1);
  const ahead = right.far <= left.far;
  return { ahead, walls: (ahead ? right : left).walls };
}

const clamp = (n: unknown, lo: number, hi: number, or: number): number => {
  const v = Number(n);
  return n === undefined || n === null || !Number.isFinite(v) ? or : Math.min(hi, Math.max(lo, v));
};

const SIZES: Record<OpeningKind, [width: number, height: number, sill: number]> = {
  window: [1.2, 1.2, 0.9],
  door: [0.95, 2.1, 0],
  glass_door: [1.7, 2.1, 0],
  bay: [3, 2.3, 0],
};

const isWall = (w: unknown): w is Wall => WALLS.includes(w as Wall);

/** Windows and a door for a house that has none described. */
export function autoOpenings(length: number, depth: number, wall: number): Partial<Opening>[] {
  const floors = Math.max(1, Math.round(wall / 2.6));
  const out: Partial<Opening>[] = [];
  for (const side of WALLS) {
    const long = side === "front" || side === "back";
    const len = long ? length : depth;
    const n = Math.max(1, Math.floor(len / (long ? 2.6 : 4.2)));
    const door = side === "front" ? Math.floor(n / 2) : side === "back" ? 0 : -1;
    for (let f = 0; f < floors; f++)
      for (let i = 0; i < n; i++) {
        const at = (len / n) * (i + 0.5);
        if (f === 0 && i === door)
          out.push({ wall: side, kind: side === "front" ? "door" : "glass_door", at, panes: 2 });
        else out.push({ wall: side, kind: "window", at, sill: f * 2.6 + 0.9, panes: 2 });
      }
  }
  return out;
}

/** The house with everything filled in and inside sensible limits. */
export function buildHouse(c: HouseConfig, has: Has, view: View): House {
  const length = clamp(c.length, 4, 40, 11);
  const depth = clamp(c.depth, 3, 25, 7.5);
  const wall = clamp(c.wall_height, 2, 12, 2.6);
  const pitch = (clamp(c.roof_pitch, 5, 65, 38) * Math.PI) / 180;
  const box = { length, depth };
  const seen = VIEWS[view];
  const longSide = seen.find((w) => w === "front" || w === "back")!;
  const gable = seen.find((w) => w === "left" || w === "right")!;

  const openings = (c.openings?.length ? c.openings : autoOpenings(length, depth, wall)).map(
    (o): Opening => {
      const side = isWall(o.wall) ? o.wall : "front";
      const kind = o.kind && o.kind in SIZES ? o.kind : "window";
      const [w, h, s] = SIZES[kind];
      const len = wallLength(box, side);
      const width = clamp(o.width, 0.2, len, Math.min(w, len));
      const sill = clamp(o.sill, 0, wall - 0.3, Math.min(s, wall - 0.5));
      return {
        wall: side,
        kind,
        width,
        sill,
        height: clamp(o.height, 0.2, wall - sill, Math.min(h, wall - sill)),
        at: clamp(o.at, width / 2, len - width / 2, len / 2),
        panes: Math.round(clamp(o.panes, 1, 8, kind === "glass_door" ? 2 : 1)),
        out: clamp(o.out, 0.05, 3, 0.3),
        light: o.light,
      };
    },
  );

  const perRow = Math.max(1, Math.floor((length - 0.8) / 1.15));
  const panels = (
    c.panels?.length
      ? c.panels
      : has.solar
        ? [
            { side: longSide, count: perRow },
            { side: longSide, count: perRow },
          ]
        : []
  ).map((p): PanelRow => ({
    side: p.side === "back" ? "back" : "front",
    count: Math.round(clamp(p.count, 1, 60, 8)),
    lying: p.lying === true,
  }));

  const things = (c.equipment ?? [])
    .filter((t) => THINGS.includes(t.kind!) && (t.kind !== "car" || has.showCar !== false))
    .map((t) => {
      const side = isWall(t.wall) ? t.wall : gable;
      return thing(box, t.kind!, side, t);
    });
  const add = (on: boolean, kind: ThingKind, share: number) => {
    if (on && !things.some((t) => t.kind === kind))
      things.push(thing(box, kind, gable, { at: wallLength(box, gable) * share }));
  };
  // Seen from outside, the corner next to the long side in view is where the camera is nearest.
  const near = seen[1] === gable;
  const at = (share: number) => (near ? share : 1 - share);
  add(has.battery, "battery", at(0.2));
  add(has.heatPump, "heat_pump", at(0.42));
  add(has.car, "charger", at(0.8));
  add(has.car && has.showCar !== false, "car", at(0.72));
  add(has.grid, "gateway", at(0.62));

  return {
    length,
    depth,
    wall,
    pitch,
    ridge: wall + (Math.tan(pitch) * depth) / 2,
    openings,
    panels,
    things,
  };
}

function thing(
  box: { length: number; depth: number },
  kind: ThingKind,
  wall: Wall,
  t: Partial<Thing>,
): Thing {
  const len = wallLength(box, wall);
  const own = kind === "box" || kind === "tank";
  const free = kind === "car" || own;
  const usual = { car: 2.6, gateway: 1.35, charger: 1 } as Partial<Record<ThingKind, number>>;
  return {
    kind,
    wall,
    at: clamp(t.at, free ? -15 : 0.3, free ? len + 15 : len - 0.3, len / 2),
    away: clamp(t.away, 0, 25, usual[kind] ?? 0),
    name: t.name,
    entity: t.entity,
    invert: t.invert === true,
    level: t.level,
    color: t.color,
    lamp_color: t.lamp_color,
    text: t.text,
    width: clamp(t.width, 0.1, 15, kind === "heat_pump" ? 1 : kind === "battery" ? 0.84 : 0.6),
    height: clamp(t.height, 0.1, 12, kind === "tank" ? 1.6 : 0.8),
    deep: clamp(t.deep, 0.05, 15, kind === "tank" ? clamp(t.width, 0.1, 15, 0.6) : 0.35),
    up: clamp(t.up, 0, 12, 0),
  };
}

/** Where every panel sits on its roof side: x from the left, y up the slope, both in metres. */
export function layPanels(
  rows: PanelRow[],
  width: number,
  slope: number,
): { x: number; y: number; w: number; h: number }[] {
  if (!rows.length) return [];
  const GAP = 0.03;
  const size = (r: PanelRow) => (r.lying ? [1.72, 1.13] : [1.13, 1.72]);
  const wide = Math.max(...rows.map((r) => r.count * (size(r)[0] + GAP)));
  const high = rows.reduce((t, r) => t + size(r)[1] + GAP, 0);
  // Panels come in many sizes; these shrink until they fit.
  const k = Math.min(1, (width - 0.3) / wide, (slope - 0.35) / high);
  let y = (slope - high * k) / 2;
  return rows.flatMap((r) => {
    const [w, h] = size(r).map((n) => n * k);
    const step = w + GAP * k;
    const x0 = (width - step * r.count) / 2;
    const row = Array.from({ length: r.count }, (_, i) => ({ x: x0 + i * step, y, w, h }));
    y += h + GAP * k;
    return row;
  });
}

/** A free part of a wall that can carry a value: its lower left corner and its size. */
export interface Sign {
  wall: Wall;
  x: number;
  y: number;
  w: number;
  h: number;
}
export type SignKind = "home" | "battery" | "grid" | "car";
const AUTO: readonly string[] = ["home", "battery", "grid", "car"] satisfies SignKind[];
type Rect = [x0: number, x1: number, y0: number, y1: number];

/** How wide a value is for its height. */
const SHAPE = 1.65;

/** Free places on the walls for the values, as large and as near to their things as possible. */
export function placeSigns(
  house: House,
  view: View,
  pins: readonly Pin[] = [],
  leave: readonly string[] = [],
): Record<string, Sign> {
  const { length: L, depth: D, wall: W, pitch } = house;
  const seen = VIEWS[view];
  const long = seen.find((w) => w === "front" || w === "back")!;
  const taken: Record<Wall, Rect[]> = { front: [], back: [], left: [], right: [] };
  for (const o of house.openings) {
    // A bay is a wall of its own, too narrow to write on.
    const m = 0.14;
    taken[o.wall].push([
      o.at - o.width / 2 - m,
      o.at + o.width / 2 + m,
      o.sill - m,
      o.sill + o.height + m,
    ]);
  }
  const out: Record<string, Sign> = {};
  // What has a fixed place goes first; the others find room around it.
  for (const p of pins) {
    if (!isWall(p.on)) continue;
    const len = wallLength(house, p.on);
    const h = clamp(p.size, 0.2, 5, 0.7);
    const w = h * SHAPE;
    const x = clamp(p.at, w / 2, Math.max(w / 2, len - w / 2), len / 2) - w / 2;
    const y = clamp(p.up, 0, house.ridge, 1);
    out[p.key] = { wall: p.on, x, y, w, h };
    taken[p.on].push([x - 0.1, x + w + 0.1, y, y + h]);
  }
  for (const t of house.things)
    if ((t.kind === "box" || t.kind === "tank") && t.away < 3)
      taken[t.wall].push([t.at - t.width / 2, t.at + t.width / 2, t.up, t.up + t.height]);
  const fixed = [...leave, ...pins.map((p) => p.key)].filter((k) => AUTO.includes(k));
  const thing = (kind: ThingKind) => house.things.find((t) => t.kind === kind);
  const battery = thing("battery");
  const gateway = thing("gateway");
  const charger = thing("charger");
  const pump = thing("heat_pump");
  if (battery) {
    taken[battery.wall].push([battery.at - 0.47, battery.at + 0.47, 0, 1.7]);
    if (house.panels.length)
      taken[battery.wall].push([battery.at - 0.12, battery.at + 0.12, 1.6, 99]);
  }
  if (pump) taken[pump.wall].push([pump.at - 0.55, pump.at + 0.55, 0, 1.05]);
  if (gateway) {
    taken[gateway.wall].push([gateway.at - 0.3, gateway.at + 0.3, 0, gateway.away + 0.42]);
    if (battery?.wall === gateway.wall) {
      const y = Math.min(1.42, gateway.away);
      const [a, b] = [battery.at, gateway.at].sort((p, q) => p - q);
      taken[gateway.wall].push([a, b, y - 0.1, y + 0.1]);
    }
  }
  if (charger)
    taken[charger.wall].push([charger.at - 0.25, charger.at + 0.25, 0, charger.away + 0.3]);

  /** How high the wall can be seen: up to the gutter, or to the roof on a gable. */
  const top = (w: Wall, x: number) =>
    w === "front" || w === "back"
      ? W - 0.32 * Math.tan(pitch) - 0.09
      : W + Math.tan(pitch) * Math.min(x, D - x) - 0.12;
  const find = (wall: Wall, h: number, near: [number, number], reach: number, shape = SHAPE) => {
    const w = h * shape;
    const len = wallLength(house, wall);
    let best: Sign | undefined;
    let least = reach;
    for (let x = 0.12; x + w <= len - 0.12; x += 0.08)
      for (let y = 0.24; y + h <= Math.min(top(wall, x), top(wall, x + w)); y += 0.08) {
        if (taken[wall].some(([a, b, c, d]) => x < b && x + w > a && y < d && y + h > c)) continue;
        const far = Math.hypot(x + w / 2 - near[0], y + h / 2 - near[1]);
        if (far < least) {
          least = far;
          best = { wall, x, y, w, h };
        }
      }
    return best;
  };
  const wish = (t: Thing, y: number, max: number, reach = 2.8) => ({
    wall: t.wall,
    near: [t.at, y] as [number, number],
    max,
    reach,
  });
  /** The signs of one group get the same size. */
  const place = (all: [SignKind, ReturnType<typeof wish>][]) => {
    const group = all.filter(([kind]) => !fixed.includes(kind));
    if (!group.length) return;
    for (let h = Math.min(...group.map(([, g]) => g.max)); h >= 0.4; h -= 0.05) {
      const found: [SignKind, Sign][] = [];
      for (const [kind, g] of group) {
        const at = find(g.wall, h, g.near, g.reach, kind === "car" ? 2.2 : SHAPE);
        if (!at) break;
        found.push([kind, at]);
        taken[at.wall].push([at.x - 0.1, at.x + at.w + 0.1, at.y, at.y + at.h]);
      }
      if (found.length === group.length) {
        for (const [kind, at] of found) out[kind] = at;
        return;
      }
      for (const [, at] of found) taken[at.wall].pop();
    }
    // Not all of them fit: each for itself.
    if (group.length > 1) for (const one of group) place([one]);
  };
  place([
    ...(battery ? [["battery", wish(battery, 2.3, 1.5)] as [SignKind, never]] : []),
    ...(gateway ? [["grid", wish(gateway, gateway.away + 1, 1.5)] as [SignKind, never]] : []),
  ]);
  if (charger) place([["car", wish(charger, charger.away + 0.7, 0.9, 1.1)]]);
  place([
    ["home", { wall: long, near: [L * 0.55, Math.min(W, 2.6) / 2], max: 1.45, reach: L / 2 }],
  ]);
  return out;
}

const AWAY =
  /^(off|no|false|not_home|away|unavailable|unknown|idle)$|disconnect|unplug|not.?(plugged|connected)/i;
/** Whether a state such as "EV Connected", "on" or "home" means that the car is there. */
export const carIsHere = (state: string | undefined): boolean =>
  state === undefined || !AWAY.test(state.trim());

export type Sky = "clear" | "cloudy" | "rain" | "snow";
export function skyOf(weather: string | undefined): Sky {
  const w = weather ?? "";
  if (/snow|hail/.test(w)) return "snow";
  if (/rain|pour|lightning/.test(w)) return "rain";
  return /^cloudy|fog/.test(w) ? "cloudy" : "clear";
}

/** The weather outside: its name in Home Assistant, how the sky is, and how much falls, 0 to 1. */
export interface Outside {
  state?: string;
  sky: Sky;
  amount: number;
}

/**
 * `gauge`: what a rain sensor in the garden says, if there is one that works. It knows better
 * than a weather service whether it rains here: a rate, or on and off. Snow it hardly feels,
 * so for snow the service still counts.
 */
export function outside(
  weather: string | undefined,
  gauge?: { state: string; unit?: string },
): Outside {
  const sky = skyOf(weather);
  const plain = { state: weather, sky, amount: /pour/.test(weather ?? "") ? 1 : 0.6 };
  if (!gauge || sky === "snow") return plain;
  const inch = /^in/i.test(gauge.unit ?? "");
  const rate = /^(on|off)$/.test(gauge.state)
    ? undefined
    : parseFloat(gauge.state) * (inch ? 25.4 : 1);
  if (Number.isNaN(rate)) return plain;
  if (rate === undefined ? gauge.state === "on" : rate > 0) {
    // From a drizzle to a downpour, about 8 mm an hour
    const amount = rate === undefined ? 0.6 : Math.min(1, 0.25 + 0.75 * Math.sqrt(rate / 8));
    return {
      state: sky === "rain" ? weather : amount === 1 ? "pouring" : "rainy",
      sky: "rain",
      amount,
    };
  }
  if (sky !== "rain") return { ...plain, amount: 0 };
  return { state: /lightning/.test(weather!) ? "lightning" : "cloudy", sky: "cloudy", amount: 0 };
}
