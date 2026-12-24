/**
 * Draws a house in 3D. Built into a file of its own (iridia-house.js), which only loads
 * when a page has this card, because the 3D library is large.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ColorManagement,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  BackSide,
  CurvePath,
  LineCurve3,
  QuadraticBezierCurve3,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  ShadowMaterial,
  SRGBColorSpace,
  SphereGeometry,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { Quads, Solids, type P3 } from "./builder";
import { buildCar, CAR_LENGTH } from "./car";
import { buildCharger, CHARGER } from "./charger";
import { buildGateway, GATEWAY } from "./gateway";
import {
  layPanels,
  placeSigns,
  VIEWS,
  wallsBetween,
  wallLength,
  type House,
  type Opening,
  type Sky,
  type Thing,
  type ThingKind,
  type View,
  type Wall,
} from "./model";
import type { CableConfig, Pin } from "./custom";
import * as S from "./shaders";
import { SignMesh, type Text } from "./sign";

export type ColorName =
  | "tint"
  | "accent"
  | "edge"
  | "solar"
  | "grid"
  | "gridIn"
  | "battery"
  | "home"
  | "car"
  | "lights"
  | "wall"
  | "roof"
  | "bay"
  | "door"
  | "paint"
  | "carTop"
  | "charger";
export interface ThingLive {
  /** 0 to 100. */
  level?: number;
  /** 1: it fills. -1: it gives. */
  flow: number;
  /** It runs. */
  on: boolean;
}

export type Colors = Record<ColorName, string>;

/** What moves and glows right now. */
export interface Live {
  /** Watts. Grid above zero: from the grid. Battery above zero: it gives. */
  solar: number;
  grid: number;
  battery: number;
  home: number;
  car: number;
  /** Below this nothing flows. */
  least: number;
  /** 0 to 100. */
  level?: number;
  carHere: boolean;
  /** The charger has a cable to a car. */
  plugged: boolean;
  night: boolean;
  sky: Sky;
  /** For each opening: how bright it is, 0 to 1. */
  lamps: number[];
  /** What is written on the house. */
  texts: Record<Spot, (Text & { color: string }) | undefined>;
  /** For each thing around the house. */
  things: ThingLive[];
  /** For each own cable: watts from its beginning to its end, and its colour now. */
  cables: { w: number; color: string }[];
}

/** One of the usual five, or the key of an own value. */
export type Spot = string;
/** Where the written values are on the canvas, in pixels, and whether they can be read. */
export type Spots = Record<
  Spot,
  { x: number; y: number; w: number; h: number; seen: boolean } | undefined
>;

export interface SceneOptions {
  house: House;
  view: View;
  colors: Colors;
  /** False draws only when something changes. */
  animate: boolean;
  /** The font of the page. */
  font: string;
  /** Pixels to keep free below the house. */
  foot: number;
  /** Pixels at the top for the title and the line below it. */
  head: number;
  /** Watts of solar power at which the panels glow fully. */
  peak: number;
  /** From the camera to the long side, and above the ground. In radians. */
  turn: number;
  tilt: number;
  /** Values with a fixed place, and usual ones that are not written on the house. */
  pins: Pin[];
  leave: string[];
  cables: CableConfig[];
  /** Usual cables that are left out. */
  hide: string[];
  /** Own colours of each thing: itself and its lamp. */
  paints: { body?: string; lamp?: string }[];
  onSpots(spots: Spots): void;
}

/** The shaders here work in plain sRGB. What the lights fall on is linear, see `Solids`. */
ColorManagement.enabled = false;

const TILE = 0.32;
const FOV = 34;
/** The charger is small, so it is drawn a bit larger than it is. */
const CHARGER_SIZE = 1.3;
const rgb = (c: string) => new Color(c);
const blend = (a: Color, b: Color, k: number) => a.clone().lerp(b, k);

interface Flow {
  material: ShaderMaterial;
  amount(l: Live): number;
  /** These glide to their goal, so a new value never makes the light jump. */
  on: number;
  speed: number;
  phase: number;
  dir: number;
}

export class HouseScene {
  private readonly o: SceneOptions;
  private readonly c: Record<ColorName, Color>;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.5, 400);
  private readonly shaders: ShaderMaterial[] = [];
  private readonly flows: Flow[] = [];
  private readonly cables: { dots: Vector3[]; room: BufferAttribute }[] = [];
  private readonly signs: Record<Spot, SignMesh> = {};
  private shown: Spots = {};
  /** How strongly the panels glow, 0 to 1, and how far their waves have come. */
  private sun = 0;
  private glide = 0;
  /** The colour of the grid: one for taking, one for giving. */
  private readonly gridNow = new Color();
  private beat = 0;
  private readonly fitTo: Vector3[] = [];
  private readonly key = new DirectionalLight(0xffffff, 1);
  private readonly rim = new DirectionalLight(0xffffff, 1);
  private readonly sky = new HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly levels: { attribute: BufferAttribute; per: number[] }[] = [];
  private carParts: Object3D[] = [];
  private fans: Object3D[] = [];
  private bolt?: ShaderMaterial;
  /** Bars that show how full a thing is. `charge` glides from -1, giving, to 1, filling. */
  private readonly bars: { material: ShaderMaterial; of: number; charge: number }[] = [];
  /** Lamps of things that are on while they run. */
  private readonly leds: { material: ShaderMaterial; of: number }[] = [];
  private readonly tints: { color: Color; of: number }[] = [];
  /** Where the cable into the house ends. */
  private foot: [Wall, number] = ["front", 1];
  private tower?: MeshBasicMaterial;
  private dist = 0;
  private fitted = "";
  private lift: [number, number] = [0, 0];
  private rain?: LineSegments;
  private snow?: Points;
  private live?: Live;
  private lamps: number[] = [];
  private night = 0;
  private cloud = 0;
  private size = new Vector2(1, 1);
  private turn = 0;
  private turnGoal = 0;
  private raf = 0;
  private last = 0;
  private time = 0;
  private running = false;
  private seen = "";
  private readonly buffer = new Vector2();

  constructor(canvas: HTMLCanvasElement, o: SceneOptions) {
    this.o = o;
    this.c = Object.fromEntries(Object.entries(o.colors).map(([k, v]) => [k, rgb(v)])) as Record<
      ColorName,
      Color
    >;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // Nothing that throws a shadow moves, except when the car comes or goes.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.autoClear = false;
    this.build();
  }

  // ── Building ─────────────────────────────────────────────────────────────

  private shader(
    vertexShader: string,
    fragmentShader: string,
    uniforms: Record<string, unknown>,
    more: Partial<ShaderMaterial> = {},
  ): ShaderMaterial {
    const m = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      ...(more as object),
    });
    this.shaders.push(m);
    return m;
  }

  /** From (along the wall, up, outwards) to the world, for one wall. */
  private wallMatrix(w: Wall): Matrix4 {
    const { length: L, depth: D } = this.o.house;
    const [dir, out, at]: [P3, P3, P3] = {
      front: [
        [1, 0, 0],
        [0, 0, 1],
        [-L / 2, 0, D / 2],
      ],
      back: [
        [-1, 0, 0],
        [0, 0, -1],
        [L / 2, 0, -D / 2],
      ],
      right: [
        [0, 0, -1],
        [1, 0, 0],
        [L / 2, 0, D / 2],
      ],
      left: [
        [0, 0, 1],
        [-1, 0, 0],
        [-L / 2, 0, -D / 2],
      ],
    }[w] as [P3, P3, P3];
    return new Matrix4()
      .makeBasis(new Vector3(...dir), new Vector3(0, 1, 0), new Vector3(...out))
      .setPosition(...at);
  }

  private on(w: Wall, p: P3): Vector3 {
    return new Vector3(...p).applyMatrix4(this.wallMatrix(w));
  }

  private sign(spot: Spot, at: Matrix4, w: number, h: number): void {
    const sign = new SignMesh(at, w, h, this.o.font);
    this.signs[spot] = sign;
    this.scene.add(sign.mesh);
  }

  /** The values are written on the walls, next to the things they belong to. */
  private writing(): void {
    const { house, view, pins, leave } = this.o;
    for (const p of pins) {
      if (p.on !== "roof_front" && p.on !== "roof_back") continue;
      const h = Math.min(4, Math.max(0.3, p.size ?? 1.2));
      const w = h * 1.65;
      const at = new Matrix4().makeTranslation(
        (p.at ?? house.length / 2) - w / 2,
        p.up ?? (this.slope - h) / 2,
        0.15,
      );
      const roof = this.slopeMatrix(p.on === "roof_front" ? "front" : "back");
      this.sign(p.key, roof.multiply(at), w, h);
    }
    for (const [spot, s] of Object.entries(placeSigns(house, view, pins, leave)))
      this.sign(
        spot,
        // An own place may lie across a window, so it stands out a little further.
        this.wallMatrix(s.wall).multiply(
          new Matrix4().makeTranslation(s.x, s.y, pins.some((p) => p.key === spot) ? 0.14 : 0.02),
        ),
        s.w,
        s.h,
      );
  }

  private build(): void {
    const c = this.c;
    const { house } = this.o;
    const { length: L, depth: D, wall: W, ridge: H } = house;

    const solids = new Solids();
    const glass = new Quads();
    const pools = new Quads();
    const glassOf: number[] = [];

    this.walls(solids);
    house.openings.forEach((o, i) => {
      const before = glass.count;
      this.opening(o, solids, glass, pools);
      for (let k = before; k < glass.count; k++) glassOf.push(i);
    });
    const roof = this.roof(solids);
    const panels = this.panels(solids);
    const things = new Group();
    house.things.forEach((t, i) => this.thing(t, i, solids, things));

    const lit = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    const body = new Group();
    body.add(new Mesh(solids.build(), lit), roof, things);
    const pane = this.shader(S.GLASS_VERT, S.GLASS_FRAG, {
      warm: blend(c.lights, rgb("#ffd9a0"), 0.35),
      dark: blend(rgb("#0a0716"), c.tint, 0.5),
      shine: blend(c.accent, rgb("#a8c8ff"), 0.5),
    });
    const openings = glass.build();
    if (glass.count) {
      body.add(new Mesh(openings, pane));
      this.level(openings, glassOf);
    }
    if (panels) body.add(panels);

    body.traverse((x) => {
      const mesh = x as Mesh;
      const lit = (mesh.material as MeshStandardMaterial | undefined)?.isMeshStandardMaterial;
      mesh.castShadow = mesh.receiveShadow = !!lit;
    });

    // The smooth ground mirrors the house a little: the same things once more, upside down.
    const mirror = body.clone();
    mirror.scale.y = -1;
    this.collect(body, mirror);
    this.scene.add(mirror, body);

    if (pools.count) {
      const g = pools.build();
      this.level(
        g,
        house.openings.map((_, i) => i).filter((i) => house.openings[i].kind !== "bay"),
      );
      const m = this.shader(
        S.GLASS_VERT,
        S.POOL_FRAG,
        { warm: c.lights },
        { transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide },
      );
      const mesh = new Mesh(g, m);
      mesh.renderOrder = 3;
      this.scene.add(mesh);
    }

    this.background();
    this.wires();
    this.ownWires();
    this.writing();
    this.weather();

    const reach = Math.max(L, D);
    this.lights(reach);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        this.fitTo.push(new Vector3((x * L) / 2, 0, (z * D) / 2));
        this.fitTo.push(new Vector3((x * L) / 2, W, (z * D) / 2));
      }
    this.fitTo.push(new Vector3(-L / 2, H, 0), new Vector3(L / 2, H, 0));
    this.camera.far = reach * 200;
  }

  /** Finds the moving parts and their mirrored copies. */
  private collect(...roots: Object3D[]): void {
    for (const root of roots)
      root.traverse((x) => {
        if (x.name === "car") this.carParts.push(x);
        else if (x.name === "fan") this.fans.push(x);
      });
  }

  /** Remembers which corners belong to which opening, so its light can change. */
  private level(g: BufferGeometry, owner: number[]): void {
    this.levels.push({ attribute: g.getAttribute("level") as BufferAttribute, per: owner });
  }

  private walls(s: Solids): void {
    const c = this.c;
    const { length: L, depth: D, wall: W, ridge: H } = this.o.house;
    const paint: [Color, Color] = [blend(c.wall, c.tint, 0.12), c.wall];
    const plinth = blend(c.wall, c.tint, 0.6);
    for (const w of ["front", "back"] as const) {
      s.matrix = this.wallMatrix(w);
      s.poly(
        [
          [0, 0, 0],
          [L, 0, 0],
          [L, W, 0],
          [0, W, 0],
        ],
        paint,
      );
      s.box(0, L, 0, 0.16, 0, 0.03, plinth);
    }
    for (const w of ["left", "right"] as const) {
      s.matrix = this.wallMatrix(w);
      s.poly(
        [
          [0, 0, 0],
          [D, 0, 0],
          [D, W, 0],
          [D / 2, H, 0],
          [0, W, 0],
        ],
        paint,
      );
      s.box(0, D, 0, 0.16, 0, 0.03, plinth);
    }
  }

  private opening(o: Opening, s: Solids, glass: Quads, pools: Quads): void {
    const c = this.c;
    const { house } = this.o;
    // Openings that lie in a bay move out with it.
    const bay = house.openings.find(
      (b) =>
        b !== o && b.kind === "bay" && b.wall === o.wall && Math.abs(b.at - o.at) < b.width / 2,
    );
    const n = o.kind !== "bay" && bay ? bay.out : 0;
    const m = this.wallMatrix(o.wall);
    s.matrix = glass.matrix = pools.matrix = m;
    const x0 = o.at - o.width / 2;
    const x1 = o.at + o.width / 2;
    const y0 = o.sill;
    const y1 = o.sill + o.height;
    if (o.kind === "bay") {
      s.box(x0, x1, y0, y1, 0, o.out, [blend(c.bay, c.tint, 0.12), c.bay]);
      return;
    }
    const frame = blend(rgb("#1a1626"), c.tint, 0.3);
    const f = 0.06;
    const door = o.kind === "door";
    s.box(x0, x1, y0, y1, n, n + 0.03, door ? c.door : frame);
    s.box(x0, x0 + f, y0, y1, n, n + 0.09, frame);
    s.box(x1 - f, x1, y0, y1, n, n + 0.09, frame);
    s.box(x0, x1, y1 - f, y1, n, n + 0.09, frame);
    if (o.kind === "window")
      s.box(x0 - 0.08, x1 + 0.08, y0 - 0.09, y0, n, n + 0.16, blend(c.wall, c.tint, 0.55));
    const q = n + 0.045;
    if (door) {
      // A narrow strip of glass in the door
      const a = x0 + o.width * 0.62;
      glass.add(
        [
          [a, y0 + 0.3, q],
          [a + o.width * 0.16, y0 + 0.3, q],
          [a + o.width * 0.16, y1 - 0.25, q],
          [a, y1 - 0.25, q],
        ],
        { level: 0 },
      );
      s.box(x0 + 0.1, x0 + 0.14, y0 + 0.8, y0 + 1.3, n + 0.03, n + 0.1, blend(c.wall, c.tint, 0.2));
    } else {
      const step = (o.width - f) / o.panes;
      for (let i = 0; i < o.panes; i++) {
        const a = x0 + f + step * i;
        const b = a + step - f;
        glass.add(
          [
            [a, y0 + f, q],
            [b, y0 + f, q],
            [b, y1 - f, q],
            [a, y1 - f, q],
          ],
          { level: 0 },
        );
        if (i) s.box(a - f, a, y0, y1, n, n + 0.08, frame);
      }
    }
    const r = n + 0.12;
    const far = r + 1.1 + o.height * 0.75;
    const w = 0.35 + o.width * 0.25;
    pools.add(
      [
        [x0 - 0.1, 0.03, r],
        [x1 + 0.1, 0.03, r],
        [x1 + w, 0.03, far],
        [x0 - w, 0.03, far],
      ],
      {
        level: 0,
      },
    );
  }

  private get over() {
    return { eave: 0.32, verge: 0.14, thick: 0.16 };
  }

  /** From (along, up the slope, away from it) to the world, for one side of the roof. */
  private slopeMatrix(side: "front" | "back"): Matrix4 {
    const { length: L, depth: D, wall: W, pitch } = this.o.house;
    const { eave, thick } = this.over;
    const f = side === "front" ? 1 : -1;
    const up = new Vector3(0, Math.sin(pitch), -f * Math.cos(pitch));
    const dir = new Vector3(f, 0, 0);
    const out = new Vector3(0, Math.cos(pitch), f * Math.sin(pitch));
    const low = new Vector3((-f * L) / 2, W - eave * Math.tan(pitch), f * (D / 2 + eave));
    low.addScaledVector(out, thick);
    return new Matrix4().makeBasis(dir, up, out).setPosition(low);
  }

  private get slope(): number {
    const { depth: D, pitch } = this.o.house;
    const { eave, thick } = this.over;
    return (D / 2 + eave) / Math.cos(pitch) + thick * Math.tan(pitch);
  }

  private roof(s: Solids): Mesh {
    const c = this.c;
    const { length: L } = this.o.house;
    const { verge, thick } = this.over;
    const S_ = this.slope;
    const tiles = new Quads();
    const black = blend(rgb("#07050f"), c.tint, 0.35);
    for (const side of ["front", "back"] as const) {
      const m = this.slopeMatrix(side);
      tiles.matrix = s.matrix = m;
      const a = -verge;
      const b = L + verge;
      tiles.add([
        [a, 0, 0],
        [b, 0, 0],
        [b, S_, 0],
        [a, S_, 0],
      ]);
      // Edge of the roof, fascia and gutter
      s.poly(
        [
          [a, 0, -thick],
          [b, 0, -thick],
          [b, 0, 0],
          [a, 0, 0],
        ],
        black,
      );
      s.poly(
        [
          [a, S_ - 0.1, -thick],
          [a, 0, -thick],
          [a, 0, 0],
          [a, S_, 0],
        ],
        black,
      );
      s.poly(
        [
          [b, 0, -thick],
          [b, S_ - 0.1, -thick],
          [b, S_, 0],
          [b, 0, 0],
        ],
        black,
      );
      s.poly(
        [
          [b, 0, -thick],
          [a, 0, -thick],
          [a, S_ - 0.1, -thick],
          [b, S_ - 0.1, -thick],
        ],
        black,
      );
      s.box(a, b, -0.1, 0.02, -thick * 0.8, 0.0, black);
    }
    const g = tiles.build();
    const uv = g.getAttribute("uv") as BufferAttribute;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getX(i) * (L + 2 * verge)) / (TILE * 4), (uv.getY(i) * S_) / (TILE * 4));
    return new Mesh(g, new MeshStandardMaterial({ map: this.tileTexture(), roughness: 0.62 }));
  }

  private tileTexture(): CanvasTexture {
    const n = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = n;
    const x = canvas.getContext("2d")!;
    const step = n / 4;
    const base = this.c.roof;
    for (let r = 0; r < 4; r++)
      for (let i = -1; i < 4; i++) {
        const k = 0.86 + 0.28 * Math.abs(Math.sin((r * 7 + ((i + 4) % 4) * 3 + 1) * 12.9898));
        const col = base.clone().multiplyScalar(k);
        const at = (i + (r % 2) / 2) * step;
        const g = x.createLinearGradient(0, r * step, 0, (r + 1) * step);
        g.addColorStop(0, `#${col.clone().multiplyScalar(0.72).getHexString()}`);
        g.addColorStop(0.86, `#${col.clone().multiplyScalar(1.12).getHexString()}`);
        g.addColorStop(0.9, `#${blend(col, this.c.accent, 0.1).getHexString()}`);
        g.addColorStop(1, `#${col.clone().multiplyScalar(0.3).getHexString()}`);
        x.fillStyle = g;
        x.fillRect(at, r * step, step - 1.5, step);
        x.fillStyle = `#${col.clone().multiplyScalar(0.45).getHexString()}`;
        x.fillRect(at + step - 1.5, r * step, 1.5, step);
      }
    const t = new CanvasTexture(canvas);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  private panels(s: Solids): Mesh | undefined {
    const { house } = this.o;
    if (!house.panels.length) return undefined;
    const q = new Quads();
    const rail = blend(rgb("#050309"), this.c.tint, 0.25);
    const top = 0.13;
    let seed = 0;
    let written = false;
    for (const side of ["front", "back"] as const) {
      const rows = house.panels.filter((p) => p.side === side);
      if (!rows.length) continue;
      const m = this.slopeMatrix(side);
      q.matrix = s.matrix = m;
      const all = layPanels(rows, house.length, this.slope);
      for (const p of all) {
        s.box(p.x, p.x + p.w, p.y, p.y + p.h, 0.06, top - 0.004, rail);
        seed = (seed * 0.754877 + 0.56984) % 1;
        q.add(
          [
            [p.x, p.y, top],
            [p.x + p.w, p.y, top],
            [p.x + p.w, p.y + p.h, top],
            [p.x, p.y + p.h, top],
          ],
          { seed, size: [p.w, p.h], at: [p.x, p.y] },
        );
      }
      this.aura(all, m);
      if (written || side !== house.panels[0].side) continue;
      if (this.o.leave.includes("solar")) continue;
      // Over the middle of the panels
      written = true;
      const lo = Math.min(...all.map((p) => p.y));
      const hi = Math.max(...all.map((p) => p.y + p.h));
      const h = Math.min(2.5, (hi - lo) * 0.62);
      const w = Math.min(house.length * 0.8, h * 2.1);
      const at = new Matrix4().makeTranslation(
        (house.length - w) / 2,
        (lo + hi - h) / 2,
        top + 0.02,
      );
      this.sign("solar", m.clone().multiply(at), w, h);
    }
    const c = this.c;
    const lead = this.lead(this.meet.side, this.meet.at);
    return new Mesh(
      q.build(),
      this.shader(S.PANEL_VERT, S.PANEL_FRAG, {
        sun: c.solar,
        sky: blend(c.accent, c.home, 0.5),
        cell: blend(rgb("#04030b"), c.tint, 0.12),
        tap: lead ? new Vector2(...lead.end) : new Vector2(house.length / 2, 0),
        power: 0,
        phase: 0,
        time: 0,
      }),
    );
  }

  /** A soft light on the roof around the panels. */
  private aura(all: ReturnType<typeof layPanels>, m: Matrix4): void {
    const { verge } = this.over;
    const L = this.o.house.length + 2 * verge;
    const x0 = Math.min(...all.map((p) => p.x));
    const x1 = Math.max(...all.map((p) => p.x + p.w));
    const y0 = Math.min(...all.map((p) => p.y));
    const y1 = Math.max(...all.map((p) => p.y + p.h));
    const box = new Vector4((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2);
    const g = new PlaneGeometry(L, this.slope).translate(L / 2 - verge, this.slope / 2, 0.012);
    const mesh = new Mesh(
      g,
      this.shader(
        S.AURA_VERT,
        S.AURA_FRAG,
        { sun: this.c.solar, box, power: 0, time: 0 },
        { transparent: true, depthWrite: false },
      ),
    );
    mesh.applyMatrix4(m);
    mesh.renderOrder = 3;
    this.scene.add(mesh);
  }

  /**
   * The way of the solar cable over the roof: from above a place on a wall to the nearest panel.
   * `over` and `end` lie on the slope, in metres along and up.
   */
  private lead(side: Wall, at: number) {
    const { house } = this.o;
    const { verge } = this.over;
    const out = 0.04;
    const gable = side === "left" || side === "right";
    const wall = this.on(side, [at, 0, 0]);
    const roof = gable ? (wall.z > 0 ? "front" : "back") : side;
    const all = layPanels(
      house.panels.filter((p) => p.side === roof),
      house.length,
      this.slope,
    );
    if (!all.length) return undefined;
    const m = this.slopeMatrix(roof);
    // Straight above that place, as (along, up the slope)
    const base = new Vector3().setFromMatrixPosition(m);
    const along = (wall.x - base.x) * (roof === "front" ? 1 : -1);
    const up = Math.abs(wall.z - base.z) / Math.cos(house.pitch) - 0.05 * Math.tan(house.pitch);
    const left = along < house.length / 2;
    const over: [number, number] = gable
      ? [left ? -verge - out : house.length + verge + out, up]
      : [along, -0.1 - out];
    // The nearest point of any panel, a little inside it
    const near = all
      .map((p): [number, number] => [
        Math.min(Math.max(over[0], p.x + 0.03), p.x + p.w - 0.03),
        Math.min(Math.max(over[1], p.y + 0.03), p.y + p.h - 0.03),
      ])
      .sort(
        (a, b) =>
          Math.hypot(a[0] - over[0], a[1] - over[1]) - Math.hypot(b[0] - over[0], b[1] - over[1]),
      );
    return { m, over, end: near[0] };
  }

  /** Where all cables come together: the inverter, or else the gateway or the charger. */
  private get meet() {
    const any = this.hub("battery") ?? this.hub("gateway") ?? this.hub("charger");
    const gable = VIEWS[this.o.view].find((w) => w === "left" || w === "right")!;
    const side = any?.wall ?? gable;
    return { side, at: any?.at ?? wallLength(this.o.house, side) / 2 };
  }

  private hub(kind: ThingKind): Thing | undefined {
    return this.o.house.things.find((t) => t.kind === kind);
  }

  /** An upright bar that shows how full a thing is, with its frame. */
  private gauge(
    t: Thing,
    of: number,
    [y0, y1, z]: [y0: number, y1: number, z: number],
    s: Solids,
    parts: Group,
  ): void {
    const { body, lamp } = this.o.paints[of] ?? {};
    const own = t.kind === "battery" ? body : lamp;
    const color = own ? rgb(own) : this.c.battery;
    const empty = rgb("#0b0716");
    s.box(t.at - 0.11, t.at + 0.11, y0 - 0.04, y1 + 0.04, z, z + 0.015, empty);
    const material = this.shader(S.BAR_VERT, S.BAR_FRAG, {
      color,
      empty: blend(empty, color, 0.14),
      fill: 0.5,
      flow: 0,
      beat: 0,
    });
    const bar = new Mesh(new BoxGeometry(0.16, y1 - y0, 0.02), material);
    bar.applyMatrix4(new Matrix4().extractRotation(this.wallMatrix(t.wall)));
    bar.position.copy(this.on(t.wall, [t.at, (y0 + y1) / 2, z + 0.025]));
    parts.add(bar);
    this.bars.push({ material, of, charge: 0 });
  }

  /** A plain box or tank, with what the person wants on its front. */
  private plain(t: Thing, of: number, s: Solids, parts: Group, white: Color): void {
    const c = this.c;
    const { body, lamp } = this.o.paints[of] ?? {};
    const paint = body ? rgb(body) : white;
    const [x0, x1] = [t.at - t.width / 2, t.at + t.width / 2];
    const [y0, y1] = [t.up, t.up + t.height];
    const z0 = t.away + 0.03;
    let front = z0 + t.deep;
    if (t.kind === "tank") {
      const at = new Matrix4()
        .makeScale(t.width, 1, t.width)
        .setPosition(t.at, y0 + t.height / 2, z0 + t.width / 2);
      s.add(new CylinderGeometry(0.5, 0.5, t.height, 40), at, paint);
      front = z0 + t.width;
    } else s.box(x0, x1, y0, y1, z0, front, [blend(paint, c.tint, 0.16), paint]);
    for (const x of [x0, x1])
      for (const y of [y0, y1]) this.fitTo.push(this.on(t.wall, [x, y, front]));

    if (t.level && t.height > 0.4)
      this.gauge(t, of, [y0 + t.height * 0.14, y0 + t.height * 0.78, front], s, parts);
    if (t.entity) {
      const material = this.glow(lamp ? rgb(lamp) : c.accent);
      const led = new Mesh(new BoxGeometry(Math.min(0.5, t.width * 0.4), 0.035, 0.02), material);
      led.applyMatrix4(new Matrix4().extractRotation(this.wallMatrix(t.wall)));
      led.position.copy(this.on(t.wall, [t.at, y1 - Math.min(0.12, t.height * 0.1), front + 0.01]));
      parts.add(led);
      this.leds.push({ material, of });
    }
    if (t.text && !t.level) {
      const h = Math.min(t.height * 0.6, (t.width * 0.86) / 1.65, 0.9);
      const at = new Matrix4().makeTranslation(
        t.at - h * 0.825,
        y0 + (t.height - h) / 2,
        front + 0.02,
      );
      const sign = new SignMesh(this.wallMatrix(t.wall).multiply(at), h * 1.65, h, this.o.font);
      sign.write({ value: t.text, unit: "" }, rgb(lamp ?? "#ffffff"));
      this.scene.add(sign.mesh);
    }
  }

  private thing(t: Thing, of: number, s: Solids, parts: Group): void {
    const c = this.c;
    const m = this.wallMatrix(t.wall);
    s.matrix = m;
    const white = blend(rgb("#e9e4f7"), c.tint, 0.12);
    const u = t.at;
    if (t.kind === "battery") {
      const w = 0.42;
      const each = 0.29;
      for (let i = 0; i < 4; i++)
        s.box(u - w, u + w, 0.06 + i * each, 0.04 + (i + 1) * each, 0.05, 0.42, white);
      const top = 0.06 + 4 * each;
      s.box(u - w, u + w, top, top + 0.44, 0.05, 0.42, blend(white, c.tint, 0.18));
      this.gauge(t, of, [0.14, top - 0.06, 0.42], s, parts);
      this.fitTo.push(this.on(t.wall, [u, 0, 0.45]));
    } else if (t.kind === "heat_pump") {
      const w = 0.5;
      const body = this.o.paints[of]?.body;
      s.box(u - w, u + w, 0.1, 0.95, 0.15, 0.5, body ? rgb(body) : white);
      const ring = new CylinderGeometry(0.34, 0.34, 0.02, 28);
      const face = new Matrix4().makeRotationX(Math.PI / 2);
      s.add(ring, face.setPosition(u - 0.1, 0.52, 0.5), rgb("#120c20"));
      const fan = new Group();
      for (let i = 0; i < 3; i++) {
        const blade = new Mesh(
          new BoxGeometry(0.08, 0.58, 0.012),
          new MeshStandardMaterial({ color: 0x55506a, roughness: 0.5 }),
        );
        blade.rotation.z = (i * Math.PI) / 3;
        fan.add(blade);
      }
      const hold = new Group();
      hold.applyMatrix4(new Matrix4().extractRotation(m));
      hold.position.copy(this.on(t.wall, [u - 0.1, 0.52, 0.52]));
      fan.name = "fan";
      fan.userData = { of };
      hold.add(fan);
      parts.add(hold);
    } else if (t.kind === "charger") {
      const linear = (x: Color) => x.clone().convertSRGBToLinear();
      this.bolt = this.glow(c.car);
      const box = buildCharger(
        linear(c.charger),
        linear(blend(rgb("#dfeaff"), c.car, 0.12)),
        this.bolt,
      );
      box.applyMatrix4(
        m
          .clone()
          .multiply(new Matrix4().makeTranslation(u, t.away, 0))
          .scale(new Vector3(CHARGER_SIZE, CHARGER_SIZE, CHARGER_SIZE)),
      );
      parts.add(box);
    } else if (t.kind === "gateway") {
      const { box, icon } = buildGateway(white.clone().convertSRGBToLinear());
      box.applyMatrix4(m.clone().multiply(new Matrix4().makeTranslation(u, t.away, 0)));
      parts.add(box);
      this.tower = icon;
      // Where its cable goes into the ground
      s.box(u - 0.07, u + 0.07, 0, 0.07, 0.03, 0.17, blend(white, c.tint, 0.55));
    } else if (t.kind === "car") parts.add(this.car(t));
    else this.plain(t, of, s, parts, white);
  }

  /** Its nose is at the left end, seen from outside. */
  private car(t: Thing): Group {
    const c = this.c;
    const linear = (x: Color) => x.clone().convertSRGBToLinear();
    const g = buildCar(linear(c.paint), linear(c.carTop), rgb("#ffffff"));
    g.applyMatrix4(
      this.wallMatrix(t.wall).multiply(
        new Matrix4().makeTranslation(t.at - CAR_LENGTH / 2, 0, t.away + 0.95),
      ),
    );
    g.name = "car";
    for (const x of [-2.2, 2.2]) this.fitTo.push(this.on(t.wall, [t.at + x, 0, t.away + 1.9]));
    return g;
  }

  private glow(color: Color): ShaderMaterial {
    return this.shader(
      "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      "uniform vec3 color; uniform float on; void main() { gl_FragColor = vec4(color * on, 1.0); }",
      { color, on: 1 },
    );
  }

  /** One soft main light with shadows, a coloured light from behind, and reflections of a studio. */
  private lights(reach: number): void {
    const c = this.c;
    const { back, toGable } = this.origin;
    const from = (turn: number, height: number) => {
      const a = (back ? Math.PI : 0) + toGable * turn;
      return new Vector3(Math.sin(a), height, Math.cos(a)).normalize().multiplyScalar(reach * 1.6);
    };
    this.key.position.copy(from(-0.35, 0.95));
    this.rim.position.copy(from(2.3, 0.5));
    const s = this.key.shadow;
    s.mapSize.set(2048, 2048);
    s.radius = 4;
    s.bias = -0.0012;
    s.normalBias = 0.05;
    const w = reach * 0.85;
    Object.assign(s.camera, { left: -w, right: w, top: w, bottom: -w, near: 0.5, far: reach * 4 });
    this.key.castShadow = true;
    this.scene.add(this.key, this.rim, this.sky);

    const studio = new Scene();
    const box = (color: Color, at: P3, size: P3) => {
      const m = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ color }));
      m.position.set(...at);
      m.lookAt(0, 0, 0);
      studio.add(m);
    };
    studio.add(
      new Mesh(
        new SphereGeometry(30, 24, 16),
        new MeshBasicMaterial({ color: blend(c.tint, rgb("#8f8ba6"), 0.35), side: BackSide }),
      ),
    );
    const white = rgb("#ffffff").multiplyScalar(5);
    box(white, [0, 14, 0], [16, 4, 0.1]);
    box(blend(c.accent, white, 0.3).multiplyScalar(2), [-16, 5, -8], [10, 3, 0.1]);
    box(blend(c.home, white, 0.3).multiplyScalar(2), [16, 6, 8], [8, 3, 0.1]);
    const make = new PMREMGenerator(this.renderer);
    this.scene.environment = make.fromScene(studio, 0.07).texture;
    make.dispose();
  }

  private background(): void {
    const c = this.c;
    const low = blend(rgb("#05030d"), c.tint, 0.72);
    const uniforms = {
      top: blend(rgb("#05030d"), c.tint, 0.4),
      low,
      glow: blend(blend(c.home, c.accent, 0.35), c.tint, 0.5),
      warm: blend(blend(c.accent, c.solar, 0.35), c.tint, 0.3),
      night: 0,
      cloud: 0,
      horizon: 0,
      aspect: 1,
    };
    const sky = new Mesh(
      new PlaneGeometry(2, 2),
      this.shader(S.SKY_VERT, S.SKY_FRAG, uniforms, { depthTest: false, depthWrite: false }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    const { length: L, depth: D } = this.o.house;
    const plane = () => new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2);
    const ground = new Mesh(
      plane(),
      this.shader(
        S.GROUND_VERT,
        S.GROUND_FRAG,
        {
          ...uniforms,
          size: new Vector2(1, 1),
          half_: new Vector2(L / 2, D / 2),
          reach: Math.max(L, D),
        },
        { transparent: true },
      ),
    );
    ground.renderOrder = 1;
    const shade = new Mesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).scale(L * 5, 1, L * 5),
      new ShadowMaterial({ color: 0x02000a, opacity: 0.5 }),
    );
    shade.position.y = 0.012;
    shade.receiveShadow = true;
    shade.renderOrder = 2;
    this.scene.add(sky, ground, shade);
  }

  /** Where the first view is taken from. */
  private get origin() {
    const [a, b] = VIEWS[this.o.view];
    const back = a === "back" || b === "back";
    const right = a === "right" || b === "right";
    return { back, toGable: back === right ? -1 : 1 };
  }

  // ── Power lines ──────────────────────────────────────────────────────────

  /** A cable with light that runs through it. The corners are rounded. */
  private wire(points: Vector3[], color: Color, amount: Flow["amount"], bend = 0.28) {
    const path = new CurvePath<Vector3>();
    let from = points[0];
    for (let i = 1; i < points.length - 1; i++) {
      const at = points[i];
      const a = points[i - 1].clone().sub(at);
      const b = points[i + 1].clone().sub(at);
      const r = Math.min(bend, a.length() / 2, b.length() / 2);
      const p = at.clone().addScaledVector(a.normalize(), r);
      const q = at.clone().addScaledVector(b.normalize(), r);
      if (from.distanceTo(p) > 1e-3) path.add(new LineCurve3(from, p));
      path.add(new QuadraticBezierCurve3(p, at.clone(), q));
      from = q;
    }
    path.add(new LineCurve3(from, points[points.length - 1]));
    const len = path.getLength();
    const n = Math.min(260, Math.max(12, Math.ceil(len * 16)));
    const dots = path.getSpacedPoints(n);
    const pos: number[] = [];
    const next: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    dots.forEach((p, i) => {
      const ahead = dots[Math.min(n, i + 1)]
        .clone()
        .sub(dots[Math.max(0, i - 1)])
        .normalize();
      for (const side of [-1, 1]) {
        pos.push(...p.toArray());
        next.push(...ahead.toArray());
        uv.push((i / n) * len, side);
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("ahead", new BufferAttribute(new Float32Array(next), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute("room", new BufferAttribute(new Float32Array(dots.length * 2).fill(99), 1));
    g.setIndex(index);
    this.cables.push({ dots, room: g.getAttribute("room") as BufferAttribute });
    const material = this.shader(
      S.FLOW_VERT,
      S.FLOW_FRAG,
      { color, len, phase: 0, on: 0, gap: 3, dir: 1, wide: 0.1, size: new Vector2(1, 1) },
      {
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        premultipliedAlpha: true,
        blending: NormalBlending,
      },
    );
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    this.scene.add(mesh);
    this.flows.push({ material, amount, on: 0, speed: 0.6, phase: 0, dir: 1 });
    return { geometry: g, dots, material };
  }

  private wires(): void {
    const { house } = this.o;
    const c = this.c;
    const { length: L } = house;
    const battery = this.hub("battery");
    const gateway = this.hub("gateway");
    const charger = this.hub("charger");
    const car = this.hub("car");
    const long = VIEWS[this.o.view].find((w) => w === "front" || w === "back")!;
    const gable = VIEWS[this.o.view].find((w) => w === "left" || w === "right")!;
    const { side, at } = this.meet;
    const z = battery ? 0.46 : 0.17;
    const hubY = battery ? 1.5 : (gateway?.away ?? 1.5) - 0.02;
    const hub = this.on(side, [at, hubY, z]);
    const hide = (k: string) => this.o.hide.includes(k);

    // Straight up from the inverter, past the edge of the roof, and over the tiles to the panels
    const lead = this.lead(side, at);
    if (lead && !hide("solar")) {
      const top = battery ? 1.66 : hubY;
      const spot = (p: [number, number]) => new Vector3(p[0], p[1], 0.05).applyMatrix4(lead.m);
      const over = spot(lead.over);
      const path = [spot(lead.end), over, over.clone().setY(top)];
      if (!battery) path.push(this.on(side, [at, top, 0.1]));
      if (over.y > top + 0.1) this.wire(path, c.solar, (l) => l.solar, 0.05);
    }

    // Into the house, along the foot of the wall that is in view
    const door = house.openings
      .filter((o) => o.wall === long && o.kind !== "bay")
      .sort((a, b) => Math.abs(a.at - L * 0.45) - Math.abs(b.at - L * 0.45))[0];
    const u = door ? door.at + door.width / 2 + 0.3 : L / 2;
    const fromLeft = VIEWS[this.o.view][0] === long;
    // On the side of the battery that is nearest to the corner
    const away = fromLeft ? -1 : 1;
    const low = 0.1;
    this.foot = [long, u];
    const path = [battery ? this.on(side, [at + away * 0.42, low, 0.22]) : hub.clone()];
    if (side === gable) {
      const first = fromLeft ? -0.09 : wallLength(house, gable) + 0.09;
      path.push(this.on(side, [first, low, 0.09]));
    }
    path.push(this.on(long, [u, low, 0.09]));
    if (!hide("home")) this.wire(path, c.home, (l) => l.home);

    if (gateway && !hide("grid")) {
      const g = gateway;
      const under = g.away - GATEWAY.height / 2;
      const ground = [this.on(g.wall, [g.at, 0.04, 0.1]), this.on(g.wall, [g.at, under, 0.1])];
      this.wire(ground, this.gridNow, (l) => l.grid);
      if (battery) {
        const dir = Math.sign(g.at - at) || 1;
        const y = Math.min(1.42, g.away);
        this.wire(
          [
            this.on(g.wall, [g.at - (dir * GATEWAY.width) / 2, y, 0.1]),
            this.on(side, [at + dir * 0.42, y, 0.1]),
          ],
          this.gridNow,
          (l) => l.grid,
        );
      }
    }

    if (charger && !hide("car")) {
      const half = (CHARGER.height / 2) * CHARGER_SIZE;
      const under = charger.away - half;
      const dir = Math.sign(charger.at - at) || 1;
      let path: Vector3[];
      if (charger.wall === side) {
        const y = Math.min(1.16, charger.away);
        path = [
          battery ? this.on(side, [at + dir * 0.42, 1.24, 0.22]) : hub.clone(),
          this.on(side, [at + dir * 0.75, y, 0.06]),
          this.on(side, [charger.at - dir * CHARGER.width * 0.6, y, 0.06]),
        ];
      } else {
        // Around the house, at the foot of its walls
        const { ahead, walls } = wallsBetween(house, side, at, charger.wall, charger.at);
        const way = ahead ? 1 : -1;
        const corner = (w: Wall) =>
          this.on(w, [ahead ? wallLength(house, w) + 0.09 : -0.09, low, 0.09]);
        path = [
          battery ? this.on(side, [at + way * 0.42, low, 0.22]) : hub.clone(),
          this.on(side, [at + way * 0.75, low, 0.09]),
          ...walls.slice(0, -1).map(corner),
          this.on(charger.wall, [charger.at, low, 0.09]),
          this.on(charger.wall, [charger.at, under, 0.06]),
        ];
      }
      this.wire(path, c.car, (l) => (l.carHere ? l.car : 0));
      if (car) {
        const before = this.scene.children.length;
        const port = this.on(car.wall, [car.at + 1.55, 0.86, car.away + 0.06]);
        const from = this.on(charger.wall, [charger.at, under, 0.1]);
        const mid = from.clone().lerp(port, 0.5);
        mid.y = 0.2;
        this.wire([from, mid, port], c.car, (l) => l.car);
        this.carParts.push(...this.scene.children.slice(before));
      }
    }
  }

  /** A place where an own cable begins or ends. `z`: how far it stands from the wall. */
  private end(which: "from" | "to", c: CableConfig) {
    const { house } = this.o;
    const [name, side, at, up] =
      which === "from"
        ? [c.from ?? "wall", c.from_wall, c.from_at, c.from_up]
        : [c.to ?? "home", c.to_wall, c.to_at, c.to_up];
    if (name === "wall") {
      const wall = (side ?? "front") as Wall;
      const len = wallLength(house, wall);
      return { wall, at: Math.min(len, Math.max(0, at ?? len / 2)), y: up ?? 1, z: 0 };
    }
    if (name === "home") return { wall: this.foot[0], at: this.foot[1], y: 0.1, z: 0 };
    const t =
      house.things.find((x) => x.name === name) ?? house.things.find((x) => x.kind === name);
    if (!t) return undefined;
    const middle = t.up + t.height / 2;
    const y = {
      battery: 0.7,
      heat_pump: 0.5,
      charger: t.away,
      gateway: t.away,
      car: 0.1,
      box: middle,
      tank: middle,
    }[t.kind];
    // What stands away from the wall is reached over the ground.
    const plain = t.kind === "box" || t.kind === "tank";
    const z = plain && t.away > 0.3 ? t.away + 0.1 : t.kind === "car" ? t.away + 0.2 : 0;
    return { wall: t.wall, at: t.at, y: up ?? y, z };
  }

  /** The cables that the person drew. */
  private ownWires(): void {
    const { house, cables } = this.o;
    const low = 0.1;
    cables.forEach((c, i) => {
      const color = new Color();
      this.tints.push({ color, of: i });
      const draw = (points: Vector3[], turned: boolean, bend = 0.12) => {
        const path = points.filter((p, k) => !k || p.distanceTo(points[k - 1]) > 0.03);
        if (turned) path.reverse();
        if (path.length > 1) this.wire(path, color, (l) => l.cables[i]?.w ?? 0, bend);
      };
      const special = (name: string) =>
        c.from === name ? "from" : c.to === name ? "to" : undefined;
      const sun = special("panels");
      const earth = special("ground");
      if (sun ?? earth) {
        const other = this.end((sun ?? earth) === "from" ? "to" : "from", c);
        if (!other) return;
        const { wall, at, y, z } = other;
        const end = this.on(wall, [at, y, z || 0.1]);
        if (earth) return draw([this.on(wall, [at, 0.03, z || 0.1]), end], earth === "to");
        const lead = this.lead(wall, at);
        if (!lead) return;
        const spot = (p: [number, number]) => new Vector3(p[0], p[1], 0.05).applyMatrix4(lead.m);
        const over = spot(lead.over);
        return draw([spot(lead.end), over, over.clone().setY(y), end], sun === "to", 0.05);
      }
      const a = this.end("from", c);
      const b = this.end("to", c);
      if (!a || !b) return;
      if (a.wall === b.wall && !a.z && !b.z && c.route !== "ground")
        return draw(
          [
            this.on(a.wall, [a.at, a.y, 0.1]),
            this.on(a.wall, [b.at, a.y, 0.1]),
            this.on(b.wall, [b.at, b.y, 0.1]),
          ],
          false,
        );
      // Down, along the foot of the walls, and up again
      const down = (e: typeof a) => [
        this.on(e.wall, [e.at, e.y, e.z || 0.1]),
        this.on(e.wall, [e.at, low, e.z || 0.1]),
        this.on(e.wall, [e.at, low, 0.09]),
      ];
      const { ahead, walls } = wallsBetween(house, a.wall, a.at, b.wall, b.at);
      const corners = walls
        .slice(0, -1)
        .map((w) => this.on(w, [ahead ? wallLength(house, w) + 0.09 : -0.09, low, 0.09]));
      draw([...down(a), ...corners, ...down(b).reverse()], false);
    });
  }

  private weather(): void {
    const n = 420;
    const { length: L } = this.o.house;
    const spread = Math.max(30, L * 2.6);
    const drops: number[] = [];
    const tails: number[] = [];
    const flakes: number[] = [];
    for (let i = 0; i < n; i++) {
      const r = (k: number) => ((i * k) % 1) * 1;
      const p: P3 = [(r(0.754877) - 0.5) * spread, r(0.56984) * 14, (r(0.618034) - 0.5) * spread];
      drops.push(...p, ...p);
      tails.push(0, 1);
      flakes.push(...p);
    }
    const make = (pos: number[], tail: number[]) => {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute("tail", new BufferAttribute(new Float32Array(tail), 1));
      return g;
    };
    const mat = (speed: number, long_: number, size: number, a: number) =>
      this.shader(
        S.FALL_VERT,
        S.FALL_FRAG,
        { time: 0, speed, long_, size, color: new Vector4(0.8, 0.85, 1, a) },
        { transparent: true, depthWrite: false },
      );
    this.rain = new LineSegments(make(drops, tails), mat(11, 0.55, 0, 0.34));
    this.snow = new Points(
      make(
        flakes,
        flakes.filter((_, i) => i % 3 === 0).map(() => 0),
      ),
      mat(0.9, 0, 1.2, 0.85),
    );
    for (const x of [this.rain, this.snow]) {
      x.frustumCulled = false;
      x.renderOrder = 6;
      x.visible = false;
      this.scene.add(x);
    }
  }

  // ── Changing ─────────────────────────────────────────────────────────────

  update(live: Live): void {
    const first = !this.live;
    this.live = live;
    for (const [k, sign] of Object.entries(this.signs) as [Spot, SignMesh][])
      sign.write(live.texts[k], rgb(live.texts[k]?.color ?? "#fff"));
    if (first || !this.o.animate) this.settle();
    this.draw();
  }

  /** Jumps to the new state instead of fading. */
  private settle(): void {
    const l = this.live!;
    this.night = l.night ? 1 : 0;
    this.cloud = l.sky === "clear" ? 0 : 1;
    this.lamps = [...l.lamps];
  }

  get height(): number {
    return this.size.y;
  }

  resize(width: number, height: number, ratio: number): void {
    if (width < 2 || height < 2) return;
    this.size.set(width, height);
    this.renderer.setPixelRatio(Math.min(ratio, 2));
    this.renderer.setSize(width, height, false);
    this.seen = "";
    this.draw();
  }

  /** Turns the house: in radians, added to where it stands. */
  drag(dx: number): void {
    this.turnGoal += dx;
    this.draw();
  }

  /** Back to the first view. */
  reset(): void {
    this.turnGoal = Math.round(this.turnGoal / (2 * Math.PI)) * 2 * Math.PI;
    this.draw();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.draw();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private draw(): void {
    if (this.running && !this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.raf = 0;
    if (!this.running || !this.live) return;
    // Smooth while something moves, and hardly any work when nothing does.
    const wait = this.busy() ? 12 : 95;
    if (this.last && now - this.last < wait) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const moving = this.step(dt);
    if (this.o.animate || moving) this.draw();
    else this.last = 0;
  };

  private busy(): boolean {
    const l = this.live!;
    return (
      Math.abs(this.turnGoal - this.turn) > 0.001 ||
      l.sky === "rain" ||
      l.sky === "snow" ||
      l.things.some(
        (t, i) => t.flow !== 0 || (t.on && this.o.house.things[i].kind === "heat_pump"),
      ) ||
      this.flows.some((f) => Math.abs(f.amount(l)) >= l.least)
    );
  }

  /** Moves everything on by `dt` seconds and draws. Returns whether a movement is still going. */
  step(dt: number): boolean {
    const l = this.live;
    if (!l) return false;
    if (this.o.animate) this.time += dt;
    const ease = (k: number) => (dt ? 1 - Math.exp(-dt * k) : 1);
    const k = this.o.animate ? ease(7) : 1;
    this.turn += (this.turnGoal - this.turn) * k;
    const slow = this.o.animate ? ease(2.5) : 1;
    this.night += ((l.night ? 1 : 0) - this.night) * (dt ? slow : 0);
    this.cloud += ((l.sky === "clear" ? 0 : 1) - this.cloud) * (dt ? slow : 0);
    this.light(l, dt ? slow : 0);
    this.aim();

    // Weak winter sun should show too, so the light grows fast at first
    const sun = l.solar < l.least ? 0 : Math.min(1, Math.sqrt(l.solar / this.o.peak));
    this.sun += (sun - this.sun) * (this.o.animate && dt ? ease(1.8) : 1);
    this.glide = (this.glide + dt * (0.1 + 0.26 * this.sun)) % 1;
    for (const m of this.shaders) {
      const u = m.uniforms;
      if (u.time) u.time.value = this.time;
      if (u.night) u.night.value = this.night;
      if (u.cloud) u.cloud.value = this.cloud;
      if (u.power) u.power.value = this.sun;
      if (u.phase && u.tap) u.phase.value = this.glide;
    }
    this.gridNow.lerp(this.c[l.grid >= l.least ? "gridIn" : "grid"], dt ? slow : 1);
    for (const f of this.flows) {
      const w = f.amount(l);
      const goal = Math.abs(w) >= l.least ? 1 : 0;
      const power = Math.min(1, Math.sqrt(Math.abs(w) / 7000));
      const k = this.o.animate && dt ? ease(1.8) : 1;
      // To change direction the light first goes out.
      const turned = goal && f.dir !== Math.sign(w);
      f.on += ((turned ? 0 : goal) - f.on) * k;
      if (turned && f.on < 0.05) f.dir = Math.sign(w);
      if (goal) f.speed += (0.7 + 1.5 * power - f.speed) * k;
      f.phase += dt * f.speed;
      const u = f.material.uniforms;
      u.on.value = f.on;
      u.dir.value = f.dir;
      u.phase.value = f.phase;
      u.wide.value = Math.max(7, Math.min(16, this.size.y * 0.024)) * (0.85 + 0.35 * power);
      (u.size.value as Vector2).copy(this.size);
    }
    if (this.carParts[0] && this.carParts[0].visible !== l.carHere)
      this.renderer.shadowMap.needsUpdate = true;
    for (const p of this.carParts) p.visible = l.carHere;
    if (this.tower) {
      const goal = Math.abs(l.grid) >= l.least ? 1 : 0.45;
      this.tower.opacity += (goal - this.tower.opacity) * (dt ? slow : 1);
      this.tower.color.copy(this.gridNow).convertSRGBToLinear();
    }
    if (this.bolt) {
      const full =
        Math.abs(l.car) >= l.least
          ? 0.85 + 0.15 * Math.sin(this.time * 2.4)
          : l.plugged
            ? 0.6
            : 0.3;
      const u = this.bolt.uniforms.on;
      u.value += (full - (u.value as number)) * (dt ? slow : 1);
    }
    for (const f of this.fans) if (l.things[f.userData.of as number]?.on) f.rotation.z -= dt * 7;
    this.beat = this.o.animate ? (this.beat + dt * 0.45) % 1 : 0.4;
    for (const b of this.bars) {
      const now = l.things[b.of];
      const u = b.material.uniforms;
      b.charge += ((now?.flow ?? 0) - b.charge) * (this.o.animate && dt ? ease(1.8) : 1);
      u.fill.value = Math.max(0.02, (now?.level ?? 50) / 100);
      u.flow.value = b.charge;
      u.beat.value = this.beat;
    }
    for (const { material, of } of this.leds) {
      const u = material.uniforms.on;
      u.value += ((l.things[of]?.on ? 1 : 0.18) - (u.value as number)) * (dt ? slow : 1);
    }
    for (const { color, of } of this.tints) {
      const now = l.cables[of]?.color;
      if (now) color.lerp(rgb(now), dt ? slow : 1);
    }
    if (this.rain) this.rain.visible = l.sky === "rain";
    if (this.snow) this.snow.visible = l.sky === "snow";

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    return (
      Math.abs(this.turnGoal - this.turn) > 0.001 || Math.abs((l.night ? 1 : 0) - this.night) > 0.01
    );
  }

  private light(l: Live, k: number): void {
    const n = this.night;
    const c = this.c;
    const white = rgb("#ffffff");
    const dim = 1 - 0.25 * this.cloud;
    this.sky.color.copy(blend(blend(white, c.home, 0.12), blend(white, c.home, 0.6), n));
    this.sky.groundColor.copy(blend(c.tint, c.accent, 0.3));
    this.sky.intensity = (0.8 - 0.4 * n) * dim;
    this.key.color.copy(blend(blend(white, c.solar, 0.28), blend(white, c.home, 0.4), n));
    this.key.intensity = (2.3 - 1.7 * n) * dim;
    this.rim.color.copy(blend(c.accent, white, 0.25));
    this.rim.intensity = 0.8 - 0.2 * n;
    this.scene.environmentIntensity = 0.65 - 0.4 * n;
    let changed = false;
    l.lamps.forEach((goal, i) => {
      const old = this.lamps[i] ?? 0;
      if (Math.abs(goal - old) < 0.004) return;
      this.lamps[i] = old + (goal - old) * k;
      changed = true;
    });
    if (!changed && this.levels[0]?.attribute.version) return;
    for (const { attribute, per } of this.levels) {
      per.forEach((o, i) => {
        for (let j = 0; j < 6; j++) attribute.setX(i * 6 + j, this.lamps[o] ?? 0);
      });
      attribute.needsUpdate = true;
    }
  }

  private aim(): void {
    const key = `${this.turn.toFixed(4)} ${this.size.x} ${this.size.y}`;
    if (key === this.seen) return;
    this.seen = key;
    this.renderer.getDrawingBufferSize(this.buffer);
    const { house } = this.o;
    const cam = this.camera;
    const aspect = this.size.x / this.size.y;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    const { back, toGable } = this.origin;
    const start = (back ? Math.PI : 0) + toGable * this.o.turn;
    const az = start + this.turn;
    const target = new Vector3(0, house.ridge * 0.4, 0);
    // The title and the weather stand in the upper corners, where the roof leaves room.
    const foot = this.o.foot;
    const upper = Math.min(0.62, 1 - (2 * this.o.head) / this.size.y);
    const room = { x: 0.96, top: upper, low: foot ? (2 * foot) / this.size.y - 1 : -0.9 };
    const p = new Vector3();
    const dir = new Vector3();
    const el = this.o.tilt;
    const place = (a: number, dist: number) => {
      dir.set(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld();
    };
    // One distance that fits from every side, so the house only turns and never moves.
    const fit = `${aspect} ${room.low} ${room.top}`;
    if (this.fitted !== fit) {
      this.fitted = fit;
      this.dist = Math.max(house.length, house.depth) * 2;
      for (let i = 0; i < 6; i++) {
        let x = 0;
        let low = 9;
        let top = -9;
        for (let n = 0; n < 24; n++) {
          place((n * Math.PI) / 12, this.dist);
          for (const f of this.fitTo) {
            p.copy(f).project(cam);
            x = Math.max(x, Math.abs(p.x));
            low = Math.min(low, p.y);
            top = Math.max(top, p.y);
          }
        }
        this.lift = [low, top];
        this.dist *= Math.max(x / room.x, (top - low) / (room.top - room.low));
      }
    }
    const [low, top] = this.lift;
    // Up or down to the middle of the free room, without changing the view
    const e = cam.projectionMatrix.elements;
    e[9] -= (room.top + room.low) / 2 - (low + top) / 2;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    place(az, this.dist);

    const far = p.copy(dir).setY(0).normalize().multiplyScalar(-1e4).setY(0).project(cam);
    for (const m of this.shaders)
      if (m.uniforms.horizon) {
        (m.uniforms.size?.value as Vector2 | undefined)?.copy(this.buffer);
        m.uniforms.horizon.value = far.y;
        m.uniforms.aspect.value = aspect;
      }

    this.bends();
    this.look();
  }

  /** Finds the written values on the screen. */
  private look(): void {
    const p = new Vector3();
    const spots: Spots = {};
    for (const [k, sign] of Object.entries(this.signs) as [Spot, SignMesh][]) {
      p.copy(this.camera.position).sub(sign.corners[0]).normalize();
      // From the side a text gets too narrow to read. The two limits keep it from flickering.
      const seen = p.dot(sign.out) > (this.shown[k]?.seen ? 0.26 : 0.32);
      const xs: number[] = [];
      const ys: number[] = [];
      for (const c of sign.corners) {
        p.copy(c).project(this.camera);
        xs.push(((p.x + 1) / 2) * this.size.x);
        ys.push(((1 - p.y) / 2) * this.size.y);
      }
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      spots[k] = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, seen };
    }
    this.shown = spots;
    this.o.onSpots(spots);
  }

  /**
   * How far the glow of a cable can reach on each side, in pixels. On the inner side of a
   * tight bend it stops at the middle of the bend, or the glow would lie there many times.
   */
  private bends(): void {
    const p = new Vector3();
    for (const { dots, room } of this.cables) {
      const flat = dots.map((d) => {
        p.copy(d).project(this.camera);
        return [(p.x * this.size.x) / 2, (p.y * this.size.y) / 2];
      });
      for (let i = 1; i < flat.length - 1; i++) {
        const ax = flat[i][0] - flat[i - 1][0];
        const ay = flat[i][1] - flat[i - 1][1];
        const bx = flat[i + 1][0] - flat[i][0];
        const by = flat[i + 1][1] - flat[i][1];
        const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
        const radius =
          (Math.hypot(ax, ay) + Math.hypot(bx, by)) / 2 / Math.max(1e-4, Math.abs(turn));
        // Around a hairpin the outer side gets thin too, or it would spread like a fan.
        const outer = radius > 8 ? 99 : 2 + radius * 2;
        // The second corner of each pair lies to the left of the way.
        room.setX(i * 2, turn < 0 ? radius : outer);
        room.setX(i * 2 + 1, turn > 0 ? radius : outer);
      }
      room.needsUpdate = true;
    }
  }

  dispose(): void {
    this.stop();
    this.scene.traverse((x) => {
      const m = x as Mesh;
      m.geometry?.dispose();
      for (const one of [m.material].flat() as (Material & { map?: CanvasTexture })[]) {
        one?.map?.dispose();
        one?.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
