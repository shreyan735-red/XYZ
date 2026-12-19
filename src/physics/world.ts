// Static world: infinite ground plane (y = 0), one wedge ramp, one box wall.
// Node collision uses the node's previous position to find the face it crossed
// (swept slab test), so fast nodes cannot tunnel through an obstacle as long as
// the obstacle is thicker than one step of travel (150 m/s * 1 ms = 0.15 m).
import { WORLD } from '../config';

export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  height: number;
}

export interface Ramp {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  height: number;
  nx: number; // slope normal (unit), nz = 0
  ny: number;
}

export class World {
  readonly wall: Box;
  readonly ramp: Ramp;
  /** Output of the last collide()/raycast(): contact normal. */
  readonly n = new Float64Array(3);

  constructor() {
    const w = WORLD.wall;
    this.wall = { x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, height: w.height };
    const r = WORLD.ramp;
    const len = Math.hypot(r.length, r.height);
    this.ramp = {
      x0: r.x0,
      x1: r.x0 + r.length,
      z0: r.zCenter - r.width / 2,
      z1: r.zCenter + r.width / 2,
      height: r.height,
      nx: -r.height / len,
      ny: r.length / len,
    };
  }

  rampSurfaceY(x: number): number {
    const r = this.ramp;
    return (r.height * (x - r.x0)) / (r.x1 - r.x0);
  }

  /** Signed distance of a point above the ramp slope plane (plane through (x0, 0)). */
  private rampPlaneDist(x: number, y: number): number {
    return this.ramp.nx * (x - this.ramp.x0) + this.ramp.ny * y;
  }

  insideWall(x: number, y: number, z: number, eps = 0): boolean {
    const w = this.wall;
    return x > w.x0 + eps && x < w.x1 - eps && z > w.z0 + eps && z < w.z1 - eps && y < w.height - eps && y > -1;
  }

  insideRamp(x: number, y: number, z: number, eps = 0): boolean {
    const r = this.ramp;
    if (x <= r.x0 + eps || x >= r.x1 - eps || z <= r.z0 + eps || z >= r.z1 - eps) return false;
    return y >= 0 && this.rampPlaneDist(x, y) < -eps;
  }

  /**
   * Pushes node i out of every obstacle. pos/prev are flat xyz arrays.
   * Writes the contact normal of the last resolved contact into this.n and
   * returns a bit mask: 1 ground, 2 wall, 4 ramp (0 = no contact).
   */
  collide(pos: Float64Array, prev: Float64Array, i: number): number {
    const ix = i * 3;
    let mask = 0;
    // Ground first: the wall and ramp sit on it, and their faces push up or sideways only.
    if (pos[ix + 1] < 0) {
      pos[ix + 1] = 0;
      const n = this.n;
      n[0] = 0;
      n[1] = 1;
      n[2] = 0;
      mask |= 1;
    }
    // Wall (box). Slab method on the segment prev -> pos.
    let x = pos[ix];
    let y = pos[ix + 1];
    let z = pos[ix + 2];
    if (this.insideWall(x, y, z)) {
      const w = this.wall;
      const px = prev[ix];
      const py = prev[ix + 1];
      const pz = prev[ix + 2];
      let bestT = -1;
      let face = -1;
      // entry time for each face the previous position was outside of
      if (px <= w.x0) {
        const t = (w.x0 - px) / (x - px);
        if (t > bestT) (bestT = t), (face = 0);
      }
      if (px >= w.x1) {
        const t = (px - w.x1) / (px - x);
        if (t > bestT) (bestT = t), (face = 1);
      }
      if (pz <= w.z0) {
        const t = (w.z0 - pz) / (z - pz);
        if (t > bestT) (bestT = t), (face = 2);
      }
      if (pz >= w.z1) {
        const t = (pz - w.z1) / (pz - z);
        if (t > bestT) (bestT = t), (face = 3);
      }
      if (py >= w.height) {
        const t = (py - w.height) / (py - y);
        if (t > bestT) (bestT = t), (face = 4);
      }
      if (face < 0) {
        // Started inside (should not happen): use the shallowest face.
        let d = x - w.x0;
        face = 0;
        if (w.x1 - x < d) (d = w.x1 - x), (face = 1);
        if (z - w.z0 < d) (d = z - w.z0), (face = 2);
        if (w.z1 - z < d) (d = w.z1 - z), (face = 3);
        if (w.height - y < d) face = 4;
      }
      const n = this.n;
      n[0] = n[1] = n[2] = 0;
      switch (face) {
        case 0: pos[ix] = w.x0; n[0] = -1; break;
        case 1: pos[ix] = w.x1; n[0] = 1; break;
        case 2: pos[ix + 2] = w.z0; n[2] = -1; break;
        case 3: pos[ix + 2] = w.z1; n[2] = 1; break;
        default: pos[ix + 1] = w.height; n[1] = 1; break;
      }
      mask |= 2;
    }
    // Ramp (wedge).
    x = pos[ix];
    y = pos[ix + 1];
    z = pos[ix + 2];
    if (this.insideRamp(x, y, z)) {
      const r = this.ramp;
      const px = prev[ix];
      const py = prev[ix + 1];
      const pz = prev[ix + 2];
      let bestT = -1;
      let face = -1;
      const dPrev = this.rampPlaneDist(px, py);
      const dNow = this.rampPlaneDist(x, y);
      if (dPrev >= 0) {
        const t = dPrev / (dPrev - dNow);
        if (t > bestT) (bestT = t), (face = 0);
      }
      if (px >= r.x1) {
        const t = (px - r.x1) / (px - x);
        if (t > bestT) (bestT = t), (face = 1);
      }
      if (pz <= r.z0) {
        const t = (r.z0 - pz) / (z - pz);
        if (t > bestT) (bestT = t), (face = 2);
      }
      if (pz >= r.z1) {
        const t = (pz - r.z1) / (pz - z);
        if (t > bestT) (bestT = t), (face = 3);
      }
      if (face < 0) {
        let d = -dNow;
        face = 0;
        if (r.x1 - x < d) (d = r.x1 - x), (face = 1);
        if (z - r.z0 < d) (d = z - r.z0), (face = 2);
        if (r.z1 - z < d) face = 3;
      }
      const n = this.n;
      n[0] = n[1] = n[2] = 0;
      switch (face) {
        case 0:
          pos[ix] -= dNow * r.nx;
          pos[ix + 1] -= dNow * r.ny;
          n[0] = r.nx;
          n[1] = r.ny;
          break;
        case 1: pos[ix] = r.x1; n[0] = 1; break;
        case 2: pos[ix + 2] = r.z0; n[2] = -1; break;
        default: pos[ix + 2] = r.z1; n[2] = 1; break;
      }
      mask |= 4;
    }
    return mask;
  }

  /**
   * Ray from (ox,oy,oz) along unit (dx,dy,dz) against the drivable surfaces
   * (ground and ramp slope). Returns hit distance or -1; normal in this.n.
   */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number {
    let best = -1;
    const n = this.n;
    if (dy < -1e-6 && oy >= 0) {
      const t = -oy / dy;
      if (t <= maxT) {
        best = t;
        n[0] = 0;
        n[1] = 1;
        n[2] = 0;
      }
    }
    const r = this.ramp;
    const nd = r.nx * dx + r.ny * dy;
    const od = this.rampPlaneDist(ox, oy);
    if (nd < -1e-6 && od >= 0) {
      const t = -od / nd;
      if (t <= maxT && (best < 0 || t < best)) {
        const hx = ox + dx * t;
        const hz = oz + dz * t;
        if (hx > r.x0 && hx < r.x1 && hz > r.z0 && hz < r.z1) {
          best = t;
          n[0] = r.nx;
          n[1] = r.ny;
          n[2] = 0;
        }
      }
    }
    return best;
  }
}
