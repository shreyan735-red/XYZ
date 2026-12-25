// Shared foundation: math, clocks, palette, GLSL noise, HUD helpers. No scene objects here.
import * as THREE from 'three';
import TL from './timeline.json';
import VO from './vo_timings.json';
export { THREE, TL, VO };
export const W = 1080, H = 1920;
export const C = { cream: '#FFF6E5', ink: '#1A1016', gold: '#FFC83D', year: '#5FE0D0', day: '#FF6B6B', leaf: '#9BD66B', red: '#E3203C', black: '#1C1838', felt: '#0E7A5F' };

// ---------- math ----------
export const PI = Math.PI, TAU = PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const prog = (t, a, b) => clamp((t - a) / (b - a));
export const eio = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const esin = k => 0.5 - 0.5 * Math.cos(PI * k);
export const eout = k => 1 - Math.pow(1 - k, 3);
export const eback = k => { const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
export const env = (t, a, b, c, d) => Math.min(prog(t, a, b), 1 - prog(t, c, d));
export function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

// ---------- keyed curves ----------
export const cue = (t, name, ease = eio) => ease(prog(t, ...TL.cues[name])); // 0..1 through a named moment

// smooth curve through keys [[t, a, b, ...], ...] (non-uniform Catmull-Rom, still at both ends)
export function keyed(t, K, out = []) {
  const n = K.length, m = K[0].length - 1; let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++;
  const A = K[i], B = K[i + 1], h = B[0] - A[0], u = clamp((t - A[0]) / h), u2 = u * u, u3 = u2 * u;
  for (let j = 1; j <= m; j++) { const P = K[i - 1], Q = K[i + 2], ta = P ? (B[j] - P[j]) / (B[0] - P[0]) : 0, tb = Q ? (Q[j] - A[j]) / (Q[0] - A[0]) : 0;
    out[j - 1] = (2 * u3 - 3 * u2 + 1) * A[j] + (u3 - 2 * u2 + u) * h * ta + (3 * u2 - 2 * u3) * B[j] + (u3 - u2) * h * tb; }
  return out;
}

// ---------- GLSL ----------
export const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

// ---------- HUD: a perspective scene where z = 0 maps 1 unit to 1 pixel; origin is the screen centre ----------
export function hudCamera(dist = 2600) {
  const c = new THREE.PerspectiveCamera(2 * Math.atan(H / 2 / dist) * 180 / PI, W / H, 100, 6000);
  c.position.set(0, 0, dist); c.lookAt(0, 0, 0); return c;
}
export const hx = x => x - W / 2, hy = y => H / 2 - y; // screen px -> HUD units
