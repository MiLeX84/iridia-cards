/**
 * Rain and snow. Every drop falls on its own: when it lands, the next one starts at a new
 * place with a new speed, length and brightness, so the eye finds no pattern to follow.
 */
import {
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import * as S from "./shaders";

export type Falling = "rain" | "snow";

export interface FallOptions {
  kind: Falling;
  /** How many fall at most. */
  most: number;
  /** The side of the square they fall on, and the height they start at. In metres. */
  spread: number;
  top: number;
  random?: () => number;
}

/** For each drop: x, y, z, how visible (0: not falling), length, width, speed, own phase. */
const PER = 8;
/** For each splash: x, z, age from 0 to 1, how visible. */
const RING = 4;
const RINGS = 90;
/** How long a splash lasts, in seconds. */
const SPLASH = 0.42;

/** Where everything is. Knows nothing about drawing. */
export class Fall {
  readonly drops: Float32Array;
  readonly rings = new Float32Array(RINGS * RING);
  /** How far the drops drift sideways for each metre down. */
  lean = 0;
  /** How many are in the air. */
  flying = 0;
  private time: number;
  private next = 0;
  private readonly random: () => number;

  constructor(readonly o: FallOptions) {
    this.random = o.random ?? Math.random;
    this.drops = new Float32Array(o.most * PER);
    this.time = this.random() * 1000;
    this.breeze();
  }

  /** Puts `count` drops in the air at once, as if they had been falling for a while. */
  fill(count: number): void {
    for (let i = 0; i < this.o.most; i++) {
      this.start(i, i < count);
      this.drops[i * PER + 1] = this.random() * this.o.top;
    }
    this.flying = Math.min(count, this.o.most);
  }

  /** Moves on by `dt` seconds. Above `goal` no new drop starts, so rain begins and ends softly. */
  step(dt: number, goal: number): void {
    const { drops: d, rings: r } = this;
    const snow = this.o.kind === "snow";
    this.time += dt;
    this.breeze();
    for (let i = 0; i < RINGS * RING; i += RING)
      if (r[i + 3] && (r[i + 2] += dt / SPLASH) >= 1) r[i + 3] = 0;
    let flying = 0;
    for (let i = 0; i < this.o.most; i++) {
      const at = i * PER;
      if (!d[at + 3]) {
        // Not all in the same moment
        if (i < goal && this.random() < dt * 1.5) this.start(i, true);
      } else {
        const down = d[at + 6] * dt;
        d[at + 1] -= down;
        d[at] -= down * this.lean;
        if (snow) {
          const own = d[at + 7];
          const t = this.time * (0.5 + (own % 1) * 0.7) + own;
          d[at] += Math.sin(t) * 0.45 * dt;
          d[at + 2] += Math.cos(t * 0.8) * 0.45 * dt;
        }
        if (d[at + 1] <= 0) {
          if (!snow && this.random() < 0.4) this.splash(d[at], d[at + 2], d[at + 3]);
          // What it fell too far counts for the next one, or slow pictures would bunch them up
          const over = d[at + 1] % 5;
          this.start(i, i < goal);
          d[at + 1] += over;
        }
      }
      if (d[at + 3]) flying++;
    }
    this.flying = flying;
  }

  /** Slow gusts whose lengths do not fit each other. */
  private breeze(): void {
    const t = this.time;
    this.lean = 0.1 + 0.035 * Math.sin(t * 0.23) + 0.025 * Math.sin(t * 0.61 + 1);
  }

  private start(i: number, on: boolean): void {
    const { random: any, o } = this;
    const at = i * PER;
    // Many small ones and a few large ones. Large ones fall faster.
    const big = any() ** 1.8;
    const snow = o.kind === "snow";
    this.drops.set(
      [
        (any() - 0.5) * o.spread,
        o.top + any() * (snow ? 0.6 : 3),
        (any() - 0.5) * o.spread,
        on ? (snow ? 0.45 + 0.5 * any() : 0.3 + 0.45 * big + 0.25 * any()) : 0,
        snow ? 0 : 0.35 + 0.5 * big + 0.25 * any(),
        snow ? 2.4 + 3.2 * big : 0.9 + 0.8 * big,
        snow ? 0.6 + 0.5 * big + 0.3 * any() : 9.5 + 4 * big + 2 * any(),
        any() * 100,
      ],
      at,
    );
  }

  private splash(x: number, z: number, light: number): void {
    this.rings.set([x, z, 0, light], this.next * RING);
    this.next = (this.next + 1) % RINGS;
  }
}

const quad = (n: number, per: number, data: Float32Array, names: [string, number][]) => {
  const g = new InstancedBufferGeometry();
  const corners = new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]);
  g.setAttribute("position", new BufferAttribute(corners, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n;
  // One array for each attribute, filled from `data` before each picture
  const parts = names.map(([name, size]) => {
    const a = new InstancedBufferAttribute(new Float32Array(n * size), size);
    a.setUsage(DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  });
  const write = () => {
    let from = 0;
    for (const a of parts) {
      const to = a.array as Float32Array;
      for (let i = 0; i < n; i++)
        for (let k = 0; k < a.itemSize; k++) to[i * a.itemSize + k] = data[i * per + from + k];
      a.needsUpdate = true;
      from += a.itemSize;
    }
  };
  return { g, write };
};

/** Draws a `Fall`. */
export class Weather extends Group {
  private readonly fall: Fall;
  private readonly writes: (() => void)[] = [];
  private readonly body: ShaderMaterial;
  private filled = false;

  constructor(o: FallOptions, light: number) {
    super();
    this.fall = new Fall(o);
    this.visible = false;
    const color = new Vector3(0.8, 0.85, 1);
    const look = { transparent: true, depthWrite: false, side: DoubleSide } as const;
    this.body = new ShaderMaterial({
      ...look,
      vertexShader: S.FALL_VERT,
      fragmentShader: o.kind === "snow" ? S.FLAKE_FRAG : S.DROP_FRAG,
      uniforms: {
        size: { value: new Vector2(1, 1) },
        ratio: { value: 1 },
        lean: { value: 0 },
        usual: { value: 1 },
        color: { value: color },
        light: { value: light },
      },
    });
    const add = (q: ReturnType<typeof quad>, m: ShaderMaterial, order: number) => {
      const mesh = new Mesh(q.g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.writes.push(q.write);
      this.add(mesh);
    };
    add(
      quad(o.most, PER, this.fall.drops, [
        ["at", 4],
        ["how", 2],
      ]),
      this.body,
      6,
    );
    if (o.kind === "rain")
      add(
        quad(RINGS, RING, this.fall.rings, [["ring", 4]]),
        new ShaderMaterial({
          ...look,
          vertexShader: S.SPLASH_VERT,
          fragmentShader: S.SPLASH_FRAG,
          uniforms: { color: { value: color }, light: { value: light } },
        }),
        5,
      );
  }

  /**
   * `share`: how much of it falls, 0 to 1. `size`: of the canvas, in real pixels, `ratio` of
   * them to one CSS pixel. `usual`: the distance at which the widths hold.
   */
  step(dt: number, share: number, size: Vector2, ratio: number, usual: number): void {
    const goal = Math.round(this.fall.o.most * share);
    // It already falls when the card opens
    if (!this.filled) this.fall.fill(goal);
    else if (goal || this.fall.flying) this.fall.step(dt, goal);
    this.filled = true;
    this.visible = this.fall.flying > 0;
    if (!this.visible) return;
    const u = this.body.uniforms;
    (u.size.value as Vector2).copy(size);
    u.ratio.value = ratio;
    u.usual.value = usual;
    u.lean.value = this.fall.lean;
    for (const w of this.writes) w();
  }
}
