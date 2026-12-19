// Launch helpers and the seeded crash batch. Shared by the tests and the in-game
// "Wall 100" / "Ramp 100" / "Run 50 crashes" buttons.
import { CAR, WORLD } from '../config';
import { Rng } from './rng';
import { Sim } from './sim';

const NOSE = CAR.bumperX;

export function launchAtWall(sim: Sim, kmh: number, yawDeg = 0, offsetZ = 0): void {
  const yaw = (yawDeg * Math.PI) / 180;
  const w = sim.world.wall;
  const cx = w.x0 - WORLD.launchGap - NOSE * Math.cos(yaw) - 1.0 * Math.abs(Math.sin(yaw));
  const cz = offsetZ - NOSE * Math.sin(yaw);
  sim.place(cx, cz, yaw, kmh / 3.6);
}

export function launchAtRamp(sim: Sim, kmh: number, yawDeg = 0, offsetZ = 0): void {
  const yaw = (yawDeg * Math.PI) / 180;
  const r = sim.world.ramp;
  const cx = r.x0 - WORLD.rampRunUp - NOSE * Math.cos(yaw);
  const cz = (r.z0 + r.z1) / 2 + offsetZ - NOSE * Math.sin(yaw);
  sim.place(cx, cz, yaw, kmh / 3.6);
}

export interface CrashSpec {
  seed: number;
  target: 'wall' | 'ramp';
  kmh: number;
  yawDeg: number;
  offsetZ: number;
}

export function crashSpec(seed: number): CrashSpec {
  const rng = new Rng(seed * 7919 + 17);
  const target = rng.next() < 0.5 ? 'wall' : 'ramp';
  const kmh = rng.range(40, 160);
  const yawDeg = target === 'wall' ? rng.range(-35, 35) : rng.range(-15, 15);
  const offsetZ = target === 'wall' ? rng.range(-6, 6) : rng.range(-2, 2);
  return { seed, target, kmh, yawDeg, offsetZ };
}

export interface CrashResult {
  spec: CrashSpec;
  nan: boolean;
  resets: number;
  maxNodeSpeed: number;
  insideObstacle: number; // node-steps found inside the wall/ramp after collision
  tunnelled: number; // nodes found behind the wall that never went over it
  energyStart: number;
  maxEnergyRise: number; // J, max over time of E(t) - E(0) - engineWork
  peakG: number;
  damage: number;
  broken: number;
}

/** Runs one seeded crash and checks every invariant at every step. */
export function runCrash(sim: Sim, spec: CrashSpec, seconds = 2.5): CrashResult {
  if (spec.target === 'wall') launchAtWall(sim, spec.kmh, spec.yawDeg, spec.offsetZ);
  else launchAtRamp(sim, spec.kmh, spec.yawDeg, spec.offsetZ);
  const resets0 = sim.resetCount;
  const e0 = sim.energy();
  let maxRise = -Infinity;
  let maxV = 0;
  let inside = 0;
  let nan = false;
  const w = sim.world.wall;
  const steps = Math.round(seconds / sim.dt);
  const n = sim.n;
  const wentOver = new Uint8Array(n);
  for (let s = 0; s < steps; s++) {
    sim.step();
    for (let i = 0; i < n; i++) {
      const x = sim.pos[i * 3];
      const y = sim.pos[i * 3 + 1];
      const z = sim.pos[i * 3 + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) nan = true;
      if (sim.world.insideWall(x, y, z, 1e-6) || sim.world.insideRamp(x, y, z, 1e-6)) inside++;
      if (y >= w.height) wentOver[i] = 1;
    }
    if (s % 5 === 0) {
      const rise = sim.energy() - e0 - sim.engineWork;
      if (rise > maxRise) maxRise = rise;
      const v = sim.maxNodeSpeed();
      if (v > maxV) maxV = v;
    }
    if (s % 16 === 0) {
      sim.updateDamage();
      sim.events.length = 0;
      sim.clearFrame();
    }
  }
  let tunnelled = 0;
  for (let i = 0; i < n; i++) {
    const x = sim.pos[i * 3];
    const z = sim.pos[i * 3 + 2];
    if (x > w.x1 && z > w.z0 && z < w.z1 && !wentOver[i]) tunnelled++;
  }
  sim.updateDamage();
  return {
    spec,
    nan,
    resets: sim.resetCount - resets0,
    maxNodeSpeed: maxV,
    insideObstacle: inside,
    tunnelled,
    energyStart: e0,
    maxEnergyRise: maxRise,
    peakG: sim.peakG,
    damage: sim.damage,
    broken: sim.brokenCount,
  };
}

/** Wall test at a given speed; returns permanent crush etc. after the car settles. */
export function wallTest(sim: Sim, kmh: number, seconds = 3) {
  launchAtWall(sim, kmh);
  let maxCrush = 0;
  const steps = Math.round(seconds / sim.dt);
  for (let s = 0; s < steps; s++) {
    sim.step();
    if (s % 10 === 0) {
      const c = sim.frontCrush();
      if (c > maxCrush) maxCrush = c;
    }
  }
  sim.updateDamage();
  return {
    kmh,
    crush: sim.frontCrush(),
    maxCrush,
    cabinRatio: sim.cabinLengthRatio(),
    peakG: sim.peakG,
    damage: sim.damage,
    broken: sim.brokenCount,
    bent: sim.bentCount,
    resets: sim.resetCount,
  };
}
