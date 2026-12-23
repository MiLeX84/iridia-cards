/** A wall charger for a car, with a screen, buttons, a lit bolt and its cable around it. */
import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Color,
  type Material,
} from "three";

export const CHARGER = { width: 0.282, height: 0.439, depth: 0.122 };

/** A round top, sides that get narrower and a slanted bottom. */
function outline(k: number, drop = 0): Shape {
  const s = new Shape();
  s.moveTo(-0.07 * k, -0.2195 * k - drop);
  s.lineTo(0.07 * k, -0.2195 * k - drop);
  s.quadraticCurveTo(0.082 * k, -0.2195 * k - drop, 0.09 * k, -0.208 * k - drop);
  s.lineTo(0.121 * k, -0.15 * k - drop / 2);
  s.quadraticCurveTo(0.127 * k, -0.138 * k - drop / 2, 0.128 * k, -0.12 * k);
  s.lineTo(0.141 * k, 0.09 * k);
  s.bezierCurveTo(0.141 * k, 0.17 * k, 0.09 * k, 0.2195 * k, 0, 0.2195 * k);
  s.bezierCurveTo(-0.09 * k, 0.2195 * k, -0.141 * k, 0.17 * k, -0.141 * k, 0.09 * k);
  s.lineTo(-0.128 * k, -0.12 * k);
  s.quadraticCurveTo(-0.127 * k, -0.138 * k - drop / 2, -0.121 * k, -0.15 * k - drop / 2);
  s.lineTo(-0.09 * k, -0.208 * k - drop);
  s.quadraticCurveTo(-0.082 * k, -0.2195 * k - drop, -0.07 * k, -0.2195 * k - drop);
  return s;
}

const BOLT: [number, number][] = [
  [0.012, 0.05],
  [-0.03, -0.008],
  [-0.004, -0.008],
  [-0.012, -0.05],
  [0.03, 0.01],
  [0.004, 0.01],
];

/**
 * Its middle is at the origin and it stands out along z. Colours are linear.
 * `bolt` is the material of the light.
 */
export function buildCharger(cover: Color, screen: Color, bolt: Material): Group {
  const g = new Group();
  const mat = (color: Color | number, roughness: number) =>
    new MeshStandardMaterial({ color, roughness });
  const shell = mat(cover, 0.32);
  const grey = mat(cover.clone().multiplyScalar(0.42), 0.55);
  const black = mat(0x050408, 0.35);
  const rubber = mat(0x0b0a10, 0.6);
  const add = (geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  const solid = (shape: Shape, depth: number, bevel: number) =>
    new ExtrudeGeometry(shape, {
      depth: depth - 2 * bevel,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 4,
      curveSegments: 14,
    });

  add(solid(outline(0.8), 0.08, 0.002), grey);
  add(solid(outline(0.93), 0.046, 0.01), shell, 0, 0, 0.086);

  // The cable lies in the gap between the wall and the cover, and hangs a little lower.
  [0.016, 0.037, 0.058].forEach((z, i) => {
    const points = outline(1.02, 0.02 + i * 0.012)
      .getSpacedPoints(48)
      .slice(0, -1)
      .map((p) => new Vector3(p.x, p.y, z));
    add(new TubeGeometry(new CatmullRomCurve3(points, true), 72, 0.0105, 7, true), rubber);
  });
  // The plug in its holder
  const plug = add(new CylinderGeometry(0.03, 0.026, 0.085, 18), black, 0, -0.225, 0.075);
  plug.rotation.x = -0.35;

  const face = 0.1232;
  add(new ShapeGeometry(outline(0.66), 14), grey, 0, 0.004, face);
  add(new BoxGeometry(0.104, 0.056, 0.005), black, 0, 0.082, face);
  add(new BoxGeometry(0.088, 0.04, 0.002), mat(screen, 0.3), 0, 0.082, face + 0.003);
  for (let i = 0; i < 4; i++)
    add(new CircleGeometry(0.0075, 14), black, (i - 1.5) * 0.027, 0.03, face + 0.001);
  const light = new Shape();
  BOLT.forEach(([x, y], i) => (i ? light.lineTo(x, y) : light.moveTo(x, y)));
  add(new ShapeGeometry(light), bolt, 0, -0.055, face + 0.001);
  return g;
}
