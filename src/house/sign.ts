/** A value written on the house: a flat piece with its text drawn on a canvas. */
import {
  CanvasTexture,
  type Color,
  type Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";

export interface Text {
  value: string;
  unit: string;
  /** A short second line. */
  note?: string;
}

export class SignMesh {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** Corners in the world, for finding it on the screen. */
  readonly corners: Vector3[];
  readonly out: Vector3;
  private readonly canvas = document.createElement("canvas");
  private readonly texture: CanvasTexture;
  private drawn = "";

  /** `at` goes from (right, up, outwards) at the lower left corner to the world. */
  constructor(
    at: Matrix4,
    private readonly w: number,
    private readonly h: number,
    private readonly ink: Color,
    /** For a wall in daylight. */
    private readonly dark: Color | undefined,
    private readonly font: string,
  ) {
    this.canvas.height = 320;
    this.canvas.width = Math.round((320 * w) / h);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 16;
    this.mesh = new Mesh(
      new PlaneGeometry(w, h).translate(w / 2, h / 2, 0),
      new MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        toneMapped: false,
        depthWrite: false,
      }),
    );
    this.mesh.applyMatrix4(at);
    this.mesh.renderOrder = 4;
    this.corners = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ].map(([x, y]) => new Vector3(x, y, 0).applyMatrix4(at));
    this.out = new Vector3().setFromMatrixColumn(at, 2).normalize();
  }

  /** Returns whether anything changed. */
  write(text: Text | undefined, idle: boolean, night: boolean): boolean {
    const key = text ? JSON.stringify([text, idle, night]) : "";
    this.mesh.visible = !!text;
    if (key === this.drawn) return false;
    this.drawn = key;
    if (!text) return true;
    const { canvas } = this;
    const c = canvas.getContext("2d")!;
    const { width, height } = canvas;
    c.clearRect(0, 0, width, height);
    const dark = night ? undefined : this.dark;
    const color = `#${(dark ?? this.ink).getHexString()}`;
    const note = this.h >= 0.75 ? text.note : undefined;
    const face = (size: number, weight = 700) => `${weight} ${size}px ${this.font}`;
    const wide = (t: string, size: number) => {
      c.font = face(size);
      return c.measureText(t).width;
    };
    const room = width - 24;
    let big = note ? 215 : 270;
    const unit = 0.52;
    const all = wide(text.value, big) + wide(` ${text.unit}`, big * unit);
    big *= Math.min(1, room / all);
    const left = (width - all * Math.min(1, room / all)) / 2;
    c.textBaseline = "alphabetic";
    const low = note ? height - 32 : height / 2 + big * 0.36;
    const put = (t: string, x: number, y: number, size: number) => {
      c.font = face(size);
      c.fillStyle = color;
      // A soft shade behind it, so the text stands out.
      c.shadowColor = dark ? "rgb(255 255 255 / 0.4)" : "rgb(8 3 20 / 0.95)";
      for (const blur of [22, 9]) {
        c.shadowBlur = blur;
        c.fillText(t, x, y);
      }
      c.shadowColor = "transparent";
      c.fillText(t, x, y);
    };
    c.globalAlpha = idle ? 0.8 : 1;
    const end = wide(text.value, big);
    put(text.value, left, low, big);
    put(` ${text.unit}`, left + end, low, big * unit);
    if (note) {
      const size = 80 * Math.min(1, room / wide(note, 80));
      put(note, (width - wide(note, size)) / 2, low - big * 0.72 - 24, size);
    }
    c.globalAlpha = 1;
    this.texture.needsUpdate = true;
    return true;
  }
}
