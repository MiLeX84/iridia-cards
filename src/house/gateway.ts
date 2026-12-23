/** The box where the power from the grid arrives, with a power pole drawn on its front. */
import {
  CanvasTexture,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SRGBColorSpace,
  type Color,
} from "three";

export const GATEWAY = { width: 0.48, height: 0.7, depth: 0.194 };

function rounded(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** A lattice tower with three arms, in lines. */
function tower(color: Color): CanvasTexture {
  const n = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const c = canvas.getContext("2d")!;
  c.strokeStyle = `#${color.getHexString()}`;
  c.lineWidth = 13;
  c.lineCap = c.lineJoin = "round";
  const line = (...p: [number, number][]) => {
    c.beginPath();
    p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  line([62, 236], [106, 92], [128, 20], [150, 92], [194, 236]);
  line([40, 92], [128, 58], [216, 92], [40, 92]);
  line([48, 92], [48, 114]);
  line([208, 92], [208, 114]);
  line([106, 92], [170, 158], [74, 198]);
  line([150, 92], [86, 158], [182, 198]);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Its middle is at the origin and it stands out along z. `cover` is linear, `light` is not. */
export function buildGateway(cover: Color, light: Color): { box: Group; icon: MeshBasicMaterial } {
  const { width, height, depth } = GATEWAY;
  const g = new Group();
  const bevel = 0.012;
  const solid = (w: number, h: number, d: number, r: number, color: Color, z: number) => {
    const mesh = new Mesh(
      new ExtrudeGeometry(rounded(w - 2 * bevel, h - 2 * bevel, r), {
        depth: d - 2 * bevel,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 3,
        curveSegments: 8,
      }),
      new MeshStandardMaterial({ color, roughness: 0.38 }),
    );
    mesh.position.z = z + bevel;
    g.add(mesh);
  };
  solid(width * 0.94, height * 0.96, 0.13, 0.03, cover.clone().multiplyScalar(0.4), 0);
  solid(width, height, depth - 0.12, 0.04, cover, 0.12);
  const icon = new MeshBasicMaterial({
    map: tower(light),
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  });
  const face = new Mesh(new PlaneGeometry(0.36, 0.36), icon);
  face.position.set(0, 0.02, depth + 0.002);
  g.add(face);
  return { box: g, icon };
}
