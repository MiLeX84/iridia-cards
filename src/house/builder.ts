import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  Vector3,
  type BufferGeometry as Geometry,
} from "three";

export type P3 = [number, number, number];
type Paint = Color | [lower: Color, upper: Color];

const cross = (a: Vector3, b: Vector3, c: Vector3) =>
  new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();

/** Collects flat faces with a colour per corner into one geometry, so the house is one draw call. */
export class Solids {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  /** Places what is added next. */
  matrix = new Matrix4();

  private face(points: Vector3[], colors: Color[]): void {
    const n = cross(points[0], points[1], points[2]);
    for (let i = 2; i < points.length; i++)
      for (const j of [0, i - 1, i]) {
        this.pos.push(...points[j].toArray());
        this.nor.push(n.x, n.y, n.z);
        this.col.push(colors[j].r, colors[j].g, colors[j].b);
      }
  }

  /** A flat face, corners counter-clockwise seen from outside. Two colours run from low to high. */
  poly(points: P3[], paint: Paint): void {
    const v = points.map((p) => new Vector3(...p).applyMatrix4(this.matrix));
    let colors: Color[];
    if (Array.isArray(paint)) {
      const ys = v.map((p) => p.y);
      const lo = Math.min(...ys);
      const span = Math.max(...ys) - lo || 1;
      colors = v.map((p) => paint[0].clone().lerp(paint[1], (p.y - lo) / span));
    } else colors = v.map(() => paint);
    this.face(v, colors);
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: Paint): void {
    const a: P3 = [x0, y0, z1];
    const b: P3 = [x1, y0, z1];
    const c: P3 = [x1, y1, z1];
    const d: P3 = [x0, y1, z1];
    const e: P3 = [x0, y0, z0];
    const f: P3 = [x1, y0, z0];
    const g: P3 = [x1, y1, z0];
    const h: P3 = [x0, y1, z0];
    for (const q of [
      [a, b, c, d],
      [f, e, h, g],
      [b, f, g, c],
      [e, a, d, h],
      [d, c, g, h],
      [e, f, b, a],
    ])
      this.poly(q, paint);
  }

  add(geometry: Geometry, at: Matrix4, color: Color): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new Matrix4().multiplyMatrices(this.matrix, at));
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(color.r, color.g, color.b);
    }
    g.dispose();
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
    return g;
  }
}

/** Collects rectangles with extra numbers per corner, for the shaders. */
export class Quads {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private more: Record<string, { size: number; data: number[] }> = {};
  matrix = new Matrix4();
  count = 0;

  /** Corners: lower left, lower right, upper right, upper left. */
  add(corners: [P3, P3, P3, P3], extra: Record<string, number | number[]> = {}): void {
    const v = corners.map((p) => new Vector3(...p).applyMatrix4(this.matrix));
    const n = cross(v[0], v[1], v[2]);
    const uv = [0, 0, 1, 0, 1, 1, 0, 1];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...v[i].toArray());
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(uv[i * 2], uv[i * 2 + 1]);
      for (const [k, x] of Object.entries(extra)) {
        const list = [x].flat();
        (this.more[k] ??= { size: list.length, data: [] }).data.push(...list);
      }
    }
    this.count++;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    for (const [k, { size, data }] of Object.entries(this.more))
      g.setAttribute(k, new BufferAttribute(new Float32Array(data), size));
    return g;
  }
}

/** Collects the neon edges. */
export class Edges {
  pos: number[] = [];
  col: number[] = [];
  matrix = new Matrix4();

  line(points: P3[], color: Color, closed = false): void {
    const v = points.map((p) => new Vector3(...p).applyMatrix4(this.matrix));
    if (closed) v.push(v[0]);
    for (let i = 1; i < v.length; i++) {
      this.pos.push(...v[i - 1].toArray(), ...v[i].toArray());
      this.col.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
  }
}
