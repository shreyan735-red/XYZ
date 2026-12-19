// Procedural low, wide supercar shell. Every vertex is bound to its 4 nearest cage
// nodes (inverse-distance weights, offsets stored in each node's local frame), so
// the body dents and folds with the beams. Panels are separate meshes so they can
// tear off and tumble.
import * as THREE from 'three';
import { RENDER, WHEELS } from '../config';
import type { Sim } from '../physics/sim';

const X_FRONT = 2.36;
const X_REAR = -2.33;

function smooth(t: number): number {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}
const gauss = (x: number, s: number) => Math.exp(-(x * x) / (2 * s * s));

// centre-line top height through control points (monotone-ish cubic via smoothstep blend)
const TOP: [number, number][] = [
  [X_REAR, 0.6], [-2.1, 0.69], [-1.6, 0.74], [-0.55, 1.0], [0.05, 1.0], [0.75, 0.62], [1.25, 0.55], [2.0, 0.45], [X_FRONT, 0.34],
];
function topY(x: number): number {
  for (let i = 0; i < TOP.length - 1; i++) {
    const [x0, y0] = TOP[i];
    const [x1, y1] = TOP[i + 1];
    if (x >= x0 && x <= x1) return y0 + (y1 - y0) * smooth((x - x0) / (x1 - x0));
  }
  return x < TOP[0][0] ? TOP[0][1] : TOP[TOP.length - 1][1];
}
function halfW(x: number): number {
  let w = 0.97 + 0.035 * gauss(x + 1.4, 0.45) + 0.02 * gauss(x - 1.4, 0.4);
  if (x > 1.85) w -= 0.22 * ((x - 1.85) / (X_FRONT - 1.85)) ** 2;
  if (x < -1.95) w -= 0.1 * ((-1.95 - x) / (-1.95 - X_REAR)) ** 2;
  return w;
}
function shoulderY(x: number): number {
  let s = 0.5 + 0.06 * gauss(x - 1.4, 0.35) + 0.08 * gauss(x + 1.4, 0.4);
  if (x > 1.7) s -= 0.17 * smooth((x - 1.7) / (X_FRONT - 1.7));
  if (x < -1.9) s -= 0.04 * smooth((-1.9 - x) / (-1.9 - X_REAR));
  return s;
}
function bottomY(x: number): number {
  let b = -0.03;
  if (x > 1.9) b += 0.12 * smooth((x - 1.9) / (X_FRONT - 1.9));
  if (x < -1.9) b += 0.16 * smooth((-1.9 - x) / (-1.9 - X_REAR));
  return b;
}

/** Half profile control points (z, y) from bottom centre up the right side to the top centre. */
function profile(x: number): [number, number][] {
  const W = halfW(x);
  const S = shoulderY(x);
  const T = Math.max(topY(x), S + 0.02);
  const B = bottomY(x);
  const gh = smooth((T - S - 0.06) / 0.28);
  return [
    [0, B],
    [0.8 * W, B],
    [W, B + 0.12],
    [W, S - 0.1],
    [0.95 * W, S],
    [0.88 * W + (0.8 - 0.88 * W) * gh, S + 0.35 * (T - S) + 0.02 * (1 - gh)],
    [0.62 * W + (0.55 - 0.62 * W) * gh, S + 0.88 * (T - S)],
    [0, T],
  ];
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export const PANEL_NAMES = ['bumperFront', 'bumperRear', 'bonnet', 'doorL', 'doorR'];

function panelOf(x: number, y: number, z: number): number {
  const S = shoulderY(x);
  if (x > 1.98 && y < S - 0.0) return 0;
  if (x < -2.02 && y < S - 0.02) return 1;
  if (x > 1.0 && x <= 2.0 && y > S - 0.05 && Math.abs(z) < 0.82 * halfW(x)) return 2;
  if (x > -0.75 && x < 0.6 && y > 0.1 && y < S + 0.02 && Math.abs(z) > 0.55) return z < 0 ? 3 : 4;
  return -1;
}

const PAINT = new THREE.Color('#ff5a1f');
const GLASS = new THREE.Color('#0b131c');
const DARK = new THREE.Color('#121314');
const TRIM = new THREE.Color('#1c1d20');
const HEAD = new THREE.Color('#f4f8ff');
const TAIL = new THREE.Color('#d0001c');

function colorOf(x: number, y: number, z: number, arch: boolean): THREE.Color {
  if (arch) return DARK;
  const S = shoulderY(x);
  const T = topY(x);
  const W = halfW(x);
  const az = Math.abs(z);
  if (x > 1.93 && y > S - 0.14 && y < S - 0.02 && az > 0.3 * W && az < 0.9 * W) return HEAD;
  if (x < -2.02 && y > S - 0.2 && y < S - 0.03 && az > 0.12) return TAIL;
  if (x < -2.02 && y > S - 0.27 && y <= S - 0.2) return DARK; // rear diffuser band
  if (x > 2.08 && y < S - 0.16 && az < 0.7 * W) return DARK; // front intake
  if (y < bottomY(x) + 0.09) return TRIM;
  if (T - S > 0.14 && y > S + 0.03) {
    if (x > 0.1 && x < 0.78) return GLASS; // windscreen
    if (x >= -0.85 && x <= 0.1) return y > T - 0.05 && az < 0.42 ? PAINT : GLASS; // side windows, roof stays painted
    if (x < -0.85 && x > -1.65 && az < 0.45 && y > S + 0.06) return GLASS; // rear window
  }
  return PAINT;
}

interface Skin {
  nodes: Int32Array; // 4 per vertex
  weights: Float32Array;
  offsets: Float32Array; // 12 per vertex (local frame offsets)
}

export interface PanelMesh {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  skin: Skin;
  detached: boolean;
  debrisSlot: number;
  half: [number, number, number];
}

export class CarBody {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  readonly body: PanelMesh;
  readonly panels: PanelMesh[] = [];
  readonly vertexCount: number;
  private readonly refA: Int32Array;
  private readonly refB: Int32Array;
  private readonly frames: Float64Array; // 9 per node: e1, e2, e3
  private readonly sim: Sim;

  constructor(sim: Sim) {
    this.sim = sim;
    const def = sim.def;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.32, side: THREE.DoubleSide });
    // pick two reference neighbours per node for its local frame
    const n = def.nodeCount;
    const nbr: number[][] = Array.from({ length: n }, () => []);
    for (let b = 0; b < def.beamCount; b++) {
      nbr[def.beamA[b]].push(def.beamB[b]);
      nbr[def.beamB[b]].push(def.beamA[b]);
    }
    this.refA = new Int32Array(n);
    this.refB = new Int32Array(n);
    const P = def.pos;
    for (let i = 0; i < n; i++) {
      let best = -1;
      let bi = 0;
      let bj = 0;
      for (const a of nbr[i]) {
        for (const c of nbr[i]) {
          if (a >= c) continue;
          const ax = P[a * 3] - P[i * 3], ay = P[a * 3 + 1] - P[i * 3 + 1], az = P[a * 3 + 2] - P[i * 3 + 2];
          const cx = P[c * 3] - P[i * 3], cy = P[c * 3 + 1] - P[i * 3 + 1], cz = P[c * 3 + 2] - P[i * 3 + 2];
          const la = Math.hypot(ax, ay, az), lc = Math.hypot(cx, cy, cz);
          const cr = Math.hypot(ay * cz - az * cy, az * cx - ax * cz, ax * cy - ay * cx) / (la * lc);
          const score = cr * Math.min(la, lc);
          if (score > best) (best = score), (bi = a), (bj = c);
        }
      }
      this.refA[i] = bi;
      this.refB[i] = bj;
    }
    this.frames = new Float64Array(n * 9);

    // ---- build the lofted shell in car-local rest coordinates
    const U = RENDER.bodySegmentsU;
    const V = RENDER.bodySegmentsV;
    const pos = new Float32Array((U + 1) * V * 3);
    const arch = new Uint8Array((U + 1) * V);
    const yWheel = WHEELS.radius - restFloorWorld(sim); // wheel centre in car-local y
    const archR = WHEELS.radius + 0.07;
    for (let iu = 0; iu <= U; iu++) {
      const x = X_REAR + ((X_FRONT - X_REAR) * iu) / U;
      const half = profile(x);
      const loop = [...half, ...half.slice(1, -1).reverse().map(([z, y]) => [-z, y] as [number, number])];
      const L = loop.length;
      // rounded end caps: shrink the section towards its centre near the tips
      const B = bottomY(x);
      const S = shoulderY(x);
      const cy = (B + S) / 2;
      let scale = 1;
      if (x > 2.12) scale = Math.sqrt(Math.max(0, 1 - ((x - 2.12) / (X_FRONT - 2.12)) ** 2));
      if (x < -2.12) scale = Math.sqrt(Math.max(0, 1 - ((-2.12 - x) / (-2.12 - X_REAR)) ** 2));
      scale = 0.02 + 0.98 * scale;
      for (let iv = 0; iv < V; iv++) {
        const t = (iv / V) * L;
        const k = Math.floor(t);
        const f = t - k;
        const a = loop[(k - 1 + L) % L], b = loop[k % L], c = loop[(k + 1) % L], d = loop[(k + 2) % L];
        let z = catmull(a[0], b[0], c[0], d[0], f);
        let y = catmull(a[1], b[1], c[1], d[1], f);
        if (scale < 1) {
          z *= scale;
          y = cy + (y - cy) * scale;
        }
        // wheel arches
        const idx = iu * V + iv;
        for (const xw of [WHEELS.axleX, -WHEELS.axleX]) {
          const dx = x - xw;
          const sideTop = shoulderY(x) - 0.04;
          if (Math.abs(dx) < archR && Math.abs(z) > 0.42 && y < sideTop) {
            const ya = Math.min(sideTop, yWheel + Math.sqrt(archR * archR - dx * dx));
            if (y < ya) {
              y = ya;
              if (Math.abs(z) > 0.75) z = Math.sign(z) * Math.min(Math.abs(z), halfW(x) - 0.01);
              arch[idx] = 1;
            }
          }
        }
        pos[idx * 3] = x;
        pos[idx * 3 + 1] = y;
        pos[idx * 3 + 2] = z;
      }
    }
    // triangles grouped by panel
    const tris: number[][] = [[], [], [], [], [], []]; // 0..4 panels, 5 body
    for (let iu = 0; iu < U; iu++) {
      for (let iv = 0; iv < V; iv++) {
        const a = iu * V + iv;
        const b = iu * V + ((iv + 1) % V);
        const c = (iu + 1) * V + iv;
        const d = (iu + 1) * V + ((iv + 1) % V);
        for (const tri of [[a, c, b], [b, c, d]]) {
          const cx = (pos[tri[0] * 3] + pos[tri[1] * 3] + pos[tri[2] * 3]) / 3;
          const cyy = (pos[tri[0] * 3 + 1] + pos[tri[1] * 3 + 1] + pos[tri[2] * 3 + 1]) / 3;
          const cz = (pos[tri[0] * 3 + 2] + pos[tri[1] * 3 + 2] + pos[tri[2] * 3 + 2]) / 3;
          const p = panelOf(cx, cyy, cz);
          tris[p < 0 ? 5 : p].push(...tri);
        }
      }
    }
    let total = 0;
    const make = (list: number[]): PanelMesh => {
      const remap = new Map<number, number>();
      const idx: number[] = [];
      for (const v of list) {
        let m = remap.get(v);
        if (m === undefined) remap.set(v, (m = remap.size));
        idx.push(m);
      }
      const nv = remap.size;
      total += nv;
      const p = new Float32Array(nv * 3);
      const col = new Float32Array(nv * 3);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [src, dst] of remap) {
        const x = pos[src * 3], y = pos[src * 3 + 1], z = pos[src * 3 + 2];
        p[dst * 3] = x;
        p[dst * 3 + 1] = y;
        p[dst * 3 + 2] = z;
        const cc = colorOf(x, y, z, arch[src] === 1);
        col[dst * 3] = cc.r;
        col[dst * 3 + 1] = cc.g;
        col[dst * 3 + 2] = cc.b;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx);
      const skin = this.bind(p);
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, geo, skin, detached: false, debrisSlot: -1, half: [Math.max(0.05, (maxX - minX) / 2), Math.max(0.04, (maxY - minY) / 2), Math.max(0.05, (maxZ - minZ) / 2)] };
    };
    for (let i = 0; i < 5; i++) this.panels.push(make(tris[i]));
    this.body = make(tris[5]);
    this.vertexCount = total;
    this.update();
  }

  /** Binds rest-pose vertices (car-local) to the 4 nearest nodes of the rest cage. */
  private bind(p: Float32Array): Skin {
    const def = this.sim.def;
    const P = def.pos;
    const nv = p.length / 3;
    const K = RENDER.skinNodes;
    const nodes = new Int32Array(nv * K);
    const weights = new Float32Array(nv * K);
    const offsets = new Float32Array(nv * K * 3);
    this.computeFrames(P, this.frames);
    const F = this.frames;
    const bestD = new Float64Array(K);
    const bestI = new Int32Array(K);
    for (let v = 0; v < nv; v++) {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      bestD.fill(Infinity);
      for (let i = 0; i < def.nodeCount; i++) {
        const d = (P[i * 3] - x) ** 2 + (P[i * 3 + 1] - y) ** 2 + (P[i * 3 + 2] - z) ** 2;
        if (d < bestD[K - 1]) {
          let k = K - 1;
          while (k > 0 && bestD[k - 1] > d) {
            bestD[k] = bestD[k - 1];
            bestI[k] = bestI[k - 1];
            k--;
          }
          bestD[k] = d;
          bestI[k] = i;
        }
      }
      let ws = 0;
      for (let k = 0; k < K; k++) ws += 1 / (bestD[k] + 0.004);
      for (let k = 0; k < K; k++) {
        const i = bestI[k];
        nodes[v * K + k] = i;
        weights[v * K + k] = 1 / (bestD[k] + 0.004) / ws;
        const dx = x - P[i * 3], dy = y - P[i * 3 + 1], dz = z - P[i * 3 + 2];
        const f = i * 9;
        const o = (v * K + k) * 3;
        offsets[o] = dx * F[f] + dy * F[f + 1] + dz * F[f + 2];
        offsets[o + 1] = dx * F[f + 3] + dy * F[f + 4] + dz * F[f + 5];
        offsets[o + 2] = dx * F[f + 6] + dy * F[f + 7] + dz * F[f + 8];
      }
    }
    return { nodes, weights, offsets };
  }

  private computeFrames(P: ArrayLike<number>, F: Float64Array): void {
    const n = this.sim.n;
    for (let i = 0; i < n; i++) {
      const a = this.refA[i] * 3, b = this.refB[i] * 3, o = i * 3;
      let ex = P[a] - P[o], ey = P[a + 1] - P[o + 1], ez = P[a + 2] - P[o + 2];
      let l = Math.hypot(ex, ey, ez) || 1;
      ex /= l; ey /= l; ez /= l;
      let fx = P[b] - P[o], fy = P[b + 1] - P[o + 1], fz = P[b + 2] - P[o + 2];
      const d = fx * ex + fy * ey + fz * ez;
      fx -= d * ex; fy -= d * ey; fz -= d * ez;
      l = Math.hypot(fx, fy, fz) || 1;
      fx /= l; fy /= l; fz /= l;
      const f = i * 9;
      F[f] = ex; F[f + 1] = ey; F[f + 2] = ez;
      F[f + 3] = fx; F[f + 4] = fy; F[f + 5] = fz;
      F[f + 6] = ey * fz - ez * fy; F[f + 7] = ez * fx - ex * fz; F[f + 8] = ex * fy - ey * fx;
    }
  }

  private skinInto(pm: PanelMesh): void {
    const P = this.sim.pos;
    const F = this.frames;
    const { nodes, weights, offsets } = pm.skin;
    const attr = pm.geo.getAttribute('position') as THREE.BufferAttribute;
    const out = attr.array as Float32Array;
    const K = RENDER.skinNodes;
    const nv = out.length / 3;
    for (let v = 0; v < nv; v++) {
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < K; k++) {
        const j = v * K + k;
        const i = nodes[j];
        const w = weights[j];
        const o = j * 3;
        const f = i * 9;
        const ox = offsets[o], oy = offsets[o + 1], oz = offsets[o + 2];
        x += w * (P[i * 3] + ox * F[f] + oy * F[f + 3] + oz * F[f + 6]);
        y += w * (P[i * 3 + 1] + ox * F[f + 1] + oy * F[f + 4] + oz * F[f + 7]);
        z += w * (P[i * 3 + 2] + ox * F[f + 2] + oy * F[f + 5] + oz * F[f + 8]);
      }
      out[v * 3] = x;
      out[v * 3 + 1] = y;
      out[v * 3 + 2] = z;
    }
    attr.needsUpdate = true;
    pm.geo.computeVertexNormals();
  }

  /** Re-skin every attached panel from the current node positions. */
  update(): void {
    this.computeFrames(this.sim.pos, this.frames);
    this.skinInto(this.body);
    for (const p of this.panels) if (!p.detached) this.skinInto(p);
  }

  /**
   * Freezes a panel's current shape into a local frame around its centroid and
   * returns the centroid so it can be handed to the debris pool.
   */
  detach(i: number): THREE.Vector3 {
    const pm = this.panels[i];
    pm.detached = true;
    const attr = pm.geo.getAttribute('position') as THREE.BufferAttribute;
    const a = attr.array as Float32Array;
    const c = new THREE.Vector3();
    const nv = a.length / 3;
    for (let v = 0; v < nv; v++) c.add(new THREE.Vector3(a[v * 3], a[v * 3 + 1], a[v * 3 + 2]));
    c.divideScalar(nv);
    for (let v = 0; v < nv; v++) {
      a[v * 3] -= c.x;
      a[v * 3 + 1] -= c.y;
      a[v * 3 + 2] -= c.z;
    }
    attr.needsUpdate = true;
    pm.geo.computeVertexNormals();
    pm.geo.computeBoundingSphere();
    return c;
  }

  reattachAll(): void {
    for (const p of this.panels) {
      p.detached = false;
      p.debrisSlot = -1;
      p.mesh.position.set(0, 0, 0);
      p.mesh.quaternion.identity();
      p.mesh.visible = true;
    }
    this.update();
  }
}

/** World height of the settled cage floor (used only to place the wheel arches). */
function restFloorWorld(sim: Sim): number {
  return sim.pos[1] - sim.def.pos[1];
}
