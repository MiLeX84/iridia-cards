/** Every colour here is plain sRGB; the renderer does not convert. */

export const SKY_VERT = `
varying vec2 p;
void main() { p = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

/** The quiet backdrop. Sky and ground use the same one, so there is no edge between them. */
const BACKDROP = `
uniform vec3 top, low, glow, warm;
uniform float night, cloud, horizon, aspect;
vec3 backdrop(vec2 p) {
  float y = p.y - horizon;
  vec3 c = mix(low, top, smoothstep(-0.1, 1.0, y));
  vec2 q = vec2((p.x - 0.12) * min(aspect, 2.2) * 0.62, y * 1.25 - 0.02);
  float g = exp(-dot(q, q) * 2.1);
  c = mix(c, mix(warm, glow, night), g * mix(0.62, 0.34, night) * (1.0 - 0.45 * cloud));
  // A little noise, or the soft colours show steps
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  return c + (n - 0.5) / 160.0;
}`;

export const SKY_FRAG = `
varying vec2 p;
${BACKDROP}
void main() { gl_FragColor = vec4(backdrop(p), 1.0); }`;

export const GROUND_VERT = `
varying vec3 w;
void main() { vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }`;

export const GROUND_FRAG = `
varying vec3 w;
uniform vec2 half_, size;
uniform float reach;
${BACKDROP}
void main() {
  vec3 far = backdrop(gl_FragCoord.xy / size * 2.0 - 1.0);
  float r = length(w.xz) / reach;
  // A pool of light around the house that fades into the backdrop
  float pool = exp(-r * r * 1.1);
  vec3 c = mix(far, mix(low, glow, mix(0.36, 0.2, night)), pool * 0.7);
  float near = length(max(abs(w.xz) - half_, 0.0));
  c *= 1.0 - 0.45 * exp(-near * 2.2);
  gl_FragColor = vec4(c, mix(1.0, 0.92, pool));
}`;

export const GLASS_VERT = `
attribute float level;
varying vec2 u; varying float l; varying vec3 n; varying vec3 e;
void main() {
  u = uv; l = level;
  vec4 q = modelMatrix * vec4(position, 1.0);
  n = normalize(mat3(modelMatrix) * normal); e = cameraPosition - q.xyz;
  gl_Position = projectionMatrix * viewMatrix * q;
}`;

export const GLASS_FRAG = `
varying vec2 u; varying float l; varying vec3 n; varying vec3 e;
uniform vec3 warm, dark, shine;
void main() {
  float f = pow(1.0 - abs(dot(normalize(e), normalize(n))), 2.0);
  float streak = smoothstep(0.06, 0.0, abs(fract(u.x * 0.8 + u.y * 0.55) - 0.4) - 0.07);
  vec3 off = mix(dark, shine, 0.16 + 0.35 * f + 0.2 * u.y) + shine * streak * 0.13;
  float lamp = exp(-pow(distance(u, vec2(0.5, 0.78)) * 1.5, 2.0));
  vec3 on = mix(warm * 0.78, mix(warm, vec3(1.0, 0.95, 0.85), 0.55), lamp);
  gl_FragColor = vec4(mix(off, on, l), 1.0);
}`;

export const POOL_FRAG = `
varying vec2 u; varying float l; varying vec3 n; varying vec3 e;
uniform vec3 warm;
void main() {
  float a = pow(1.0 - u.y, 2.2) * smoothstep(0.0, 0.3, u.x) * smoothstep(1.0, 0.7, u.x);
  gl_FragColor = vec4(warm * a * l * 0.8, 1.0);
}`;

export const PANEL_VERT = `
attribute float seed;
varying vec2 u; varying vec2 s; varying float r; varying vec3 n; varying vec3 e; varying vec3 w;
attribute vec2 size;
void main() {
  u = uv; r = seed; s = size;
  vec4 q = modelMatrix * vec4(position, 1.0);
  w = q.xyz; n = normalize(mat3(modelMatrix) * normal); e = cameraPosition - q.xyz;
  gl_Position = projectionMatrix * viewMatrix * q;
}`;

export const PANEL_FRAG = `
varying vec2 u; varying vec2 s; varying float r; varying vec3 n; varying vec3 e; varying vec3 w;
uniform vec3 sun, sky, cell;
uniform float power, time, night;
void main() {
  vec3 v = normalize(e);
  float f = pow(1.0 - abs(dot(v, n)), 3.0);
  vec2 m = u * s;
  vec2 edge = min(m, s - m);
  float px = max(fwidth(m.x), fwidth(m.y));
  // Nearly black, with a faint reflection of the sky that differs a little per panel
  vec3 c = cell * (0.8 + 0.35 * r);
  c += sky * (0.03 + 0.34 * f + 0.09 * u.y * (0.6 + r * 0.8));
  vec2 k = vec2(6.0, 10.0);
  vec2 g = abs(fract(u * (s.x > s.y ? k.yx : k) - 0.5) - 0.5) / fwidth(u * (s.x > s.y ? k.yx : k));
  c += sky * 0.10 * (1.0 - min(min(g.x, g.y), 1.0)) * smoothstep(0.05, 0.02, px);
  // A band of light runs up over the roof while the sun gives power
  float sweep = fract((w.x * 0.05 + w.y * 0.14) - time * (0.05 + power * 0.12));
  float band = exp(-pow((sweep - 0.5) * 9.0, 2.0));
  c += sun * band * (0.08 + 0.3 * power) * step(0.001, power);
  c += sun * power * 0.10;
  float rim = 1.0 - smoothstep(0.012, 0.012 + max(px, 0.01) * 1.4, min(edge.x, edge.y));
  c = mix(c, mix(sky * 0.8, sun, min(1.0, power * 3.0)), rim * mix(0.25, 0.42, min(1.0, power * 3.0)));
  gl_FragColor = vec4(c, 1.0);
}`;

/** A band that always faces the camera and is equally wide everywhere, in pixels. */
export const FLOW_VERT = `
attribute vec3 ahead;
attribute float room;
uniform vec2 size;
uniform float wide;
varying vec2 u;
varying float v;
void main() {
  u = uv;
  // On the inner side of a bend there is less room for the glow
  v = uv.y * min(wide, room);
  vec4 a = projectionMatrix * modelViewMatrix * vec4(position - ahead * 0.02, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(position + ahead * 0.02, 1.0);
  vec4 q = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * size;
  d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
  q.xy += vec2(-d.y, d.x) * v / size * 2.0 * q.w;
  // Slightly towards the camera, so the wall behind it does not cut the glow
  q.z -= 0.0003 * q.w;
  gl_Position = q;
}`;

export const FLOW_FRAG = `
varying vec2 u;
varying float v;
uniform vec3 color;
uniform float len, phase, on, gap, dir, wide;
void main() {
  float x = dir > 0.0 ? u.x : len - u.x;
  float r = abs(v);
  float ends = smoothstep(0.0, 0.5, u.x) * smoothstep(0.0, 0.5, len - u.x);
  // Waves of light: a long soft tail and a round head
  float s = fract((x - phase) / gap);
  float wave = pow(s, 2.6) * smoothstep(1.0, 0.86, s);
  float core = smoothstep(1.7, 0.7, r);
  float fall = 1.0 - smoothstep(0.0, 1.0, r / wide);
  float halo = fall * fall * fall;
  float light = (0.3 + 1.25 * wave) * on;
  vec3 c = color * core * mix(0.22, 0.75, on);
  c += (color + wave * 0.65) * core * wave * on;
  c += color * halo * light * 0.55 * mix(0.35, 1.0, ends);
  // The cable covers what is behind it, the glow only adds light
  gl_FragColor = vec4(c, max(core * 0.85, halo * light * 0.45));
}`;

export const FALL_VERT = `
attribute float tail;
uniform float time, speed, long_, size;
void main() {
  vec3 q = position;
  q.y = mod(q.y - time * speed, 14.0) + tail * long_;
  q.x += tail * long_ * 0.12 + (size > 0.0 ? sin(time + position.z * 3.0) * 0.4 : 0.0);
  vec4 m = viewMatrix * vec4(q, 1.0);
  gl_Position = projectionMatrix * m;
  gl_PointSize = size * 60.0 / max(1.0, -m.z);
}`;

export const FALL_FRAG = `
uniform vec4 color;
void main() { gl_FragColor = color; }`;
