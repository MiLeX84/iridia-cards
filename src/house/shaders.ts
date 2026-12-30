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
attribute vec2 at;
varying vec2 u; varying vec2 s; varying vec2 o; varying float r; varying vec3 n; varying vec3 e; varying vec3 w;
attribute vec2 size;
void main() {
  u = uv; r = seed; s = size; o = at;
  vec4 q = modelMatrix * vec4(position, 1.0);
  w = q.xyz; n = normalize(mat3(modelMatrix) * normal); e = cameraPosition - q.xyz;
  gl_Position = projectionMatrix * viewMatrix * q;
}`;

export const PANEL_FRAG = `
varying vec2 u; varying vec2 s; varying vec2 o; varying float r; varying vec3 n; varying vec3 e;
uniform vec3 sun, sky, cell;
uniform vec2 tap;
uniform float power, phase, time;
void main() {
  vec3 v = normalize(e);
  float f = pow(1.0 - abs(dot(v, n)), 3.0);
  vec2 m = u * s;
  vec2 edge = min(m, s - m);
  float px = max(fwidth(m.x), fwidth(m.y));
  // Nearly black, with a faint reflection of the sky that differs a little per panel
  vec3 c = cell * (0.8 + 0.35 * r);
  c += sky * (0.03 + 0.34 * f + 0.09 * u.y * (0.6 + r * 0.8));
  vec2 k = s.x > s.y ? vec2(10.0, 6.0) : vec2(6.0, 10.0);
  vec2 g = abs(fract(u * k - 0.5) - 0.5) / fwidth(u * k);
  float line = (1.0 - min(min(g.x, g.y), 1.0)) * smoothstep(0.05, 0.02, px);
  float rim = 1.0 - smoothstep(0.012, 0.012 + max(px, 0.01) * 1.4, min(edge.x, edge.y));
  c += sky * 0.10 * line;
  // While the sun gives power, waves of light run over the roof to where the cable starts
  float on = smoothstep(0.0, 0.12, power);
  vec2 way = (o + m - tap) * vec2(1.0, 1.35);
  float x = fract(length(way) / 4.6 + phase);
  float wave = smoothstep(0.0, 0.16, x) * pow(1.0 - x, 2.2) * 1.5;
  // Now and then a cell catches the light, more of them in strong sun
  vec2 id = floor(u * k) + vec2(11.0, 17.0) * floor(r * 89.0 + 0.5);
  float h = fract(dot(id, vec2(0.754877, 0.56984)));
  h = fract(h * (h + 17.31) * 23.7);
  float h2 = fract(h * 57.31);
  float glint = pow(max(0.0, sin(time * (0.5 + h2) + h * 6.2832)), 18.0) * step(h2, 0.04 + 0.26 * power);
  c += sun * on * 0.18 * power;
  c += sun * on * wave * (0.05 + 0.40 * power);
  c += sun * on * line * (0.02 + wave * (0.06 + 0.4 * power));
  c += mix(sun, vec3(1.0), 0.08) * on * glint * (0.10 + 0.32 * power) * (1.0 - line);
  c = mix(c, mix(sky * 0.8, sun * (0.8 + 0.6 * wave), on), rim * mix(0.25, 0.28 + 0.6 * power, on));
  gl_FragColor = vec4(c, 1.0);
}`;

/** The charge of the battery. While it charges light climbs to the top, while it gives it sinks. */
export const BAR_VERT = `
varying float y;
void main() { y = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const BAR_FRAG = `
varying float y;
uniform vec3 color, empty;
uniform float fill, flow, beat;
void main() {
  float up = max(flow, 0.0);
  float down = max(-flow, 0.0);
  float soft = max(fwidth(y), 0.004);
  float full = 1.0 - smoothstep(fill - soft, fill + soft, y);
  // The next part fills up again and again
  float rise = mix(fill, 1.0, smoothstep(0.0, 0.75, beat));
  float next = (1.0 - smoothstep(rise - soft, rise + soft, y)) * (1.0 - smoothstep(0.75, 1.0, beat));
  // or the top part runs down
  float sink = fill - min(fill, 0.34) * smoothstep(0.0, 0.8, beat);
  float gone = smoothstep(sink - soft, sink + soft, y) * (1.0 - smoothstep(0.85, 1.0, beat));
  float s = fract(y * 1.5 - beat * sign(flow));
  float wave = flow > 0.0 ? pow(s, 3.0) * smoothstep(1.0, 0.85, s) : pow(1.0 - s, 3.0) * smoothstep(0.0, 0.15, s);
  float lit = full * (1.0 - 0.7 * gone * down) + (1.0 - full) * next * up * 0.55;
  vec3 c = mix(empty, color, lit);
  c += (color * 0.4 + 0.35) * wave * full * (up + down * (1.0 - gone));
  gl_FragColor = vec4(c, 1.0);
}`;

/** The light that the panels throw on the roof around them. */
export const AURA_VERT = `
varying vec2 p;
void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const AURA_FRAG = `
varying vec2 p;
uniform vec3 sun;
uniform vec4 box;
uniform float power, time;
void main() {
  float d = length(max(abs(p - box.xy) - box.zw, 0.0));
  float breath = 0.9 + 0.1 * sin(time * 1.3);
  float a = exp(-d * mix(7.0, 2.6, power)) * power * (0.35 + 0.45 * power) * breath;
  gl_FragColor = vec4(sun, a);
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

/** A drop is a thin band between two points, a flake (without length) a small square. */
export const FALL_VERT = `
attribute vec4 at;
attribute vec2 how;
uniform vec2 size;
uniform float ratio, lean, usual;
varying vec2 u;
varying float a;
void main() {
  u = vec2(position.x, position.y);
  vec4 low = viewMatrix * vec4(at.xyz, 1.0);
  vec4 top = viewMatrix * vec4(at.xyz + vec3(lean, 1.0, 0.0) * how.x, 1.0);
  float near = -low.z / usual;
  // Far ones are fainter, and nothing rushes past right in front of the eye
  a = at.w * smoothstep(0.35, 0.8, near) * mix(1.0, 0.45, smoothstep(0.8, 1.7, near));
  vec4 p = projectionMatrix * low;
  vec4 q = projectionMatrix * top;
  float w = how.y * ratio / clamp(near, 0.6, 2.0);
  // Thinner than a pixel would flicker, so it gets fainter instead
  a *= min(1.0, w);
  w = max(w, 1.0);
  vec2 d = vec2(0.0, 1.0);
  if (how.x > 0.0) {
    d = (q.xy / q.w - p.xy / p.w) * size;
    d = length(d) > 1e-4 ? normalize(d) : vec2(0.0, 1.0);
  }
  vec4 o = mix(p, q, position.y);
  vec2 off = vec2(d.y, -d.x) * position.x * w;
  if (how.x == 0.0) off += d * (position.y * 2.0 - 1.0) * w;
  o.xy += off / size * o.w;
  gl_Position = at.w > 0.0 ? o : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const DROP_FRAG = `
varying vec2 u;
varying float a;
uniform vec3 color;
uniform float light;
void main() {
  // Brightest near the lower end, with a soft tail
  float along = smoothstep(0.0, 0.14, u.y) * pow(1.0 - u.y, 1.3) * 1.35;
  float across = 1.0 - u.x * u.x * 0.75;
  gl_FragColor = vec4(color, a * light * along * across);
}`;

export const FLAKE_FRAG = `
varying vec2 u;
varying float a;
uniform vec3 color;
uniform float light;
void main() {
  float r = length(vec2(u.x, u.y * 2.0 - 1.0));
  gl_FragColor = vec4(color + 0.15, a * light * smoothstep(1.0, 0.25, r));
}`;

/** A small ring that opens on the ground where a drop lands. */
export const SPLASH_VERT = `
attribute vec4 ring;
varying vec2 u;
varying float age, a;
void main() {
  u = vec2(position.x, position.y * 2.0 - 1.0);
  age = ring.z;
  a = ring.w;
  float r = 0.06 + 0.26 * sqrt(age);
  vec4 o = projectionMatrix * viewMatrix * vec4(ring.x + u.x * r, 0.02, ring.y + u.y * r, 1.0);
  gl_Position = a > 0.0 ? o : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const SPLASH_FRAG = `
varying vec2 u;
varying float age, a;
uniform vec3 color;
uniform float light;
void main() {
  float r = length(u);
  float line = smoothstep(0.5, 0.82, r) * smoothstep(1.0, 0.88, r);
  gl_FragColor = vec4(color, line * a * light * (1.0 - age) * (1.0 - age));
}`;
