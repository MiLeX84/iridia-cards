/** Every colour here is plain sRGB; the renderer does not convert. */

export const SKY_VERT = `
varying vec2 p;
void main() { p = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

export const SKY_FRAG = `
varying vec2 p;
uniform float aspect, horizon, night, cloud, time, yaw, sunX, sunR;
uniform vec3 top, mid, glow, sunA, sunB, moon, line;
float hash(vec2 v) { return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
float peak(float i) { return hash(vec2(i, 3.0)); }
float hills(float x) {
  float a = floor(x), f = x - a;
  float big = mix(peak(a), peak(a + 1.0), f);
  float b = floor(x * 2.7), g = x * 2.7 - b;
  return big * 0.72 + mix(peak(b + 40.0), peak(b + 41.0), g) * 0.28;
}
void main() {
  float y = p.y - horizon;
  float x = p.x * aspect;
  float up = clamp(y / 1.5, 0.0, 1.0);
  vec3 c = mix(mid, top, smoothstep(0.0, 0.62, up));
  c = mix(c, glow, exp(-max(y, 0.0) * 4.2) * mix(0.95, 0.55, night));
  // Stars
  vec2 sp = vec2(x + yaw * 1.2, y) * 26.0;
  vec2 cell = floor(sp);
  float h = hash(cell);
  vec2 at = fract(sp) - 0.5 - (vec2(hash(cell + 7.0), hash(cell + 13.0)) - 0.5) * 0.7;
  float tw = 0.65 + 0.35 * sin(time * (0.6 + h * 2.0) + h * 40.0);
  float star = step(0.82, h) * smoothstep(0.075 * h, 0.0, length(at)) * tw;
  c += vec3(1.0, 0.92, 1.0) * star * smoothstep(0.12, 0.7, y) * mix(0.12, 1.0, night) * (1.0 - cloud);
  // The sun with its stripes; at night a moon in the same style
  vec2 s = vec2(x - sunX, y - sunR * 0.62);
  float d = length(s);
  float aa = fwidth(d);
  float disc = smoothstep(sunR + aa, sunR - aa, d);
  float v = (s.y + sunR) / (2.0 * sunR);
  float bands = v * 11.0 + time * 0.05;
  float cut = 0.08 + 0.55 * clamp((0.62 - v) / 0.62, 0.0, 1.0);
  float gap = v < 0.62 ? smoothstep(cut - 0.06, cut + 0.06, fract(bands)) : 1.0;
  vec3 face = mix(mix(sunB, sunA, smoothstep(0.1, 0.95, v)), mix(line, moon, smoothstep(0.05, 0.8, v)), night);
  c += mix(sunB, moon, night) * exp(-max(d - sunR, 0.0) * 5.5) * mix(0.34, 0.2, night) * (1.0 - cloud * 0.6);
  c = mix(c, face, disc * gap * mix(1.0, 0.86, night) * (1.0 - cloud * 0.72));
  // Hills with a bright edge
  float hx = (x + yaw * 1.6) * 2.6 + 11.0;
  float far = hills(hx * 0.8 + 5.0) * 0.26 + 0.015;
  float near = hills(hx * 1.25) * 0.15 + 0.005;
  float e = fwidth(y) * 1.3;
  c = mix(c, mix(mid, glow, 0.3) * 0.62, smoothstep(far + e, far - e, y));
  c += line * smoothstep(e * 2.2, 0.0, abs(y - far)) * 0.42;
  c = mix(c, top * 0.8 + mid * 0.18, smoothstep(near + e, near - e, y));
  c += line * smoothstep(e * 2.2, 0.0, abs(y - near)) * 0.8;
  c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(0.85, 0.8, 1.0), cloud * 0.35);
  gl_FragColor = vec4(c, 1.0);
}`;

export const GROUND_VERT = `
varying vec3 w;
void main() { vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }`;

export const GROUND_FRAG = `
varying vec3 w;
uniform vec3 base, line, glow, eye;
uniform vec2 half_;
uniform float wet, night, reach;
float grid(vec2 v, float px) {
  vec2 g = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-5);
  return 1.0 - min(min(g.x, g.y) / px, 1.0);
}
void main() {
  float d = distance(w.xz, eye.xz);
  float r = length(w.xz);
  float fade = exp(-pow(d / reach, 2.0) * 1.1);
  vec2 q = max(abs(w.xz) - half_, 0.0);
  float near = length(q);
  vec3 c = mix(base, base * 0.55, exp(-near * 1.6));
  float dense = fwidth(w.x) + fwidth(w.z);
  float g = grid(w.xz / 2.0, 1.5) * clamp(1.2 - dense * 0.6, 0.0, 1.0);
  float halo = grid(w.xz / 2.0, 6.0) * clamp(1.0 - dense * 1.6, 0.0, 1.0);
  c += line * (g * 0.72 + halo * 0.12) * fade * smoothstep(0.1, 1.6, near);
  c = mix(c, glow, (1.0 - fade) * mix(0.62, 0.42, night));
  gl_FragColor = vec4(c, mix(1.0, 0.8, wet * fade));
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
  c += sky * (0.07 + 0.4 * f + 0.14 * u.y * (0.6 + r * 0.8));
  vec2 k = vec2(6.0, 10.0);
  vec2 g = abs(fract(u * (s.x > s.y ? k.yx : k) - 0.5) - 0.5) / fwidth(u * (s.x > s.y ? k.yx : k));
  c += sky * 0.10 * (1.0 - min(min(g.x, g.y), 1.0)) * smoothstep(0.05, 0.02, px);
  // A band of light runs up over the roof while the sun gives power
  float sweep = fract((w.x * 0.05 + w.y * 0.14) - time * (0.05 + power * 0.12));
  float band = exp(-pow((sweep - 0.5) * 9.0, 2.0));
  c += sun * band * (0.10 + 0.42 * power) * step(0.001, power);
  c += sun * power * 0.10;
  float rim = 1.0 - smoothstep(0.012, 0.012 + max(px, 0.01) * 1.4, min(edge.x, edge.y));
  c = mix(c, mix(sky * 0.8, sun, min(1.0, power * 3.0)), rim * mix(0.5, 0.95, min(1.0, power * 3.0)));
  gl_FragColor = vec4(c, 1.0);
}`;

export const FLOW_VERT = `
varying float a; varying vec3 n; varying vec3 e;
void main() {
  a = uv.x;
  vec4 q = modelMatrix * vec4(position, 1.0);
  n = normalize(mat3(modelMatrix) * normal); e = cameraPosition - q.xyz;
  gl_Position = projectionMatrix * viewMatrix * q;
}`;

export const FLOW_FRAG = `
varying float a; varying vec3 n; varying vec3 e;
uniform vec3 color;
uniform float len, time, speed, on, halo, dir;
void main() {
  float x = (dir > 0.0 ? a : 1.0 - a) * len;
  float h = 1.0 - fract(x / 1.7 - time * speed);
  float comet = pow(1.0 - h, 5.0) * on;
  float core = 0.16 + 0.5 * on;
  float face = abs(dot(normalize(e), normalize(n)));
  vec3 c = halo > 0.5
    ? color * pow(face, 2.2) * (0.05 + 0.16 * on + comet * 0.75)
    : color * core + (color * 0.7 + 0.5) * comet;
  gl_FragColor = vec4(c, 1.0);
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
