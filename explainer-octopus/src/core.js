// Shared foundation: math, clocks, palette, GLSL noise, HUD helpers. No scene objects here.
import * as THREE from 'three';
import TL from './timeline.json';
import VO from './vo_timings.json';
export { THREE, TL, VO };
export const W = 1080, H = 1920;
export const C = { cream: '#FFF6E5', ink: '#0B1030', gold: '#FFC83D', year: '#4FB4FF', day: '#FF6B6B', leaf: '#7BF0C8', venus: '#F4A946', flag: '#FF3355' }; // year = blue blood, day = red blood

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

// ---------- heartbeat clock: all hearts, vessels and sounds pulse together ----------
export const beatPhase = t => (t * TL.bps) % 1;
export const beat = (t, off = 0) => { const p = (((t * TL.bps - off) % 1) + 1) % 1; return Math.exp(-p * 7) * Math.min(1, p * 25); }; // 0..1 squeeze
export const mainHeart = t => 1 - Math.min(prog(t, ...TL.pause.slice(0, 2)), 1 - prog(t, ...TL.pause.slice(2))); // 1 = beating, 0 = paused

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
