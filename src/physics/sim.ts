// Node-beam car simulation. Pure TypeScript: no three.js, no DOM.
// Fixed step, semi-implicit (symplectic) Euler. Flat typed arrays; step() allocates nothing.
import { CAR, DAMAGE, DEBRIS, PHYSICS, WHEELS, WORLD } from '../config';
import { buildCarDef, CarDef } from './carDef';
import { World } from './world';

export interface Controls {
  throttle: number; // 0..1
  brake: number; // 0..1 (reverses when stopped)
  steer: number; // -1 left .. +1 right
}

export type SimEvent =
  | { type: 'wheel'; wheel: number }
  | { type: 'panel'; panel: number }
  | { type: 'reset'; reason: string };

interface Snapshot {
  pos: Float64Array;
  prev: Float64Array;
  vel: Float64Array;
  rest: Float64Array;
  broken: Uint8Array;
  comp: Float64Array;
  wheelDetached: Uint8Array;
  panelDetached: Uint8Array;
  wheelSpin: Float64Array;
  scalars: Float64Array;
}

const NW = 4;

export class Sim {
  readonly def: CarDef;
  readonly world = new World();
  readonly n: number;
  readonly nb: number;
  readonly dt = PHYSICS.dt;

  // nodes
  readonly pos: Float64Array;
  readonly prev: Float64Array;
  readonly vel: Float64Array;
  readonly force: Float64Array;
  readonly mass: Float64Array;
  readonly invMass: Float64Array;
  readonly totalMass: number;
  /** per node: strongest normal velocity removed by a contact during the current frame */
  readonly contactSpeed: Float64Array;

  // beams
  readonly beamA: Int32Array;
  readonly beamB: Int32Array;
  readonly k: Float64Array;
  readonly c: Float64Array;
  readonly rest: Float64Array;
  readonly rest0: Float64Array;
  readonly yieldStrain: Float64Array;
  readonly breakStrain: Float64Array;
  readonly broken: Uint8Array;

  // wheels
  readonly comp = new Float64Array(NW); // suspension compression (m)
  readonly wheelPos = new Float64Array(NW * 3); // wheel centre (world)
  readonly wheelFwd = new Float64Array(NW * 3); // steered forward axis
  readonly wheelUp = new Float64Array(NW * 3);
  readonly wheelRight = new Float64Array(NW * 3);
  readonly wheelLoad = new Float64Array(NW);
  readonly wheelSlip = new Float64Array(NW); // sliding speed at contact (m/s)
  readonly wheelContact = new Uint8Array(NW);
  readonly wheelSpin = new Float64Array(NW); // visual rotation angle
  readonly wheelSpinVel = new Float64Array(NW);
  readonly wheelDetached = new Uint8Array(NW);
  readonly panelDetached: Uint8Array;
  private readonly hubBeams: Int32Array[];
  private readonly panelBeams: Int32Array[];

  // controls & state
  readonly controls: Controls = { throttle: 0, brake: 0, steer: 0 };
  steerAngle = 0;
  time = 0;
  steps = 0;
  speed = 0; // forward speed of the cabin (m/s)
  powerFactor = 1;
  engineWork = 0; // J of positive work done by the drive (for energy accounting)
  driveForce = 0; // last total drive force (N), for audio
  // metrics
  gNow = 0;
  peakG = 0;
  damage = 0; // 0..100
  brokenCount = 0;
  bentCount = 0;
  resetCount = 0;
  readonly log: string[] = [];
  readonly events: SimEvent[] = [];
  // per-frame effect accumulators (render clears them)
  frameImpact = 0;
  readonly frameImpactPos = new Float64Array(3);
  frameScrape = 0;
  readonly frameScrapePos = new Float64Array(3);
  frameBroken = 0;

  private readonly cabinVel = new Float64Array(3);
  private readonly accF = new Float64Array(3);
  private cabinVelInit = false;
  private readonly cabinMass: number;
  private readonly cabinList: Int32Array;
  private readonly fwdNodeA: number; // rear bulkhead centre (belt)
  private readonly fwdNodeB: number; // front bulkhead centre (belt)
  private readonly lenFront0: number;
  private readonly lenCabin0: number;

  private base!: Snapshot;
  private readonly tmpC = new Float64Array(3);

  constructor() {
    const def = (this.def = buildCarDef());
    const n = (this.n = def.nodeCount);
    const nb = (this.nb = def.beamCount);
    this.pos = new Float64Array(n * 3);
    this.prev = new Float64Array(n * 3);
    this.vel = new Float64Array(n * 3);
    this.force = new Float64Array(n * 3);
    this.contactSpeed = new Float64Array(n);
    this.mass = Float64Array.from(def.mass);
    this.invMass = this.mass.map((m) => 1 / m);
    this.totalMass = this.mass.reduce((a, b) => a + b, 0);

    this.beamA = def.beamA;
    this.beamB = def.beamB;
    this.k = new Float64Array(nb);
    this.c = new Float64Array(nb);
    this.rest = new Float64Array(nb);
    this.rest0 = new Float64Array(nb);
    this.yieldStrain = new Float64Array(nb);
    this.breakStrain = new Float64Array(nb);
    this.broken = new Uint8Array(nb);
    const mats = [CAR.cabin, CAR.crumple, CAR.bumper];
    for (let b = 0; b < nb; b++) {
      const m = mats[def.beamZone[b]];
      this.k[b] = m.k;
      this.c[b] = m.c;
      this.yieldStrain[b] = m.yieldStrain;
      this.breakStrain[b] = m.breakStrain;
      const a = def.beamA[b] * 3;
      const c = def.beamB[b] * 3;
      const L = Math.hypot(def.pos[c] - def.pos[a], def.pos[c + 1] - def.pos[a + 1], def.pos[c + 2] - def.pos[a + 2]);
      this.rest[b] = L;
      this.rest0[b] = L;
    }

    this.hubBeams = def.wheels.map((w) => this.beamsTouching([w.hub]));
    this.panelBeams = def.panels.map((p) => this.beamsTouching(p.nodes));
    this.panelDetached = new Uint8Array(def.panels.length);

    this.cabinList = Int32Array.from(def.cabinNodes);
    let cm = 0;
    for (const i of def.cabinNodes) cm += this.mass[i];
    this.cabinMass = cm;
    const centreOf = (ids: number[]) => ids.find((i) => def.kind[i] === 'belt' && Math.abs(def.pos[i * 3 + 2]) < 1e-9)!;
    this.fwdNodeA = centreOf(def.rearBulkhead);
    this.fwdNodeB = centreOf(def.frontBulkhead);

    // Place the cage at the spawn point, resting height, then let it settle.
    // wheel centre at y = radius with ~static compression => hub height
    const clearance = WHEELS.radius - WHEELS.attachUp + WHEELS.restLength - 0.07;
    for (let i = 0; i < n; i++) {
      this.pos[i * 3] = def.pos[i * 3] + WORLD.spawn.x;
      this.pos[i * 3 + 1] = def.pos[i * 3 + 1] + clearance;
      this.pos[i * 3 + 2] = def.pos[i * 3 + 2] + WORLD.spawn.z;
    }
    this.prev.set(this.pos);
    this.settle(2.5);
    this.lenFront0 = this.frontLength();
    this.lenCabin0 = this.cabinLength();
    this.base = this.snapshot();
  }

  private beamsTouching(nodes: number[]): Int32Array {
    const set = new Set(nodes);
    const out: number[] = [];
    for (let b = 0; b < this.nb; b++) if (set.has(this.beamA[b]) || set.has(this.beamB[b])) out.push(b);
    return Int32Array.from(out);
  }

  /** Let the car come to rest on its wheels (construction only). */
  private settle(seconds: number): void {
    const steps = Math.round(seconds / this.dt);
    for (let s = 0; s < steps; s++) {
      this.step();
      // extra global damping only while building the rest pose
      const f = s < steps - 200 ? 0.995 : 0.9;
      for (let i = 0; i < this.vel.length; i++) this.vel[i] *= f;
    }
    this.vel.fill(0);
    this.prev.set(this.pos);
    this.time = 0;
    this.steps = 0;
    this.peakG = 0;
    this.gNow = 0;
    this.accF.fill(0);
    this.cabinVelInit = false;
    this.engineWork = 0;
    this.clearFrame();
    this.events.length = 0;
  }

  // ---------------------------------------------------------------- snapshot

  snapshot(): Snapshot {
    return {
      pos: this.pos.slice(),
      prev: this.prev.slice(),
      vel: this.vel.slice(),
      rest: this.rest.slice(),
      broken: this.broken.slice(),
      comp: this.comp.slice(),
      wheelDetached: this.wheelDetached.slice(),
      panelDetached: this.panelDetached.slice(),
      wheelSpin: this.wheelSpin.slice(),
      scalars: Float64Array.of(this.steerAngle, this.time, this.steps, this.peakG, this.gNow, this.engineWork, this.powerFactor),
    };
  }

  restore(s: Snapshot): void {
    this.pos.set(s.pos);
    this.prev.set(s.prev);
    this.vel.set(s.vel);
    this.rest.set(s.rest);
    this.broken.set(s.broken);
    this.comp.set(s.comp);
    this.wheelDetached.set(s.wheelDetached);
    this.panelDetached.set(s.panelDetached);
    this.wheelSpin.set(s.wheelSpin);
    [this.steerAngle, this.time, this.steps, this.peakG, this.gNow, this.engineWork, this.powerFactor] = s.scalars;
    this.force.fill(0);
    this.wheelSpinVel.fill(0);
    this.accF.fill(0);
    this.cabinVelInit = false;
    this.controls.throttle = this.controls.brake = this.controls.steer = 0;
    this.updateDamage();
    this.clearFrame();
    this.updateWheelGeometry();
  }

  /** Back to the original parked state, bit for bit. */
  reset(): void {
    this.restore(this.base);
  }

  /**
   * Reset, then move the car rigidly to (x, z) with heading yaw (rad, 0 = +x,
   * positive turns towards +z) and give every node the same forward velocity.
   */
  place(x: number, z: number, yaw: number, speed: number): void {
    this.restore(this.base);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const sx = WORLD.spawn.x;
    const sz = WORLD.spawn.z;
    for (let i = 0; i < this.n; i++) {
      const ix = i * 3;
      const lx = this.pos[ix] - sx;
      const lz = this.pos[ix + 2] - sz;
      this.pos[ix] = x + lx * c - lz * s;
      this.pos[ix + 2] = z + lx * s + lz * c;
      this.vel[ix] = speed * c;
      this.vel[ix + 1] = 0;
      this.vel[ix + 2] = speed * s;
    }
    this.prev.set(this.pos);
    this.updateWheelGeometry();
  }

  // ---------------------------------------------------------------- step

  step(): void {
    const dt = this.dt;
    const n = this.n;
    const pos = this.pos;
    const vel = this.vel;
    const f = this.force;
    const g = PHYSICS.gravity;

    // Gravity + air drag (drag acts on the centre of mass, shared by mass).
    let vx = 0;
    let vy = 0;
    let vz = 0;
    for (let i = 0; i < n; i++) {
      const m = this.mass[i];
      vx += vel[i * 3] * m;
      vy += vel[i * 3 + 1] * m;
      vz += vel[i * 3 + 2] * m;
    }
    vx /= this.totalMass;
    vy /= this.totalMass;
    vz /= this.totalMass;
    const vmag = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const dragK = (PHYSICS.airDragCoeff * vmag) / this.totalMass;
    for (let i = 0; i < n; i++) {
      const m = this.mass[i];
      f[i * 3] = -dragK * vx * m;
      f[i * 3 + 1] = -m * g - dragK * vy * m;
      f[i * 3 + 2] = -dragK * vz * m;
    }

    this.beamForces();
    this.wheelForces();

    // Integrate (semi-implicit Euler) and collide.
    const prev = this.prev;
    const maxV2 = PHYSICS.maxNodeSpeed * PHYSICS.maxNodeSpeed;
    let bad = false;
    const world = this.world;
    const nrm = world.n;
    for (let i = 0; i < n; i++) {
      const ix = i * 3;
      const im = this.invMass[i];
      let ux = vel[ix] + f[ix] * im * dt;
      let uy = vel[ix + 1] + f[ix + 1] * im * dt;
      let uz = vel[ix + 2] + f[ix + 2] * im * dt;
      const v2 = ux * ux + uy * uy + uz * uz;
      if (!(v2 < maxV2)) bad = true; // also catches NaN
      prev[ix] = pos[ix];
      prev[ix + 1] = pos[ix + 1];
      prev[ix + 2] = pos[ix + 2];
      pos[ix] += ux * dt;
      pos[ix + 1] += uy * dt;
      pos[ix + 2] += uz * dt;
      const mask = world.collide(pos, prev, i);
      if (mask !== 0) {
        // inelastic normal response + Coulomb friction on the tangential part
        const vn = ux * nrm[0] + uy * nrm[1] + uz * nrm[2];
        if (vn < 0) {
          const dvn = -vn * (1 + CAR.restitution);
          ux += dvn * nrm[0];
          uy += dvn * nrm[1];
          uz += dvn * nrm[2];
          const tx = ux - (ux * nrm[0] + uy * nrm[1] + uz * nrm[2]) * nrm[0];
          const ty = uy - (ux * nrm[0] + uy * nrm[1] + uz * nrm[2]) * nrm[1];
          const tz = uz - (ux * nrm[0] + uy * nrm[1] + uz * nrm[2]) * nrm[2];
          const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
          const mu = mask & 2 ? CAR.wallFriction : CAR.groundFriction;
          const drop = mu * dvn;
          const scale = vt > drop ? drop / vt : 1;
          ux -= tx * scale;
          uy -= ty * scale;
          uz -= tz * scale;
          if (dvn > this.contactSpeed[i]) this.contactSpeed[i] = dvn;
          if (dvn > this.frameImpact) {
            this.frameImpact = dvn;
            this.frameImpactPos[0] = pos[ix];
            this.frameImpactPos[1] = pos[ix + 1];
            this.frameImpactPos[2] = pos[ix + 2];
          }
          if (vt > this.frameScrape) {
            this.frameScrape = vt;
            this.frameScrapePos[0] = pos[ix];
            this.frameScrapePos[1] = pos[ix + 1];
            this.frameScrapePos[2] = pos[ix + 2];
          }
        }
      }
      vel[ix] = ux;
      vel[ix + 1] = uy;
      vel[ix + 2] = uz;
    }

    this.time += dt;
    this.steps++;
    if (bad) {
      this.safeReset('node speed above ' + PHYSICS.maxNodeSpeed + ' m/s or NaN at t=' + this.time.toFixed(3) + ' s');
      return;
    }
    this.measureCabin();
  }

  private beamForces(): void {
    const pos = this.pos;
    const vel = this.vel;
    const f = this.force;
    const minR = CAR.minRestRatio;
    const maxR = CAR.maxRestRatio;
    for (let b = 0; b < this.nb; b++) {
      if (this.broken[b]) continue;
      const ia = this.beamA[b] * 3;
      const ib = this.beamB[b] * 3;
      const dx = pos[ib] - pos[ia];
      const dy = pos[ib + 1] - pos[ia + 1];
      const dz = pos[ib + 2] - pos[ia + 2];
      const L = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (L < 1e-9) continue;
      const r0 = this.rest0[b];
      let r = this.rest[b];
      // Plastic bending: keep elastic strain within the yield limit by moving the rest length.
      const ys = this.yieldStrain[b] * r0;
      const ext = L - r;
      if (ext > ys) {
        r = L - ys;
        if (r > maxR * r0) r = maxR * r0;
        this.rest[b] = r;
      } else if (ext < -ys) {
        r = L + ys;
        if (r < minR * r0) r = minR * r0;
        this.rest[b] = r;
      }
      if (L - r0 > this.breakStrain[b] * r0) {
        this.broken[b] = 1;
        this.frameBroken++;
        continue;
      }
      const inv = 1 / L;
      const nx = dx * inv;
      const ny = dy * inv;
      const nz = dz * inv;
      const rv = (vel[ib] - vel[ia]) * nx + (vel[ib + 1] - vel[ia + 1]) * ny + (vel[ib + 2] - vel[ia + 2]) * nz;
      const F = this.k[b] * (L - r) + this.c[b] * rv;
      const fx = F * nx;
      const fy = F * ny;
      const fz = F * nz;
      f[ia] += fx;
      f[ia + 1] += fy;
      f[ia + 2] += fz;
      f[ib] -= fx;
      f[ib + 1] -= fy;
      f[ib + 2] -= fz;
    }
  }

  /** Wheel frames follow the (possibly bent) cage. */
  private updateWheelGeometry(): void {
    const pos = this.pos;
    const W = this.def.wheels;
    for (let w = 0; w < NW; w++) {
      const m = W[w];
      const h = m.hub * 3;
      const a = m.fwdA * 3;
      const b = m.fwdB * 3;
      const u = m.upNode * 3;
      let fx = pos[b] - pos[a];
      let fy = pos[b + 1] - pos[a + 1];
      let fz = pos[b + 2] - pos[a + 2];
      let l = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
      fx /= l;
      fy /= l;
      fz /= l;
      let ux = pos[u] - pos[h];
      let uy = pos[u + 1] - pos[h + 1];
      let uz = pos[u + 2] - pos[h + 2];
      const d = ux * fx + uy * fy + uz * fz;
      ux -= d * fx;
      uy -= d * fy;
      uz -= d * fz;
      l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      ux /= l;
      uy /= l;
      uz /= l;
      // right = fwd x up
      const rx = fy * uz - fz * uy;
      const ry = fz * ux - fx * uz;
      const rz = fx * uy - fy * ux;
      // steering rotates forward towards right
      const ang = m.front ? this.steerAngle : 0;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const wfx = fx * cs + rx * sn;
      const wfy = fy * cs + ry * sn;
      const wfz = fz * cs + rz * sn;
      const wrx = rx * cs - fx * sn;
      const wry = ry * cs - fy * sn;
      const wrz = rz * cs - fz * sn;
      const w3 = w * 3;
      this.wheelFwd[w3] = wfx;
      this.wheelFwd[w3 + 1] = wfy;
      this.wheelFwd[w3 + 2] = wfz;
      this.wheelRight[w3] = wrx;
      this.wheelRight[w3 + 1] = wry;
      this.wheelRight[w3 + 2] = wrz;
      this.wheelUp[w3] = ux;
      this.wheelUp[w3 + 1] = uy;
      this.wheelUp[w3 + 2] = uz;
      // attach point, wheel centre at current suspension length
      const off = -m.side * WHEELS.inset;
      const s = WHEELS.restLength - this.comp[w];
      this.wheelPos[w3] = pos[h] + ux * (WHEELS.attachUp - s) + rx * off;
      this.wheelPos[w3 + 1] = pos[h + 1] + uy * (WHEELS.attachUp - s) + ry * off;
      this.wheelPos[w3 + 2] = pos[h + 2] + uz * (WHEELS.attachUp - s) + rz * off;
    }
  }

  private wheelForces(): void {
    const dt = this.dt;
    const ctl = this.controls;
    const vel = this.vel;
    const f = this.force;
    const W = this.def.wheels;

    // forward speed from cabin axis
    const a = this.fwdNodeA * 3;
    const b = this.fwdNodeB * 3;
    let ax = this.pos[b] - this.pos[a];
    let az = this.pos[b + 2] - this.pos[a + 2];
    let ay = this.pos[b + 1] - this.pos[a + 1];
    const al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
    ax /= al;
    ay /= al;
    az /= al;
    const cv = this.cabinVel;
    const speed = (this.speed = cv[0] * ax + cv[1] * ay + cv[2] * az);

    // steering: speed sensitive limit, slewed
    const v2 = Math.max(speed * speed, 1e-6);
    const gripSteer = Math.atan((WHEELS.wheelbase * WHEELS.friction * PHYSICS.gravity) / v2) + WHEELS.steerSlipMargin * WHEELS.lateralSlipSat;
    const maxSteer = Math.max(WHEELS.minSteer, Math.min(WHEELS.maxSteer, gripSteer));
    const target = Math.max(-1, Math.min(1, ctl.steer)) * maxSteer;
    const ds = WHEELS.steerRate * dt;
    this.steerAngle += Math.max(-ds, Math.min(ds, target - this.steerAngle));

    // drive / brake command (brake reverses when nearly stopped)
    let drive = 0;
    let brake = 0;
    if (ctl.throttle > 0) {
      if (speed > -0.5) drive = ctl.throttle;
      else brake = ctl.throttle;
    }
    if (ctl.brake > 0) {
      if (speed > 0.5) brake = Math.max(brake, ctl.brake);
      else drive -= ctl.brake;
    }
    let driveForce = 0;
    if (drive > 0) {
      const gov = Math.max(0, Math.min(1, (WHEELS.topSpeed - speed) / 3));
      driveForce = drive * Math.min(WHEELS.engineForce, WHEELS.enginePower / Math.max(Math.abs(speed), 1)) * gov;
    } else if (drive < 0) {
      const gov = Math.max(0, Math.min(1, (WHEELS.reverseTopSpeed + speed) / 2));
      driveForce = drive * WHEELS.engineForce * 0.5 * gov;
    }
    driveForce *= this.powerFactor;
    this.driveForce = driveForce;
    const drivePerWheel = driveForce / NW;
    const brakePerWheel = (brake * WHEELS.brakeForce) / NW;

    this.updateWheelGeometry();

    const world = this.world;
    const nrm = world.n;
    const maxT = WHEELS.restLength + WHEELS.radius;
    for (let w = 0; w < NW; w++) {
      const m = W[w];
      const w3 = w * 3;
      if (this.wheelDetached[w]) {
        this.wheelContact[w] = 0;
        this.wheelLoad[w] = 0;
        continue;
      }
      const ux = this.wheelUp[w3];
      const uy = this.wheelUp[w3 + 1];
      const uz = this.wheelUp[w3 + 2];
      const h = m.hub * 3;
      const rx = this.wheelRight[w3];
      const ry = this.wheelRight[w3 + 1];
      const rz = this.wheelRight[w3 + 2];
      // un-steered right is fine for the small inset offset
      const off = -m.side * WHEELS.inset;
      const ox = this.pos[h] + ux * WHEELS.attachUp + rx * off;
      const oy = this.pos[h + 1] + uy * WHEELS.attachUp + ry * off;
      const oz = this.pos[h + 2] + uz * WHEELS.attachUp + rz * off;
      const hit = world.raycast(ox, oy, oz, -ux, -uy, -uz, maxT);
      if (hit < 0) {
        this.comp[w] = 0;
        this.wheelContact[w] = 0;
        this.wheelLoad[w] = 0;
        this.wheelSlip[w] = 0;
        this.wheelSpinVel[w] *= 0.999;
        this.wheelSpin[w] += this.wheelSpinVel[w] * dt;
        continue;
      }
      let susp = hit - WHEELS.radius;
      if (susp < 0) susp = 0;
      const comp = WHEELS.restLength - susp;
      this.comp[w] = comp;
      const nx = nrm[0];
      const ny = nrm[1];
      const nz = nrm[2];
      // Damper velocity = approach speed of the mount towards the surface. Using the
      // mount velocity (not d(comp)/dt) keeps it continuous when a ray suddenly finds
      // a surface (landing, ramp edge), so the damper cannot spike.
      let avx = 0;
      let avy = 0;
      let avz = 0;
      for (let j = 0; j < m.mountNodes.length; j++) {
        const q = m.mountNodes[j] * 3;
        const wt = m.mountWeights[j];
        avx += vel[q] * wt;
        avy += vel[q + 1] * wt;
        avz += vel[q + 2] * wt;
      }
      const nUp = Math.max(0.3, -(nx * -ux + ny * -uy + nz * -uz));
      let compVel = -(avx * nx + avy * ny + avz * nz) / nUp;
      if (compVel > WHEELS.maxDamperVel) compVel = WHEELS.maxDamperVel;
      else if (compVel < -WHEELS.maxDamperVel) compVel = -WHEELS.maxDamperVel;
      let Fs = WHEELS.springK * comp + WHEELS.damperC * compVel;
      if (Fs < 0) Fs = 0;
      else if (Fs > WHEELS.maxSuspensionForce) Fs = WHEELS.maxSuspensionForce;
      // contact-plane basis from the steered wheel forward
      let fx = this.wheelFwd[w3];
      let fy = this.wheelFwd[w3 + 1];
      let fz = this.wheelFwd[w3 + 2];
      const fn = fx * nx + fy * ny + fz * nz;
      fx -= fn * nx;
      fy -= fn * ny;
      fz -= fn * nz;
      const fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      const sx = fy * nz - fz * ny;
      const sy = fz * nx - fx * nz;
      const sz = fx * ny - fy * nx;
      // contact velocity = weighted mount node velocity
      const cvx = avx;
      const cvy = avy;
      const cvz = avz;
      const vl = cvx * fx + cvy * fy + cvz * fz;
      const vs = cvx * sx + cvy * sy + cvz * sz;
      const maxF = (m.front ? WHEELS.friction : WHEELS.friction * WHEELS.rearGrip) * Fs;
      let Fl = drivePerWheel;
      if (brakePerWheel > 0) {
        const bf = Math.min(brakePerWheel, WHEELS.brakeStiffness * Math.abs(vl));
        Fl -= vl > 0 ? bf : -bf;
      }
      const rr = WHEELS.rollingResistance * Fs * Math.max(-1, Math.min(1, vl / 0.5));
      Fl -= rr;
      const denom = Math.max(WHEELS.lowSpeedSlipVel, (m.front ? WHEELS.lateralSlipSat : WHEELS.rearSlipSat) * Math.abs(vl));
      let Fsd = -maxF * Math.max(-1, Math.min(1, vs / denom));
      const mag = Math.sqrt(Fl * Fl + Fsd * Fsd);
      let scale = 1;
      if (mag > maxF && mag > 0) {
        scale = maxF / mag;
        Fl *= scale;
        Fsd *= scale;
      }
      const usedDrive = drivePerWheel * scale;
      if (usedDrive * vl > 0) this.engineWork += usedDrive * vl * dt;
      this.wheelLoad[w] = Fs;
      this.wheelContact[w] = 1;
      this.wheelSlip[w] = Math.abs(vs) + (scale < 1 ? Math.abs(usedDrive) / 2000 : 0);
      this.wheelSpinVel[w] = vl / WHEELS.radius;
      this.wheelSpin[w] += this.wheelSpinVel[w] * dt;
      const Fx = Fs * nx + Fl * fx + Fsd * sx;
      const Fy = Fs * ny + Fl * fy + Fsd * sy;
      const Fz = Fs * nz + Fl * fz + Fsd * sz;
      for (let j = 0; j < m.mountNodes.length; j++) {
        const q = m.mountNodes[j] * 3;
        const wt = m.mountWeights[j];
        f[q] += Fx * wt;
        f[q + 1] += Fy * wt;
        f[q + 2] += Fz * wt;
      }
      // keep the rendered wheel centre at the current suspension length
      this.wheelPos[w3] = ox - ux * susp;
      this.wheelPos[w3 + 1] = oy - uy * susp;
      this.wheelPos[w3 + 2] = oz - uz * susp;
    }
  }

  private measureCabin(): void {
    const vel = this.vel;
    let x = 0;
    let y = 0;
    let z = 0;
    const L = this.cabinList;
    for (let j = 0; j < L.length; j++) {
      const i = L[j];
      const m = this.mass[i];
      x += vel[i * 3] * m;
      y += vel[i * 3 + 1] * m;
      z += vel[i * 3 + 2] * m;
    }
    x /= this.cabinMass;
    y /= this.cabinMass;
    z /= this.cabinMass;
    const cv = this.cabinVel;
    if (this.cabinVelInit) {
      const k = this.dt / (DAMAGE.impactFilterTau + this.dt);
      const af = this.accF;
      af[0] += ((x - cv[0]) / this.dt - af[0]) * k;
      af[1] += ((y - cv[1]) / this.dt - af[1]) * k;
      af[2] += ((z - cv[2]) / this.dt - af[2]) * k;
      this.gNow = Math.sqrt(af[0] * af[0] + af[1] * af[1] + af[2] * af[2]) / PHYSICS.gravity;
      if (this.gNow > this.peakG) this.peakG = this.gNow;
    }
    this.cabinVelInit = true;
    cv[0] = x;
    cv[1] = y;
    cv[2] = z;
  }

  private safeReset(reason: string): void {
    const msg = `[XYZ] physics reset: ${reason}`;
    this.log.push(msg);
    if (this.log.length > 50) this.log.shift();
    // eslint-disable-next-line no-console
    console.warn(msg);
    this.resetCount++;
    const count = this.resetCount;
    this.reset();
    this.resetCount = count;
    this.events.push({ type: 'reset', reason });
  }

  // ---------------------------------------------------------------- per-frame

  clearFrame(): void {
    this.frameImpact = 0;
    this.frameScrape = 0;
    this.frameBroken = 0;
    this.contactSpeed.fill(0);
  }

  /** Damage %, bent/broken counts, power cut, panel and wheel detachment. Call once per frame. */
  updateDamage(): void {
    let sum = 0;
    let bent = 0;
    let brokenN = 0;
    const full = DAMAGE.fullDamagePlasticStrain;
    for (let b = 0; b < this.nb; b++) {
      if (this.broken[b]) {
        brokenN++;
        sum += 1;
        continue;
      }
      const p = Math.abs(this.rest[b] - this.rest0[b]) / this.rest0[b];
      if (p > CAR.bentThreshold) bent++;
      sum += Math.min(1, p / full);
    }
    this.bentCount = bent;
    this.brokenCount = brokenN;
    this.damage = Math.min(100, (100 * DAMAGE.displayScale * sum) / this.nb);
    const crush = Math.max(0, this.frontCrush());
    this.powerFactor = Math.max(WHEELS.minPowerFactor, 1 - ((1 - WHEELS.minPowerFactor) * crush) / WHEELS.frontCrushPowerCut);

    for (let w = 0; w < NW; w++) {
      if (this.wheelDetached[w]) continue;
      const hb = this.hubBeams[w];
      let br = 0;
      for (let j = 0; j < hb.length; j++) br += this.broken[hb[j]];
      if (br >= hb.length * WHEELS.detachBrokenFraction) {
        this.wheelDetached[w] = 1;
        this.comp[w] = 0;
        this.events.push({ type: 'wheel', wheel: w });
      }
    }
    for (let p = 0; p < this.panelDetached.length; p++) {
      if (this.panelDetached[p]) continue;
      const pb = this.panelBeams[p];
      let s = 0;
      let br = 0;
      for (let j = 0; j < pb.length; j++) {
        const b = pb[j];
        if (this.broken[b]) {
          br++;
          s += 1;
        } else s += Math.abs(this.rest[b] - this.rest0[b]) / this.rest0[b];
      }
      if (s / pb.length > DEBRIS.panelDetachStrain || br > pb.length * 0.3) {
        this.panelDetached[p] = 1;
        this.events.push({ type: 'panel', panel: p });
      }
    }
  }

  // ---------------------------------------------------------------- metrics

  private centroid(ids: number[], out: Float64Array): void {
    out[0] = out[1] = out[2] = 0;
    for (const i of ids) {
      out[0] += this.pos[i * 3];
      out[1] += this.pos[i * 3 + 1];
      out[2] += this.pos[i * 3 + 2];
    }
    out[0] /= ids.length;
    out[1] /= ids.length;
    out[2] /= ids.length;
  }

  private distAlongCabin(idsA: number[], idsB: number[]): number {
    const A = new Float64Array(3);
    const B = new Float64Array(3);
    this.centroid(idsA, A);
    this.centroid(idsB, B);
    // cabin axis from rear to front bulkhead
    const R = new Float64Array(3);
    const F = this.tmpC;
    this.centroid(this.def.rearBulkhead, R);
    this.centroid(this.def.frontBulkhead, F);
    let ax = F[0] - R[0];
    let ay = F[1] - R[1];
    let az = F[2] - R[2];
    const l = Math.hypot(ax, ay, az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    return (B[0] - A[0]) * ax + (B[1] - A[1]) * ay + (B[2] - A[2]) * az;
  }

  /** Distance from front bulkhead to the nose station, along the cabin axis. */
  frontLength(): number {
    return this.distAlongCabin(this.def.frontBulkhead, this.def.frontNodes);
  }

  cabinLength(): number {
    return this.distAlongCabin(this.def.rearBulkhead, this.def.frontBulkhead);
  }

  /** Permanent + elastic shortening of the front end (m). */
  frontCrush(): number {
    return this.lenFront0 - this.frontLength();
  }

  cabinLengthRatio(): number {
    return this.cabinLength() / this.lenCabin0;
  }

  /** Total mechanical energy: kinetic + gravity + beam elastic + suspension springs. */
  energy(): number {
    let e = 0;
    const g = PHYSICS.gravity;
    for (let i = 0; i < this.n; i++) {
      const ix = i * 3;
      const v2 = this.vel[ix] ** 2 + this.vel[ix + 1] ** 2 + this.vel[ix + 2] ** 2;
      e += this.mass[i] * (0.5 * v2 + g * this.pos[ix + 1]);
    }
    for (let b = 0; b < this.nb; b++) {
      if (this.broken[b]) continue;
      const ia = this.beamA[b] * 3;
      const ib = this.beamB[b] * 3;
      const L = Math.hypot(this.pos[ib] - this.pos[ia], this.pos[ib + 1] - this.pos[ia + 1], this.pos[ib + 2] - this.pos[ia + 2]);
      const x = L - this.rest[b];
      e += 0.5 * this.k[b] * x * x;
    }
    for (let w = 0; w < NW; w++) if (!this.wheelDetached[w]) e += 0.5 * WHEELS.springK * this.comp[w] ** 2;
    return e;
  }

  kineticEnergy(): number {
    let e = 0;
    for (let i = 0; i < this.n; i++) {
      const ix = i * 3;
      e += 0.5 * this.mass[i] * (this.vel[ix] ** 2 + this.vel[ix + 1] ** 2 + this.vel[ix + 2] ** 2);
    }
    return e;
  }

  maxNodeSpeed(): number {
    let m = 0;
    for (let i = 0; i < this.n; i++) {
      const ix = i * 3;
      const v = Math.hypot(this.vel[ix], this.vel[ix + 1], this.vel[ix + 2]);
      if (v > m) m = v;
    }
    return m;
  }

  /**
   * Per-node explicit-integration stability number for semi-implicit Euler.
   * For a damped oscillator x'' = -w^2 x - gam x', symplectic Euler is stable iff
   * w^2 dt^2 + 2 gam dt < 4. Using a Gershgorin bound on M^-1 K (and M^-1 C)
   * over the node's beams: w^2 <= sum_j k_ij (1/m_i + 1/sqrt(m_i m_j)), same for gam.
   * Returns s_i = w^2 dt^2 + 2 gam dt (must stay below 4).
   */
  stabilityNumbers(): Float64Array {
    const s = new Float64Array(this.n);
    const kk = new Float64Array(this.n);
    const cc = new Float64Array(this.n);
    for (let b = 0; b < this.nb; b++) {
      const i = this.beamA[b];
      const j = this.beamB[b];
      const mi = this.mass[i];
      const mj = this.mass[j];
      const cross = 1 / Math.sqrt(mi * mj);
      kk[i] += this.k[b] * (1 / mi + cross);
      kk[j] += this.k[b] * (1 / mj + cross);
      cc[i] += this.c[b] * (1 / mi + cross);
      cc[j] += this.c[b] * (1 / mj + cross);
    }
    // wheel springs/dampers act on the mount nodes too
    for (const w of this.def.wheels) {
      w.mountNodes.forEach((q, j) => {
        kk[q] += (WHEELS.springK * w.mountWeights[j]) / this.mass[q];
        cc[q] += (WHEELS.damperC * w.mountWeights[j]) / this.mass[q];
      });
    }
    const dt = this.dt;
    for (let i = 0; i < this.n; i++) s[i] = kk[i] * dt * dt + 2 * cc[i] * dt;
    return s;
  }
}
