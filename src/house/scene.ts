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
  CatmullRomCurve3,
  Color,
  ColorManagement,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LineSegments,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { Edges, Quads, Solids, type P3 } from "./builder";
import {
  layPanels,
  VIEWS,
  wallLength,
  type House,
  type Opening,
  type Sky,
  type Thing,
  type ThingKind,
  type View,
  type Wall,
} from "./model";
import * as S from "./shaders";

export type ColorName =
  | "tint"
  | "accent"
  | "edge"
  | "solar"
  | "grid"
  | "battery"
  | "home"
  | "car"
  | "lights"
  | "wall"
  | "roof"
  | "bay"
  | "door"
  | "paint"
  | "carTop";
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
  heatPump: boolean;
  night: boolean;
  sky: Sky;
  /** For each opening: how bright it is, 0 to 1. */
  lamps: number[];
}

export type Spot = "solar" | "grid" | "battery" | "home" | "car";
export type Spots = Partial<Record<Spot, { x: number; y: number }>>;

export interface SceneOptions {
  house: House;
  view: View;
  colors: Colors;
  /** Hours of movement: false draws only when something changes. */
  animate: boolean;
  /** Where the things are on the canvas, in pixels. */
  onSpots(spots: Spots): void;
}

/** Everything in the scene is plain sRGB. */
ColorManagement.enabled = false;

const TILE = 0.32;
const FOV = 34;
const rgb = (c: string) => new Color(c);
const blend = (a: Color, b: Color, k: number) => a.clone().lerp(b, k);

interface Flow {
  materials: ShaderMaterial[];
  amount(l: Live): number;
  speed: number;
}

export class HouseScene {
  private readonly o: SceneOptions;
  private readonly c: Record<ColorName, Color>;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.5, 400);
  private readonly shaders: ShaderMaterial[] = [];
  private readonly lines: LineMaterial[] = [];
  private readonly flows: Flow[] = [];
  private readonly spots: Partial<Record<Spot, Vector3>> = {};
  private readonly fitTo: Vector3[] = [];
  private readonly key = new DirectionalLight(0xffffff, 1);
  private readonly rim = new DirectionalLight(0xffffff, 1);
  private readonly sky = new HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly levels: { attribute: BufferAttribute; per: number[] }[] = [];
  private carParts: Object3D[] = [];
  private fans: Object3D[] = [];
  private bars: { mesh: Object3D; y0: number; h: number }[] = [];
  private rain?: LineSegments;
  private snow?: Points;
  private live?: Live;
  private lamps: number[] = [];
  private night = 0;
  private cloud = 0;
  private size = new Vector2(1, 1);
  private turn = 0;
  private tilt = 0;
  private turnGoal = 0;
  private tiltGoal = 0;
  private raf = 0;
  private last = 0;
  private time = 0;
  private running = false;
  private seen = "";

  constructor(canvas: HTMLCanvasElement, o: SceneOptions) {
    this.o = o;
    this.c = Object.fromEntries(Object.entries(o.colors).map(([k, v]) => [k, rgb(v)])) as Record<
      ColorName,
      Color
    >;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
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

  private build(): void {
    const c = this.c;
    const { house } = this.o;
    const { length: L, depth: D, wall: W, ridge: H } = house;

    const solids = new Solids();
    const edges = new Edges();
    const glass = new Quads();
    const pools = new Quads();
    const glassOf: number[] = [];

    this.walls(solids, edges);
    house.openings.forEach((o, i) => {
      const before = glass.count;
      this.opening(o, solids, edges, glass, pools);
      for (let k = before; k < glass.count; k++) glassOf.push(i);
    });
    const roof = this.roof(solids, edges);
    const panels = this.panels(solids);
    const things = new Group();
    for (const t of house.things) this.thing(t, solids, edges, things);

    const lit = new MeshLambertMaterial({ vertexColors: true });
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
    for (const l of this.neon(edges)) body.add(l);

    // The wet ground mirrors the house: the same things once more, upside down.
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
    this.weather();

    const reach = Math.max(L, D);
    this.key.position.set(0, 1, 0);
    this.scene.add(this.key, this.rim, this.sky);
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
        else if (x.name === "bar")
          this.bars.push({ mesh: x, y0: x.userData.y0 as number, h: x.userData.h as number });
      });
  }

  /** Remembers which corners belong to which opening, so its light can change. */
  private level(g: BufferGeometry, owner: number[]): void {
    this.levels.push({ attribute: g.getAttribute("level") as BufferAttribute, per: owner });
  }

  private walls(s: Solids, e: Edges): void {
    const c = this.c;
    const { length: L, depth: D, wall: W, ridge: H } = this.o.house;
    const paint: [Color, Color] = [blend(c.wall, c.tint, 0.42), c.wall];
    const plinth = blend(c.wall, c.tint, 0.78);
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
    e.matrix = new Matrix4();
    const x = L / 2 + 0.03;
    const z = D / 2 + 0.03;
    const cool = c.home;
    e.line(
      [
        [-x, 0.02, -z],
        [x, 0.02, -z],
        [x, 0.02, z],
        [-x, 0.02, z],
      ],
      cool,
      true,
    );
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      e.line(
        [
          [sx * x, 0, sz * z],
          [sx * x, W, sz * z],
        ],
        cool,
      );
  }

  private opening(o: Opening, s: Solids, e: Edges, glass: Quads, pools: Quads): void {
    const c = this.c;
    const { house } = this.o;
    // Openings that lie in a bay move out with it.
    const bay = house.openings.find(
      (b) =>
        b !== o && b.kind === "bay" && b.wall === o.wall && Math.abs(b.at - o.at) < b.width / 2,
    );
    const n = o.kind !== "bay" && bay ? bay.out : 0;
    const m = this.wallMatrix(o.wall);
    s.matrix = e.matrix = glass.matrix = pools.matrix = m;
    const x0 = o.at - o.width / 2;
    const x1 = o.at + o.width / 2;
    const y0 = o.sill;
    const y1 = o.sill + o.height;
    if (o.kind === "bay") {
      s.box(x0, x1, y0, y1, 0, o.out, [blend(c.bay, c.tint, 0.4), c.bay]);
      e.line(
        [
          [x0, y0, o.out],
          [x1, y0, o.out],
          [x1, y1, o.out],
          [x0, y1, o.out],
        ],
        c.home,
        true,
      );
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
    const g = n + 0.1;
    e.line(
      [
        [x0, y0, g],
        [x1, y0, g],
        [x1, y1, g],
        [x0, y1, g],
      ],
      blend(c.lights, c.accent, 0.35),
      true,
    );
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

  private roof(s: Solids, e: Edges): Mesh {
    const c = this.c;
    const { length: L } = this.o.house;
    const { verge, thick } = this.over;
    const S_ = this.slope;
    const tiles = new Quads();
    const black = blend(rgb("#07050f"), c.tint, 0.35);
    for (const side of ["front", "back"] as const) {
      const m = this.slopeMatrix(side);
      tiles.matrix = s.matrix = e.matrix = m;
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
      e.line(
        [
          [a, 0, 0.02],
          [b, 0, 0.02],
          [b, S_, 0.02],
          [a, S_, 0.02],
        ],
        c.accent,
        true,
      );
    }
    const g = tiles.build();
    const uv = g.getAttribute("uv") as BufferAttribute;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getX(i) * (L + 2 * verge)) / (TILE * 4), (uv.getY(i) * S_) / (TILE * 4));
    return new Mesh(g, new MeshLambertMaterial({ map: this.tileTexture() }));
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
        g.addColorStop(0.9, `#${blend(col, this.c.accent, 0.22).getHexString()}`);
        g.addColorStop(1, `#${col.clone().multiplyScalar(0.3).getHexString()}`);
        x.fillStyle = g;
        x.fillRect(at, r * step, step - 1.5, step);
        x.fillStyle = `#${col.clone().multiplyScalar(0.45).getHexString()}`;
        x.fillRect(at + step - 1.5, r * step, 1.5, step);
      }
    const t = new CanvasTexture(canvas);
    t.wrapS = t.wrapT = RepeatWrapping;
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
    let middle: Vector3 | undefined;
    for (const side of ["front", "back"] as const) {
      const rows = house.panels.filter((p) => p.side === side);
      if (!rows.length) continue;
      const m = this.slopeMatrix(side);
      q.matrix = s.matrix = m;
      for (const p of layPanels(rows, house.length, this.slope)) {
        s.box(p.x, p.x + p.w, p.y, p.y + p.h, 0.06, top - 0.004, rail);
        seed = (seed * 0.754877 + 0.56984) % 1;
        q.add(
          [
            [p.x, p.y, top],
            [p.x + p.w, p.y, top],
            [p.x + p.w, p.y + p.h, top],
            [p.x, p.y + p.h, top],
          ],
          { seed, size: [p.w, p.h] },
        );
      }
      middle ??= new Vector3(house.length / 2, this.slope * 0.55, top).applyMatrix4(m);
    }
    this.spots.solar = middle;
    const c = this.c;
    return new Mesh(
      q.build(),
      this.shader(S.PANEL_VERT, S.PANEL_FRAG, {
        sun: c.solar,
        sky: blend(c.accent, c.home, 0.5),
        cell: blend(rgb("#04030b"), c.tint, 0.12),
        power: 0,
        time: 0,
        night: 0,
      }),
    );
  }

  private hub(kind: ThingKind): Thing | undefined {
    return this.o.house.things.find((t) => t.kind === kind);
  }

  private thing(t: Thing, s: Solids, e: Edges, parts: Group): void {
    const c = this.c;
    const m = this.wallMatrix(t.wall);
    s.matrix = e.matrix = m;
    const white = blend(rgb("#e9e4f7"), c.tint, 0.12);
    const u = t.at;
    const outline = (x0: number, x1: number, y0: number, y1: number, z: number, col: Color) => {
      e.line(
        [
          [x0, y0, z],
          [x1, y0, z],
          [x1, y1, z],
          [x0, y1, z],
        ],
        col,
        true,
      );
      e.line(
        [
          [x0, y1, 0],
          [x0, y1, z],
        ],
        col,
      );
      e.line(
        [
          [x1, y1, 0],
          [x1, y1, z],
        ],
        col,
      );
    };
    if (t.kind === "battery") {
      const w = 0.42;
      const each = 0.29;
      for (let i = 0; i < 4; i++)
        s.box(u - w, u + w, 0.06 + i * each, 0.04 + (i + 1) * each, 0.05, 0.42, white);
      const top = 0.06 + 4 * each;
      s.box(u - w, u + w, top, top + 0.44, 0.05, 0.42, blend(white, c.tint, 0.18));
      outline(u - w, u + w, 0.06, top + 0.44, 0.43, c.battery);
      s.box(u - 0.07, u + 0.07, 0.12, top - 0.04, 0.42, 0.435, rgb("#0b0716"));
      const bar = new Mesh(new BoxGeometry(0.1, 1, 0.02), this.glow(c.battery));
      const at = this.on(t.wall, [u, 0, 0.445]);
      bar.applyMatrix4(new Matrix4().extractRotation(m));
      bar.position.set(at.x, 0.5, at.z);
      bar.name = "bar";
      bar.userData = { y0: 0.14, h: top - 0.2 };
      parts.add(bar);
      this.spots.battery = this.on(t.wall, [u, 0, 0.45]);
      this.fitTo.push(this.spots.battery);
    } else if (t.kind === "heat_pump") {
      const w = 0.5;
      s.box(u - w, u + w, 0.1, 0.95, 0.15, 0.5, white);
      outline(u - w, u + w, 0.1, 0.95, 0.51, c.home);
      const ring = new CylinderGeometry(0.34, 0.34, 0.02, 28);
      const face = new Matrix4().makeRotationX(Math.PI / 2);
      s.add(ring, face.setPosition(u - 0.1, 0.52, 0.5), rgb("#120c20"));
      const fan = new Group();
      for (let i = 0; i < 3; i++) {
        const blade = new Mesh(new BoxGeometry(0.07, 0.56, 0.012), this.glow(c.home));
        blade.rotation.z = (i * Math.PI) / 3;
        fan.add(blade);
      }
      const hold = new Group();
      hold.applyMatrix4(new Matrix4().extractRotation(m));
      hold.position.copy(this.on(t.wall, [u - 0.1, 0.52, 0.52]));
      fan.name = "fan";
      hold.add(fan);
      parts.add(hold);
    } else if (t.kind === "charger") {
      s.box(u - 0.14, u + 0.14, 0.95, 1.38, 0, 0.14, white);
      outline(u - 0.14, u + 0.14, 0.95, 1.38, 0.15, c.car);
      s.box(u - 0.08, u + 0.08, 1.1, 1.24, 0.14, 0.15, c.car);
    } else if (t.kind === "meter") {
      s.box(u - 0.16, u + 0.16, t.away, t.away + 0.4, 0, 0.14, blend(white, c.tint, 0.3));
      outline(u - 0.16, u + 0.16, t.away, t.away + 0.4, 0.15, c.grid);
    } else if (t.kind === "pole") {
      const wood = blend(rgb("#3a2a4d"), c.tint, 0.3);
      const h = this.poleHeight;
      s.add(
        new CylinderGeometry(0.09, 0.13, h, 10),
        new Matrix4().setPosition(u, h / 2, t.away),
        wood,
      );
      s.box(u - 0.75, u + 0.75, h - 0.55, h - 0.42, t.away - 0.06, t.away + 0.06, wood);
      for (const k of [-1, 1])
        e.line(
          [
            [u - 0.75, h - 0.42, t.away + k * 0.07],
            [u + 0.75, h - 0.42, t.away + k * 0.07],
          ],
          c.grid,
        );
      for (const x of [-0.65, 0, 0.65])
        s.box(u + x - 0.04, u + x + 0.04, h - 0.42, h - 0.24, t.away - 0.04, t.away + 0.04, c.grid);
      this.spots.grid = this.on(t.wall, [u, h, t.away]);
      this.fitTo.push(this.spots.grid, this.on(t.wall, [u, 0, t.away]));
    } else parts.add(this.car(t));
  }

  private get poleHeight(): number {
    return Math.max(5.2, this.o.house.wall + 2.8);
  }

  /** A small electric hatchback of 4.3 m, its nose at the left end seen from outside. */
  private car(t: Thing): Group {
    const c = this.c;
    const s = new Solids();
    const e = new Edges();
    const black = blend(rgb("#08060f"), c.tint, 0.2);
    // Slices from front to back: place, bottom, top, half width low, half width high
    const slices: [number, number, number, number, number][] = [
      [0, 0.34, 0.6, 0.62, 0.6],
      [0.1, 0.24, 0.74, 0.8, 0.74],
      [0.45, 0.2, 0.88, 0.9, 0.82],
      [1.1, 0.2, 1.0, 0.91, 0.86],
      [2.4, 0.2, 1.03, 0.91, 0.87],
      [3.8, 0.2, 1.08, 0.91, 0.85],
      [4.18, 0.28, 1.02, 0.86, 0.78],
      [4.27, 0.38, 0.8, 0.78, 0.76],
    ];
    const cabin: [number, number, number, number, number][] = [
      [1.0, 0.98, 0.99, 0.83, 0.8],
      [1.95, 1.0, 1.5, 0.84, 0.62],
      [2.5, 1.0, 1.57, 0.85, 0.64],
      [3.6, 1.05, 1.47, 0.84, 0.6],
      [4.12, 1.03, 1.06, 0.8, 0.74],
    ];
    const loft = (
      list: [number, number, number, number, number][],
      sides: Color,
      tops: (i: number) => Color,
    ) => {
      list.slice(1).forEach((b, i) => {
        const a = list[i];
        for (const k of [1, -1]) {
          const side: P3[] = [
            [a[0], a[1], k * a[3]],
            [b[0], b[1], k * b[3]],
            [b[0], b[2], k * b[4]],
            [a[0], a[2], k * a[4]],
          ];
          s.poly(k > 0 ? side : side.reverse(), sides);
        }
        s.poly(
          [
            [a[0], a[2], a[4]],
            [b[0], b[2], b[4]],
            [b[0], b[2], -b[4]],
            [a[0], a[2], -a[4]],
          ],
          tops(i),
        );
      });
      const [a] = list;
      const z = list[list.length - 1];
      s.poly(
        [
          [a[0], a[1], -a[3]],
          [a[0], a[1], a[3]],
          [a[0], a[2], a[4]],
          [a[0], a[2], -a[4]],
        ],
        sides,
      );
      s.poly(
        [
          [z[0], z[1], z[3]],
          [z[0], z[1], -z[3]],
          [z[0], z[2], -z[4]],
          [z[0], z[2], z[4]],
        ],
        sides,
      );
    };
    loft(slices, c.paint, (i) => (i < 3 ? c.carTop : c.paint));
    const pane = blend(blend(rgb("#120b26"), c.tint, 0.4), c.accent, 0.14);
    loft(cabin, pane, (i) => (i === 0 || i === 3 ? pane : c.carTop));
    // Pillars, so the windows read as windows
    for (const k of [0.86, -0.86]) {
      e.line(
        [
          [1.0, 0.99, k * 0.96],
          [1.95, 1.5, k * 0.73],
          [2.5, 1.57, k * 0.75],
          [3.6, 1.47, k * 0.71],
          [4.12, 1.06, k * 0.9],
        ],
        c.car,
      );
      e.line(
        [
          [0.45, 0.88, k * 0.97],
          [1.1, 1.0, k * 1.01],
          [3.8, 1.08, k],
          [4.18, 1.02, k * 0.92],
        ],
        c.car,
      );
      e.line(
        [
          [0.45, 0.2, k * 1.05],
          [3.9, 0.2, k * 1.06],
        ],
        c.car,
      );
    }
    e.line(
      [
        [0.05, 0.66, 0.68],
        [0.05, 0.66, -0.68],
      ],
      rgb("#f4f6ff"),
    );
    e.line(
      [
        [4.25, 0.92, 0.74],
        [4.25, 0.92, -0.74],
      ],
      rgb("#ff4d6d"),
    );
    for (const x of [0.8, 3.45])
      for (const k of [1, -1]) {
        const turn = new Matrix4().makeRotationX(Math.PI / 2);
        s.add(
          new CylinderGeometry(0.35, 0.35, 0.24, 24),
          turn.clone().setPosition(x, 0.35, k * 0.82),
          black,
        );
        s.add(
          new CylinderGeometry(0.23, 0.23, 0.26, 7),
          turn.clone().setPosition(x, 0.35, k * 0.82),
          blend(black, rgb("#cfc6ea"), 0.45),
        );
        s.add(
          new TorusGeometry(0.27, 0.014, 6, 28),
          new Matrix4().setPosition(x, 0.35, k * 0.95),
          c.car,
        );
      }
    const g = new Group();
    g.add(new Mesh(s.build(), new MeshLambertMaterial({ vertexColors: true })), ...this.neon(e));
    g.applyMatrix4(
      this.wallMatrix(t.wall).multiply(
        new Matrix4().makeTranslation(t.at - 2.13, 0, t.away + 0.95),
      ),
    );
    g.name = "car";
    this.spots.car = this.on(t.wall, [t.at + 0.3, 1.62, t.away + 0.95]);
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

  /** The edges, crisp and with a soft halo. */
  private neon(e: Edges): LineSegments2[] {
    if (!e.pos.length) return [];
    const g = new LineSegmentsGeometry();
    g.setPositions(e.pos);
    g.setColors(e.col);
    return [
      [1.7, 1, false],
      [4, 0.1, true],
      [7.5, 0.06, true],
      [12, 0.035, true],
    ].map(([linewidth, opacity, halo]) => {
      const m = new LineMaterial({
        linewidth: linewidth as number,
        opacity: opacity as number,
        vertexColors: true,
        transparent: !!halo,
        depthWrite: !halo,
        blending: halo ? AdditiveBlending : NormalBlending,
      });
      this.lines.push(m);
      const l = new LineSegments2(g, m);
      if (halo) l.renderOrder = 4;
      return l;
    });
  }

  private background(): void {
    const c = this.c;
    const top = blend(rgb("#04020c"), c.tint, 0.42);
    const sky = new Mesh(
      new PlaneGeometry(2, 2),
      this.shader(
        S.SKY_VERT,
        S.SKY_FRAG,
        {
          aspect: 1,
          horizon: 0,
          night: 0,
          cloud: 0,
          time: 0,
          yaw: 0,
          sunX: 0,
          sunR: 0.4,
          top,
          mid: blend(c.tint, c.accent, 0.24),
          glow: blend(blend(c.accent, c.home, 0.3), c.tint, 0.38),
          sunA: blend(c.solar, rgb("#ffe98a"), 0.45),
          sunB: c.accent,
          moon: blend(c.battery, rgb("#ffffff"), 0.35),
          line: c.accent,
        },
        { depthTest: false, depthWrite: false },
      ),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    const { length: L, depth: D } = this.o.house;
    const ground = new Mesh(
      new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
      this.shader(
        S.GROUND_VERT,
        S.GROUND_FRAG,
        {
          base: blend(rgb("#05030d"), c.tint, 0.42),
          line: blend(c.accent, c.home, 0.4),
          glow: blend(blend(c.accent, c.home, 0.3), c.tint, 0.38),
          eye: new Vector3(),
          half_: new Vector2(L / 2, D / 2),
          wet: 1,
          night: 0,
          reach: Math.max(L, D) * 4,
        },
        { transparent: true },
      ),
    );
    ground.renderOrder = 1;
    this.scene.add(sky, ground);
  }

  // ── Power lines ──────────────────────────────────────────────────────────

  private wire(
    points: Vector3[],
    color: Color,
    amount: Flow["amount"],
    tension = 0.04,
    r = 0.028,
  ): void {
    const curve = new CatmullRomCurve3(points, false, "catmullrom", tension);
    const len = curve.getLength();
    const make = (halo: number, radius: number) =>
      new Mesh(
        new TubeGeometry(curve, Math.min(220, Math.ceil(len * 14)), radius, halo ? 10 : 6),
        this.shader(
          S.FLOW_VERT,
          S.FLOW_FRAG,
          { color, len, time: 0, speed: 1, on: 0, halo, dir: 1 },
          halo
            ? { transparent: true, depthWrite: false, blending: AdditiveBlending }
            : { side: DoubleSide },
        ),
      );
    const meshes = [make(0, r), make(1, r * 5.5)];
    meshes[1].renderOrder = 5;
    this.scene.add(...meshes);
    this.flows.push({
      materials: meshes.map((m) => m.material as ShaderMaterial),
      amount,
      speed: 0,
    });
  }

  private wires(): void {
    const { house } = this.o;
    const c = this.c;
    const { length: L, wall: W } = house;
    const battery = this.hub("battery");
    const meter = this.hub("meter");
    const pole = this.hub("pole");
    const charger = this.hub("charger");
    const car = this.hub("car");
    const long = VIEWS[this.o.view].find((w) => w === "front" || w === "back")!;
    const gable = VIEWS[this.o.view].find((w) => w === "left" || w === "right")!;
    const any = battery ?? meter ?? charger;
    // Everything meets here: the inverter, or else the meter.
    const side = any?.wall ?? gable;
    const at = battery?.at ?? meter?.at ?? wallLength(house, side) / 2;
    const z = battery ? 0.46 : 0.17;
    const hubY = battery ? 1.42 : (meter?.away ?? 1.5) - 0.02;
    const hub = this.on(side, [at, hubY, z]);

    // From the panels over the edge of the roof and down the wall
    const row = house.panels[0];
    if (row) {
      const m = this.slopeMatrix(row.side as "front" | "back");
      const onRoof = (x: number, y: number, up: number) => new Vector3(x, y, up).applyMatrix4(m);
      const wm = this.wallMatrix(side);
      const local = new Vector3();
      const s = this.slope;
      // The end of the roof that is nearest to the inverter
      const x = onRoof(0, 0, 0).distanceTo(hub) < onRoof(L, 0, 0).distanceTo(hub) ? 0 : L;
      const outward = x === 0 ? -1 : 1;
      const edge = x + outward * (this.over.verge + 0.06);
      const y = s * 0.42;
      const points = [
        onRoof(L / 2, y, 0.2),
        onRoof(x - outward * 0.5, y, 0.2),
        onRoof(edge, y, 0.16),
      ];
      if (side === "left" || side === "right") {
        const p = onRoof(edge, y, -0.1);
        local.copy(p).applyMatrix4(wm.clone().invert());
        points.push(
          p,
          this.on(side, [local.x, local.y - 0.3, 0.1]),
          this.on(side, [at, W * 0.82, 0.1]),
        );
      } else points.push(this.on(side, [at, W * 0.8, 0.1]));
      points.push(this.on(side, [at, hubY + 0.5, 0.3]), hub);
      this.wire(points, c.solar, (l) => l.solar);
    }

    // Into the house, along the foot of the wall that is in view
    const door = house.openings
      .filter((o) => o.wall === long && o.kind !== "bay")
      .sort((a, b) => Math.abs(a.at - L * 0.45) - Math.abs(b.at - L * 0.45))[0];
    const u = door ? door.at + door.width / 2 + 0.3 : L / 2;
    const fromLeft = VIEWS[this.o.view][0] === long;
    const corner = fromLeft ? L : 0;
    const end = this.on(long, [u, 1.15, 0.05]);
    const path = [hub.clone()];
    if (side === gable) {
      const low = 0.3;
      const first = fromLeft ? -0.12 : wallLength(house, gable) + 0.12;
      path.push(
        this.on(side, [at + (first < 0 ? -0.55 : 0.55), hubY, 0.3]),
        this.on(side, [at + (first < 0 ? -0.55 : 0.55), low, 0.12]),
        this.on(side, [first, low, 0.12]),
      );
    }
    path.push(
      this.on(long, [corner + (corner ? -0.3 : 0.3), 0.3, 0.12]),
      this.on(long, [u, 0.3, 0.12]),
      end,
    );
    this.wire(path, c.home, (l) => l.home);
    const box = new Mesh(new BoxGeometry(0.26, 0.34, 0.1), this.glow(blend(c.home, c.tint, 0.25)));
    box.applyMatrix4(new Matrix4().extractRotation(this.wallMatrix(long)));
    box.position.copy(end);
    this.scene.add(box);
    this.spots.home = this.on(long, [u, 1.15, 0.05]);

    if (meter) {
      const m = this.on(meter.wall, [meter.at, meter.away + 0.4, 0.1]);
      if (battery)
        this.wire(
          [
            this.on(meter.wall, [meter.at, meter.away, 0.14]),
            this.on(meter.wall, [meter.at, 1.75, 0.14]),
            this.on(side, [at + Math.sign(meter.at - at) * 0.2, 1.75, 0.2]),
            hub,
          ],
          c.grid,
          (l) => l.grid,
        );
      if (pole) {
        const top = this.on(pole.wall, [pole.at, this.poleHeight - 0.24, pole.away]);
        const sag = (a: Vector3, b: Vector3, by: number) =>
          [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => {
            const p = a.clone().lerp(b, k);
            p.y -= by * 4 * k * (1 - k);
            return p;
          });
        this.wire(sag(top, m, 0.45), c.grid, (l) => l.grid, 0.5);
        // On to the next pole, out of the picture
        const away = this.on(pole.wall, [
          pole.at + (fromLeft ? 26 : -26),
          this.poleHeight + 0.4,
          pole.away + 16,
        ]);
        this.wire(sag(away, top, 1.4), c.grid, (l) => l.grid, 0.5, 0.02);
      }
    }

    if (charger) {
      const box = this.on(charger.wall, [charger.at, 0.95, 0.1]);
      const dir = Math.sign(charger.at - at) || 1;
      this.wire(
        [
          hub.clone(),
          this.on(side, [at + dir * 0.5, hubY - 0.1, 0.3]),
          this.on(side, [at + dir * 0.55, 0.2, 0.62]),
          this.on(charger.wall, [charger.at - dir * 0.2, 0.2, 0.62]),
          this.on(charger.wall, [charger.at, 0.5, 0.12]),
          box,
        ],
        c.car,
        (l) => (l.carHere ? l.car : 0),
      );
      if (car) {
        const before = this.scene.children.length;
        const port = this.on(car.wall, [car.at + 1.55, 0.86, car.away + 0.06]);
        const mid = box.clone().lerp(port, 0.5);
        mid.y = 0.12;
        this.wire(
          [this.on(charger.wall, [charger.at, 1.0, 0.16]), mid, port],
          c.car,
          (l) => l.car,
          0.5,
        );
        this.carParts.push(...this.scene.children.slice(before));
      }
    }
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
    for (const l of this.lines) l.resolution.set(width, height);
    this.seen = "";
    this.draw();
  }

  /** Turns the house: in radians, added to where it stands. */
  drag(dx: number, dy: number): void {
    this.turnGoal += dx;
    this.tiltGoal = Math.max(-0.12, Math.min(0.75, this.tiltGoal + dy));
    this.draw();
  }

  /** Back to the first view. */
  reset(): void {
    this.turnGoal = Math.round(this.turnGoal / (2 * Math.PI)) * 2 * Math.PI;
    this.tiltGoal = 0;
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
    // Thirty frames a second look smooth here and spare the battery of a phone.
    const quiet = !this.busy();
    const wait = quiet ? 95 : 30;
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
      Math.abs(this.turnGoal - this.turn) + Math.abs(this.tiltGoal - this.tilt) > 0.001 ||
      l.sky === "rain" ||
      l.sky === "snow" ||
      l.heatPump ||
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
    this.tilt += (this.tiltGoal - this.tilt) * k;
    const slow = this.o.animate ? ease(2.5) : 1;
    this.night += ((l.night ? 1 : 0) - this.night) * (dt ? slow : 0);
    this.cloud += ((l.sky === "clear" ? 0 : 1) - this.cloud) * (dt ? slow : 0);
    this.light(l, dt ? slow : 0);
    this.aim();

    for (const m of this.shaders) {
      const u = m.uniforms;
      if (u.time) u.time.value = this.time;
      if (u.night) u.night.value = this.night;
      if (u.cloud) u.cloud.value = this.cloud;
      if (u.power) u.power.value = l.solar < l.least ? 0 : Math.min(1, l.solar / 6000);
      if (u.eye) (u.eye.value as Vector3).copy(this.camera.position);
    }
    for (const f of this.flows) {
      const w = f.amount(l);
      const on = Math.abs(w) >= l.least;
      const goal = on ? 0.35 + 1.1 * Math.min(1, Math.sqrt(Math.abs(w) / 7000)) : 0;
      for (const m of f.materials) {
        m.uniforms.on.value = on ? 1 : 0;
        m.uniforms.dir.value = w < 0 ? -1 : 1;
        m.uniforms.speed.value = goal;
      }
    }
    for (const p of this.carParts) p.visible = l.carHere;
    for (const f of this.fans) if (l.heatPump) f.rotation.z -= dt * 7;
    for (const b of this.bars) {
      const share = Math.max(0.02, (l.level ?? 50) / 100);
      b.mesh.scale.y = b.h * share;
      b.mesh.position.y = b.y0 + (b.h * share) / 2;
    }
    if (this.rain) this.rain.visible = l.sky === "rain";
    if (this.snow) this.snow.visible = l.sky === "snow";

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    return (
      Math.abs(this.turnGoal - this.turn) + Math.abs(this.tiltGoal - this.tilt) > 0.001 ||
      Math.abs((l.night ? 1 : 0) - this.night) > 0.01
    );
  }

  private light(l: Live, k: number): void {
    const n = this.night;
    const c = this.c;
    const white = rgb("#ffffff");
    this.sky.color.copy(blend(blend(white, c.accent, 0.22), blend(c.home, c.accent, 0.3), n));
    this.sky.groundColor.copy(blend(c.tint, c.accent, 0.45));
    this.sky.intensity = (1.9 - 0.45 * n) * (1 - 0.12 * this.cloud);
    this.key.color.copy(blend(blend(white, c.solar, 0.25), blend(c.battery, c.home, 0.5), n));
    this.key.intensity = (1.7 - 0.7 * n) * (1 - 0.45 * this.cloud);
    this.rim.color.copy(blend(c.accent, c.solar, 0.3 * (1 - n)));
    this.rim.intensity = 1.5 - 0.6 * n;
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
    const key = `${this.turn.toFixed(4)} ${this.tilt.toFixed(4)} ${this.size.x} ${this.size.y}`;
    if (key === this.seen) return;
    this.seen = key;
    const { house, view } = this.o;
    const cam = this.camera;
    const aspect = this.size.x / this.size.y;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    const [a, b] = VIEWS[view];
    const back = a === "back" || b === "back";
    const right = a === "right" || b === "right";
    const start = (back ? Math.PI : 0) + (back === right ? -1 : 1) * 0.66;
    const az = start + this.turn;
    const el = 0.135 + this.tilt;
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const target = new Vector3(0, house.ridge * 0.42, 0);
    let dist = Math.max(house.length, house.depth) * 2;
    // Steps back until everything fits, and puts it in the middle.
    const want = { x: 0.9, top: 0.44, low: this.size.x > 600 ? -0.66 : -0.78 };
    const p = new Vector3();
    const place = () => {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld();
    };
    for (let i = 0; i < 14; i++) {
      place();
      let x0 = 9;
      let x1 = -9;
      let y0 = 9;
      let y1 = -9;
      for (const f of this.fitTo) {
        p.copy(f).project(cam);
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      const k = Math.max((x1 - x0) / (2 * want.x), (y1 - y0) / (want.top - want.low));
      const half = Math.tan((FOV * Math.PI) / 360) * dist;
      const e = cam.matrixWorld.elements;
      const sx = ((x0 + x1) / 2) * half * aspect;
      const sy = ((y0 + y1) / 2 - (want.top + want.low) / 2) * half;
      target.x += e[0] * sx + e[4] * sy;
      target.y += e[1] * sx + e[5] * sy;
      target.z += e[2] * sx + e[6] * sy;
      dist *= k;
    }
    place();

    const toGable = back === right ? -1 : 1;
    // Light comes from beside the camera, and the glow from behind the house.
    this.key.position
      .copy(dir)
      .applyAxisAngle(new Vector3(0, 1, 0), 0.1 * toGable)
      .setY(0.75);
    this.rim.position
      .copy(dir)
      .negate()
      .applyAxisAngle(new Vector3(0, 1, 0), 0.9 * toGable)
      .setY(0.35);

    const far = p.copy(dir).setY(0).normalize().multiplyScalar(-1e4).setY(0).project(cam);
    for (const m of this.shaders)
      if (m.uniforms.horizon) {
        m.uniforms.horizon.value = far.y;
        m.uniforms.aspect.value = aspect;
        m.uniforms.yaw.value = this.turn;
        m.uniforms.sunR.value = Math.min(0.32, aspect * 0.4);
        m.uniforms.sunX.value =
          aspect * 0.24 * (a === "front" || a === "back" ? 1 : -1) + Math.sin(this.turn) * 0.3;
      }

    const spots: Spots = {};
    for (const [k, v] of Object.entries(this.spots) as [Spot, Vector3][]) {
      p.copy(v).project(cam);
      spots[k] = { x: ((p.x + 1) / 2) * this.size.x, y: ((1 - p.y) / 2) * this.size.y };
    }
    this.o.onSpots(spots);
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
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
