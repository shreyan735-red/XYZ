// Loose pieces (panels, wheels) as simple rigid boxes that tumble and bounce.
// Pure math, fixed pool of DEBRIS.maxPieces. Variable frame dt, internally sub-stepped.
import { DEBRIS, PHYSICS } from '../config';
import { World } from './world';

export class DebrisPool {
  readonly max = DEBRIS.maxPieces;
  readonly active: Uint8Array;
  readonly pos: Float64Array; // 3 per piece
  readonly vel: Float64Array;
  readonly quat: Float64Array; // x y z w
  readonly ang: Float64Array; // angular velocity (world)
  readonly half: Float64Array; // box half extents (local)
  readonly tag: Int32Array; // owner id (render uses it)
  private readonly tmpP = new Float64Array(3);
  private readonly tmpPrev = new Float64Array(3);
  private next = 0;

  constructor(private readonly world: World) {
    const m = this.max;
    this.active = new Uint8Array(m);
    this.pos = new Float64Array(m * 3);
    this.vel = new Float64Array(m * 3);
    this.quat = new Float64Array(m * 4);
    this.ang = new Float64Array(m * 3);
    this.half = new Float64Array(m * 3);
    this.tag = new Int32Array(m).fill(-1);
  }

  /** Spawns a piece; when the pool is full the oldest piece is recycled. Returns slot. */
  spawn(tag: number, p: ArrayLike<number>, v: ArrayLike<number>, q: ArrayLike<number>, w: ArrayLike<number>, half: ArrayLike<number>): number {
    let slot = -1;
    for (let i = 0; i < this.max; i++) if (!this.active[i]) { slot = i; break; }
    if (slot < 0) slot = this.next = (this.next + 1) % this.max;
    this.active[slot] = 1;
    this.tag[slot] = tag;
    for (let k = 0; k < 3; k++) {
      this.pos[slot * 3 + k] = p[k];
      this.vel[slot * 3 + k] = v[k];
      this.ang[slot * 3 + k] = w[k];
      this.half[slot * 3 + k] = half[k];
    }
    for (let k = 0; k < 4; k++) this.quat[slot * 4 + k] = q[k];
    return slot;
  }

  clear(): void {
    this.active.fill(0);
    this.tag.fill(-1);
  }

  count(): number {
    let c = 0;
    for (let i = 0; i < this.max; i++) c += this.active[i];
    return c;
  }

  update(frameDt: number): void {
    const sub = Math.max(1, Math.ceil(frameDt / 0.004));
    const dt = frameDt / sub;
    for (let s = 0; s < sub; s++) for (let i = 0; i < this.max; i++) if (this.active[i]) this.stepPiece(i, dt);
  }

  private stepPiece(i: number, dt: number): void {
    const p = this.pos;
    const v = this.vel;
    const q = this.quat;
    const w = this.ang;
    const i3 = i * 3;
    const i4 = i * 4;
    v[i3 + 1] -= PHYSICS.gravity * dt;
    const prev = this.tmpPrev;
    prev[0] = p[i3];
    prev[1] = p[i3 + 1];
    prev[2] = p[i3 + 2];
    p[i3] += v[i3] * dt;
    p[i3 + 1] += v[i3 + 1] * dt;
    p[i3 + 2] += v[i3 + 2] * dt;
    // integrate orientation: q += 0.5 * (w,0) * q * dt
    const qx = q[i4], qy = q[i4 + 1], qz = q[i4 + 2], qw = q[i4 + 3];
    const wx = w[i3], wy = w[i3 + 1], wz = w[i3 + 2];
    let nx = qx + 0.5 * dt * (wx * qw + wy * qz - wz * qy);
    let ny = qy + 0.5 * dt * (wy * qw + wz * qx - wx * qz);
    let nz = qz + 0.5 * dt * (wz * qw + wx * qy - wy * qx);
    let nw = qw + 0.5 * dt * (-wx * qx - wy * qy - wz * qz);
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw) || 1;
    nx /= l; ny /= l; nz /= l; nw /= l;
    q[i4] = nx; q[i4 + 1] = ny; q[i4 + 2] = nz; q[i4 + 3] = nw;

    // lowest box corner (world y) => ground contact
    const hx = this.half[i3], hy = this.half[i3 + 1], hz = this.half[i3 + 2];
    let minY = Infinity;
    let cx = 0, cz = 0, cy = 0;
    for (let c = 0; c < 8; c++) {
      const lx = c & 1 ? hx : -hx;
      const ly = c & 2 ? hy : -hy;
      const lz = c & 4 ? hz : -hz;
      // rotate (lx,ly,lz) by q
      const tx = 2 * (ny * lz - nz * ly);
      const ty = 2 * (nz * lx - nx * lz);
      const tz = 2 * (nx * ly - ny * lx);
      const rx = lx + nw * tx + (ny * tz - nz * ty);
      const ry = ly + nw * ty + (nz * tx - nx * tz);
      const rz = lz + nw * tz + (nx * ty - ny * tx);
      if (p[i3 + 1] + ry < minY) {
        minY = p[i3 + 1] + ry;
        cx = rx; cy = ry; cz = rz;
      }
    }
    if (minY < 0) {
      p[i3 + 1] -= minY;
      // contact point velocity = v + w x r
      const vy = v[i3 + 1] + (wz * cx - wx * cz);
      if (vy < 0) {
        const j = -(1 + DEBRIS.restitution) * vy * 0.5; // per unit mass, ~half goes to spin
        v[i3 + 1] += j;
        // spin from the off-centre contact: dw ~ (r x J) / (m r^2)
        const r2 = cx * cx + cy * cy + cz * cz + 1e-3;
        w[i3] += (-cz * j) / r2; // (r x (0,j,0)) = (-rz*j, 0, rx*j)
        w[i3 + 2] += (cx * j) / r2;
      }
      const f = Math.max(0, 1 - DEBRIS.friction * 9.81 * dt * 2);
      v[i3] *= f;
      v[i3 + 2] *= f;
      w[i3] *= 0.98; w[i3 + 1] *= 0.98; w[i3 + 2] *= 0.98;
    }
    // wall / ramp: treat the centre as a point (cheap, good enough for loose panels)
    const tp = this.tmpP;
    tp[0] = p[i3]; tp[1] = p[i3 + 1]; tp[2] = p[i3 + 2];
    const mask = this.world.collide(tp, prev, 0);
    if (mask & 6) {
      const n = this.world.n;
      p[i3] = tp[0]; p[i3 + 1] = tp[1]; p[i3 + 2] = tp[2];
      const vn = v[i3] * n[0] + v[i3 + 1] * n[1] + v[i3 + 2] * n[2];
      if (vn < 0) {
        const j = -(1 + DEBRIS.restitution) * vn;
        v[i3] += j * n[0]; v[i3 + 1] += j * n[1]; v[i3 + 2] += j * n[2];
      }
    }
    // rest: kill tiny motion so pieces settle
    if (minY < 0.01 && Math.abs(v[i3 + 1]) < 0.2 && v[i3] * v[i3] + v[i3 + 2] * v[i3 + 2] < 0.04) {
      v[i3] *= 0.9; v[i3 + 2] *= 0.9; w[i3] *= 0.9; w[i3 + 1] *= 0.9; w[i3 + 2] *= 0.9;
    }
  }
}
