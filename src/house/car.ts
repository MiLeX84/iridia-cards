import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type Color,
  type Material,
} from "three";

type Curve = (x: number) => number;

/** A smooth curve through points that never swings past them. */
export function through(points: [x: number, y: number][]): Curve {
  const n = points.length;
  const d = points.slice(1).map((p, i) => (p[1] - points[i][1]) / (p[0] - points[i][0]));
  const m = points.map((_, i) =>
    i === 0
      ? d[0]
      : i === n - 1
        ? d[n - 2]
        : d[i - 1] * d[i] <= 0
          ? 0
          : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
  );
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    const i = points.findIndex((p) => p[0] > x) - 1;
    const h = points[i + 1][0] - points[i][0];
    const t = (x - points[i][0]) / h;
    const a = 1 - t;
    return (
      points[i][1] * (1 + 2 * t) * a * a +
      points[i + 1][1] * (3 - 2 * t) * t * t +
      h * (m[i] * t * a * a - m[i + 1] * t * t * a)
    );
  };
}

export const CAR_LENGTH = 4.27;
const WHEELS = [0.79, 3.5];

// The shape of a small electric hatchback, seen from the side and from above. Metres from the nose.
const TOP = through([
  [0, 0.66],
  [0.05, 0.76],
  [0.18, 0.85],
  [0.5, 0.945],
  [0.98, 1.03],
  [1.45, 1.29],
  [1.95, 1.5],
  [2.45, 1.565],
  [3.1, 1.545],
  [3.68, 1.45],
  [3.92, 1.29],
  [4.1, 1.12],
  [4.2, 1.03],
  [4.27, 0.9],
]);
const BELT = through([
  [0, 0.6],
  [0.05, 0.69],
  [0.18, 0.77],
  [0.5, 0.855],
  [1, 0.93],
  [2, 0.97],
  [3.1, 1.02],
  [3.8, 1.07],
  [4.1, 1.03],
  [4.2, 0.95],
  [4.27, 0.84],
]);
const WIDE = through([
  [0, 0.5],
  [0.04, 0.62],
  [0.12, 0.73],
  [0.3, 0.83],
  [0.6, 0.885],
  [1, 0.9],
  [3.3, 0.905],
  [3.8, 0.88],
  [4.08, 0.82],
  [4.2, 0.74],
  [4.27, 0.62],
]);
const LOW = through([
  [0, 0.3],
  [0.1, 0.22],
  [0.4, 0.17],
  [3.8, 0.18],
  [4.15, 0.26],
  [4.27, 0.36],
]);
/** Half the width of the roof, or of the bonnet where there is no roof. */
const ROOF = through([
  [0, 0.4],
  [0.04, 0.5],
  [0.12, 0.6],
  [0.3, 0.7],
  [0.6, 0.75],
  [1, 0.745],
  [1.5, 0.66],
  [2, 0.6],
  [3, 0.585],
  [3.7, 0.57],
  [4, 0.61],
  [4.27, 0.52],
]);

const ROOF_STEPS = 6;
const WINDOW_STEPS = 5;
const SIDE_STEPS = 9;
const HALF = ROOF_STEPS + WINDOW_STEPS + SIDE_STEPS;

/** A point on the skin: row 0 is the middle of the roof, the last row is below the door. */
function skin(at: number, row: number): Vector3 {
  // The back edge of the rear window leans, so the rows lean with it
  const lean = Math.max(0, Math.min(1, (row - ROOF_STEPS) / WINDOW_STEPS));
  const ease = Math.max(0, Math.min(1, (row - ROOF_STEPS - WINDOW_STEPS) / 5));
  const x = at + 0.26 * lean * (1 - ease) * Math.exp(-(((at - 3.4) / 0.34) ** 2));
  const top = TOP(x);
  const belt = BELT(x);
  const wide = WIDE(x);
  const roof = ROOF(x);
  const crown = 0.035 + 0.03 * Math.min(1, x);
  const edge = Math.max(belt + 0.012, top - crown);
  if (row <= ROOF_STEPS) {
    const t = row / ROOF_STEPS;
    return new Vector3(x, top - (top - edge) * t ** 2.4, roof * t);
  }
  if (row <= ROOF_STEPS + WINDOW_STEPS) {
    const t = (row - ROOF_STEPS) / WINDOW_STEPS;
    // Glass bulges a little
    return new Vector3(
      x,
      edge + (belt - edge) * t,
      roof + (wide * 0.955 - roof) * t + 0.03 * Math.sin(Math.PI * t),
    );
  }
  const t = (row - ROOF_STEPS - WINDOW_STEPS) / SIDE_STEPS;
  const low = LOW(x);
  // A shoulder below the windows, the widest place at the hips, and in again at the bottom
  const out = 0.955 + 0.045 * Math.sin(Math.min(1, t * 2.2) * (Math.PI / 2)) - 0.075 * t ** 3;
  const crease = 0.008 * Math.exp(-(((t - 0.36) / 0.06) ** 2));
  return new Vector3(x, belt + (low - belt) * t, wide * (out - crease));
}

const PAINT = 0;
const GLASS = 1;
const ROOFTOP = 2;
const TRIM = 3;

function part(x: number, row: number): number {
  if (row < ROOF_STEPS) {
    if (x < 0.98) return PAINT;
    if (x < 1.95) return GLASS;
    if (x < 3.72) return ROOFTOP;
    return x < 4.08 ? GLASS : PAINT;
  }
  if (row < ROOF_STEPS + WINDOW_STEPS) {
    if (x < 1.08) return PAINT;
    if (x > 2.36 && x < 2.45) return ROOFTOP;
    return x < 3.4 ? GLASS : PAINT;
  }
  return row >= HALF - 2 ? TRIM : PAINT;
}

function body(): BufferGeometry {
  const fixed = [
    0, 0.015, 0.04, 0.08, 0.1, 0.13, 0.98, 1.08, 1.95, 2.36, 2.45, 3.4, 3.72, 4.08, 4.15, 4.2, 4.24,
    4.27,
  ];
  const xs = [...fixed];
  for (let x = 0.2; x < 4.05; x += 0.095)
    if (fixed.every((f) => Math.abs(f - x) > 0.04)) xs.push(x);
  xs.sort((a, b) => a - b);
  const rows = HALF * 2 + 1;
  const pos: number[] = [];
  for (const x of xs)
    for (let j = -HALF; j <= HALF; j++) {
      const p = skin(x, Math.abs(j));
      pos.push(p.x, p.y, j < 0 ? -p.z : p.z);
    }
  const groups: number[][] = [[], [], [], []];
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < rows - 1; j++) {
      const row = j < HALF ? HALF - 1 - j : j - HALF;
      const a = i * rows + j;
      const b = a + rows;
      groups[part((xs[i] + xs[i + 1]) / 2, row)].push(a, a + 1, b, b, a + 1, b + 1);
    }
  // Nose and tail
  for (const [i, back] of [
    [0, false],
    [xs.length - 1, true],
  ] as const) {
    const at = i * rows;
    for (let j = 1; j < rows - 1; j++)
      groups[PAINT].push(at, ...(back ? [at + j, at + j + 1] : [at + j + 1, at + j]));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(groups.flat());
  g.computeVertexNormals();
  let start = 0;
  groups.forEach((list, k) => {
    g.addGroup(start, list.length, k);
    start += list.length;
  });
  return g;
}

/** A narrow band that follows the skin, for the lamps. */
function band(x0: number, x1: number, row0: number, row1: number, side: 1 | -1): BufferGeometry {
  const n = 10;
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    for (const row of [row0, row1]) {
      const p = skin(x, row);
      const a = skin(x + 0.01, row).sub(p);
      const b = skin(x, row + 0.1).sub(p);
      p.addScaledVector(a.cross(b).normalize(), -0.006);
      pos.push(p.x, p.y, p.z * side);
    }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  return g;
}

/** The car, its nose at x = 0 and its middle at z = 0. Colours are linear. */
export function buildCar(paint: Color, top: Color, light: Color): Group {
  const gloss = (color: Color, roughness: number, metalness = 0) =>
    new MeshPhysicalMaterial({
      color,
      roughness,
      metalness,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    });
  const matt = new MeshStandardMaterial({ color: 0x08070c, roughness: 0.85 });
  const rubber = new MeshStandardMaterial({ color: 0x07070a, roughness: 0.9 });
  const metal = new MeshStandardMaterial({ color: 0xb9b7c6, roughness: 0.28, metalness: 0.9 });
  const skinOf: Material[] = [
    gloss(paint, 0.42, 0.25),
    new MeshStandardMaterial({ color: top.clone().multiplyScalar(0.5), roughness: 0.34 }),
    gloss(top, 0.3),
    matt,
  ];
  const g = new Group();
  const add = (geometry: BufferGeometry, material: Material | Material[], x = 0, y = 0, z = 0) => {
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(body(), skinOf);

  const white = new MeshBasicMaterial({ color: light, side: 2 });
  const red = new MeshBasicMaterial({ color: 0xff2238, side: 2 });
  const belt = ROOF_STEPS + WINDOW_STEPS;
  for (const side of [1, -1] as const) {
    // Lamps: a dark lens with a bright lower edge, and an upright light in the corner
    add(band(0.045, 0.6, belt + 0.35, belt + 2.1, side), skinOf[GLASS]);
    add(band(0.05, 0.6, belt + 1.9, belt + 2.15, side), white);
    add(band(0.05, 0.6, belt + 0.3, belt + 0.45, side), white);
    add(band(0.2, 0.32, belt + 0.9, belt + 1.6, side), white);
    add(band(0.05, 0.085, belt + 4.6, belt + 7, side), white);
    add(band(4.03, 4.262, belt + 0.6, belt + 1.7, side), red);
    // Mirror
    const mirror = add(new SphereGeometry(0.1, 14, 10), skinOf[2], 1.38, 1.0, side * 0.985);
    mirror.scale.set(0.7, 0.62, 1.05);
  }
  add(new BoxGeometry(0.012, 0.014, 0.98), white, -0.004, 0.585, 0);
  add(new BoxGeometry(0.012, 0.03, 1.1), red, 4.272, 0.83, 0);
  add(new BoxGeometry(0.03, 0.12, 0.86), matt, 0.004, 0.36, 0);
  add(new BoxGeometry(0.03, 0.12, 1.1), matt, 4.262, 0.45, 0);

  add(new BoxGeometry(3.7, 0.16, 1.5), matt, 2.13, 0.2, 0);
  // A soft dark patch, because the main light does not reach below the car
  const patch = new Mesh(
    new PlaneGeometry(5, 2.5).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        "varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "varying vec2 u; void main() { vec2 d = smoothstep(vec2(0.0), vec2(0.17, 0.32), min(u, 1.0 - u)); gl_FragColor = vec4(0.01, 0.0, 0.04, 0.78 * d.x * d.y); }",
    }),
  );
  patch.position.set(2.13, 0.018, 0);
  patch.renderOrder = 3;
  g.add(patch);

  // Wheels: a round tyre, a dish and five double spokes
  const tyre = new LatheGeometry(
    [
      [0.235, -0.1],
      [0.3, -0.112],
      [0.335, -0.095],
      [0.345, -0.05],
      [0.345, 0.05],
      [0.335, 0.095],
      [0.3, 0.112],
      [0.235, 0.1],
    ].map(([r, y]) => new Vector2(r, y)),
    40,
  ).rotateX(Math.PI / 2);
  const arch = new CylinderGeometry(0.405, 0.405, 0.03, 40).rotateX(Math.PI / 2);
  const dish = new CylinderGeometry(0.24, 0.24, 0.15, 32).rotateX(Math.PI / 2);
  const spoke = new BoxGeometry(0.028, 0.215, 0.02).translate(0, 0.125, 0);
  const hub = new CylinderGeometry(0.045, 0.045, 0.03, 20).rotateX(Math.PI / 2);
  const rim = new LatheGeometry(
    [
      [0.212, 0],
      [0.212, 0.016],
      [0.24, 0.016],
      [0.24, 0],
    ].map(([r, y]) => new Vector2(r, y)),
    40,
  ).rotateX(Math.PI / 2);
  for (const x of WHEELS)
    for (const side of [1, -1]) {
      add(arch, matt, x, 0.385, side * 0.893);
      add(tyre, rubber, x, 0.345, side * 0.83);
      add(dish, matt, x, 0.345, side * 0.835);
      const face = side * 0.925;
      for (let i = 0; i < 5; i++)
        for (const k of [-0.13, 0.13]) {
          const s = add(spoke, metal, x, 0.345, face);
          s.rotation.z = (i * 2 * Math.PI) / 5 + k;
        }
      add(hub, metal, x, 0.345, face);
      const r = add(rim, metal, x, 0.345, face - (side < 0 ? 0 : 0.012));
      if (side < 0) r.rotation.y = Math.PI;
    }
  return g;
}
