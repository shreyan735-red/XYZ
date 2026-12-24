// Shared foundation: math, narration clock, palette, GLSL noise. No scene objects here.
import * as THREE from 'three';
import NAR from './narration.json';
export { THREE, NAR };
export const W = 1920, H = 1080, FPS = 24;
export const C = { bone: '#E9E4D8', ink: '#07080A', torch: '#FFE2B8', moon: '#8FA9C8', dusk: '#7C8DA3', scan: '#CFE8FF', red: '#FF3B2F', lamp: '#FFB366' };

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

// ---------- narration clock: chapter-local seconds ----------
export const line = id => { const [c, i] = id.split('.').map(Number); return NAR[c].lines[i]; }; // {t0, t1, text, subs}
export const at = (id, off = 0) => line(id).t0 + off; // when a line starts
export const end = (id, off = 0) => line(id).t1 + off; // when its voice stops
export const said = (id, words) => { const s = line(id).subs.find(q => q[2].includes(words)); if (!s) throw new Error(`${id}: "${words}"`); const k = s[2].indexOf(words) / s[2].length; return s[0] + (s[1] - s[0]) * k; }; // estimated moment a word is said

// ---------- GLSL ----------
export const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;
