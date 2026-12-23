/**
 * The house as plain numbers in metres, without any drawing.
 * x runs along the ridge, y goes up and z points to the front.
 */

export type Wall = "front" | "back" | "left" | "right";
export const WALLS: readonly Wall[] = ["front", "back", "left", "right"];

export type OpeningKind = "window" | "door" | "glass_door" | "bay";
export type ThingKind = "battery" | "heat_pump" | "charger" | "gateway" | "car";
const THINGS: readonly unknown[] = ["battery", "heat_pump", "charger", "gateway", "car"];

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
    .filter((t) => THINGS.includes(t.kind) && (t.kind !== "car" || has.showCar !== false))
    .map((t) => {
      const side = isWall(t.wall) ? t.wall : gable;
      return thing(box, t.kind!, side, t.at, t.away);
    });
  const add = (on: boolean, kind: ThingKind, share: number) => {
    if (on && !things.some((t) => t.kind === kind))
      things.push(thing(box, kind, gable, wallLength(box, gable) * share, undefined));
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
  at: unknown,
  away: unknown,
): Thing {
  const len = wallLength(box, wall);
  const free = kind === "car";
  const usual = { car: 2.6, gateway: 1.35, charger: 1.3 } as Partial<Record<ThingKind, number>>;
  return {
    kind,
    wall,
    at: clamp(at, free ? -15 : 0.3, free ? len + 15 : len - 0.3, len / 2),
    away: clamp(away, 0, 25, usual[kind] ?? 0),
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
