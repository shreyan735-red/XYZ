import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CAR, PHYSICS } from '../src/config';
import { Rng } from '../src/physics/rng';
import { crashSpec, launchAtWall, runCrash, wallTest } from '../src/physics/scenarios';
import { Sim } from '../src/physics/sim';
import { Stepper } from '../src/physics/stepper';

const report = (label: string, data: unknown) => console.log(`[report] ${label}: ${JSON.stringify(data)}`);

function run(sim: Sim, seconds: number, every?: (s: number) => void) {
  const steps = Math.round(seconds / sim.dt);
  for (let s = 0; s < steps; s++) {
    sim.step();
    if (every) every(s);
    if (s % 16 === 0) {
      sim.updateDamage();
      sim.clearFrame();
    }
  }
  sim.updateDamage();
}

describe('structure', () => {
  const sim = new Sim();
  test('cage size, mass and material limits', () => {
    report('cage', { nodes: sim.n, beams: sim.nb, mass: sim.totalMass });
    expect(sim.n).toBeGreaterThanOrEqual(80);
    expect(sim.n).toBeLessThanOrEqual(120);
    expect(sim.nb).toBeGreaterThanOrEqual(500);
    expect(sim.nb).toBeLessThanOrEqual(900);
    expect(sim.totalMass).toBeCloseTo(1400, 6);
    expect(Math.max(...sim.k)).toBeLessThanOrEqual(500_000);
    expect(Math.max(...sim.c)).toBeLessThanOrEqual(400);
    // stiff passenger cell, softer crumple zones
    expect(CAR.cabin.k).toBeGreaterThan(CAR.crumple.k);
  });

  test('every node is inside its explicit stability limit', () => {
    const s = sim.stabilityNumbers();
    const max = Math.max(...s);
    report('stability', { maxS: +max.toFixed(3), limit: 4 });
    for (let i = 0; i < sim.n; i++) expect(s[i]).toBeLessThan(4);
  });

  test('perturbed parked car decays instead of blowing up', () => {
    const sim2 = new Sim();
    const rng = new Rng(42);
    for (let i = 0; i < sim2.pos.length; i++) sim2.pos[i] += rng.range(-0.002, 0.002);
    sim2.prev.set(sim2.pos);
    const e0 = sim2.energy();
    run(sim2, 2);
    expect(sim2.resetCount).toBe(0);
    expect(sim2.maxNodeSpeed()).toBeLessThan(0.01);
    expect(sim2.energy()).toBeLessThan(e0);
    expect(sim2.bentCount).toBe(0);
  });

  test('physics code does not import three.js or touch the DOM', () => {
    const dir = join(__dirname, '../src/physics');
    for (const f of readdirSync(dir)) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/from ['"]three/);
      expect(src, f).not.toMatch(/\b(window|document)\./);
    }
  });
});

describe('parked and driving', () => {
  test('parked 10 s: settles, then moves less than 1 cm, no damage', () => {
    const sim = new Sim();
    run(sim, 1);
    const ref = sim.pos.slice();
    run(sim, 9);
    let maxMove = 0;
    for (let i = 0; i < sim.n; i++) {
      const d = Math.hypot(sim.pos[i * 3] - ref[i * 3], sim.pos[i * 3 + 1] - ref[i * 3 + 1], sim.pos[i * 3 + 2] - ref[i * 3 + 2]);
      maxMove = Math.max(maxMove, d);
    }
    report('parked', { maxMoveMm: +(maxMove * 1000).toFixed(4), bent: sim.bentCount, broken: sim.brokenCount });
    expect(maxMove).toBeLessThan(0.01);
    expect(sim.bentCount).toBe(0);
    expect(sim.brokenCount).toBe(0);
  });

  test('accelerate, steer, brake and reverse on flat ground: no permanent damage', () => {
    const sim = new Sim();
    sim.place(0, 0, Math.PI, 0); // drive towards -x, away from the wall and ramp
    let vmax = 0;
    const phase = (thr: number, brk: number, st: number, secs: number) => {
      run(sim, secs, () => {
        sim.controls.throttle = thr;
        sim.controls.brake = brk;
        sim.controls.steer = st;
        vmax = Math.max(vmax, sim.speed);
      });
    };
    phase(1, 0, 0, 5);
    const v5 = sim.speed;
    phase(1, 0, -1, 2);
    phase(1, 0, 1, 2);
    // brake until stopped (must happen within 6 s); holding brake at standstill then reverses
    let tStop = -1;
    for (let s = 0; s < 6000 && tStop < 0; s++) {
      sim.controls.throttle = 0;
      sim.controls.brake = 1;
      sim.controls.steer = 0;
      sim.step();
      if (Math.abs(sim.speed) < 0.3) tStop = s / 1000;
    }
    const vStop = sim.speed;
    phase(0, 1, 0, 3); // reverse
    const vRev = sim.speed;
    phase(0, 0, 1, 2);
    report('drive', { v5kmh: +(v5 * 3.6).toFixed(1), vmaxKmh: +(vmax * 3.6).toFixed(1), vStop: +vStop.toFixed(2), tStopS: tStop, vRevKmh: +(vRev * 3.6).toFixed(1), bent: sim.bentCount, broken: sim.brokenCount, peakG: +sim.peakG.toFixed(2) });
    expect(v5 * 3.6).toBeGreaterThan(80);
    expect(tStop).toBeGreaterThan(0);
    expect(Math.abs(vStop)).toBeLessThan(1);
    expect(vRev).toBeLessThan(-2);
    expect(sim.bentCount).toBe(0);
    expect(sim.brokenCount).toBe(0);
    expect(sim.resetCount).toBe(0);
  });

  test('top speed is about 200 km/h', () => {
    const sim = new Sim();
    sim.place(0, 0, Math.PI, 0);
    run(sim, 30, () => (sim.controls.throttle = 1));
    report('topSpeed', { kmh: +(sim.speed * 3.6).toFixed(1) });
    expect(sim.speed * 3.6).toBeGreaterThan(185);
    expect(sim.speed * 3.6).toBeLessThan(210);
    expect(sim.bentCount).toBe(0);
  });
});

describe('wall crashes', () => {
  const sim = new Sim();
  const r30 = wallTest(sim, 30);
  const r100 = wallTest(sim, 100);
  const r160 = wallTest(sim, 160);
  report('wall', [r30, r100, r160].map((r) => ({ kmh: r.kmh, crushM: +r.crush.toFixed(3), maxDynCrushM: +r.maxCrush.toFixed(3), cabinRatio: +r.cabinRatio.toFixed(4), peakG: +r.peakG.toFixed(1), damage: +r.damage.toFixed(1), broken: r.broken })));

  test('crush depth increases with speed', () => {
    expect(r100.crush).toBeGreaterThan(r30.crush);
    expect(r160.crush).toBeGreaterThan(r100.crush);
    expect(r100.maxCrush).toBeGreaterThan(r30.maxCrush);
    expect(r160.maxCrush).toBeGreaterThan(r100.maxCrush);
  });
  test('30 km/h crush is under 0.25 m (permanent and dynamic)', () => {
    expect(r30.crush).toBeLessThan(0.25);
    expect(r30.maxCrush).toBeLessThan(0.25);
  });
  test('100 km/h: passenger cell keeps at least 80% of its length', () => {
    expect(r100.cabinRatio).toBeGreaterThanOrEqual(0.8);
  });
  test('no resets during wall crashes', () => {
    expect(r160.resets).toBe(0);
  });
  test('heavy front damage cuts power', () => {
    launchAtWall(sim, 100);
    run(sim, 2);
    report('powerAfter100', { powerFactor: +sim.powerFactor.toFixed(3) });
    expect(sim.powerFactor).toBeLessThan(0.5);
  });
});

describe('50 seeded crashes into wall and ramp', () => {
  const sim = new Sim();
  const results = Array.from({ length: 50 }, (_, i) => runCrash(sim, crashSpec(i)));
  const walls = results.filter((r) => r.spec.target === 'wall').length;
  const worstRise = Math.max(...results.map((r) => r.maxEnergyRise));
  const worstRel = Math.max(...results.map((r) => r.maxEnergyRise / r.energyStart));
  report('crashes', {
    count: results.length,
    walls,
    ramps: results.length - walls,
    kmhRange: [Math.min(...results.map((r) => r.spec.kmh)).toFixed(0), Math.max(...results.map((r) => r.spec.kmh)).toFixed(0)],
    maxNodeSpeed: +Math.max(...results.map((r) => r.maxNodeSpeed)).toFixed(1),
    worstEnergyRiseJ: +worstRise.toFixed(3),
    worstEnergyRiseRel: worstRel,
    maxPeakG: +Math.max(...results.map((r) => r.peakG)).toFixed(1),
    wheelsOrPanelsBroken: results.reduce((a, r) => a + r.broken, 0),
  });

  test('covers both obstacles, 40-160 km/h, varied angles', () => {
    expect(walls).toBeGreaterThan(10);
    expect(results.length - walls).toBeGreaterThan(10);
    expect(Math.min(...results.map((r) => r.spec.kmh))).toBeGreaterThanOrEqual(40);
    expect(Math.max(...results.map((r) => r.spec.kmh))).toBeLessThanOrEqual(160);
    expect(new Set(results.map((r) => Math.round(r.spec.yawDeg))).size).toBeGreaterThan(20);
  });
  test('no NaN, no explosion, no safety reset', () => {
    for (const r of results) {
      expect(r.nan, `seed ${r.spec.seed}`).toBe(false);
      expect(r.resets, `seed ${r.spec.seed}`).toBe(0);
      expect(r.maxNodeSpeed, `seed ${r.spec.seed}`).toBeLessThan(r.spec.kmh / 3.6 + 15);
    }
  });
  test('no node inside or through an obstacle', () => {
    for (const r of results) {
      expect(r.insideObstacle, `seed ${r.spec.seed}`).toBe(0);
      expect(r.tunnelled, `seed ${r.spec.seed}`).toBe(0);
    }
  });
  test('energy never rises without engine input (tolerance 0.1% of start energy)', () => {
    for (const r of results) expect(r.maxEnergyRise, `seed ${r.spec.seed}`).toBeLessThanOrEqual(1e-3 * r.energyStart);
  });
});

describe('reset, determinism, safety', () => {
  test('reset restores the original state exactly', () => {
    const sim = new Sim();
    const a = sim.snapshot();
    runCrash(sim, crashSpec(3));
    launchAtWall(sim, 160);
    run(sim, 1.5);
    expect(sim.brokenCount).toBeGreaterThan(0);
    sim.reset();
    const b = sim.snapshot();
    for (const key of Object.keys(a) as (keyof typeof a)[]) expect(Array.from(b[key]), key).toEqual(Array.from(a[key]));
    expect(sim.bentCount).toBe(0);
  });

  test('same seed gives the same result, bit for bit', () => {
    const s1 = new Sim();
    const s2 = new Sim();
    const r1 = runCrash(s1, crashSpec(7));
    const r2 = runCrash(s2, crashSpec(7));
    expect(r2).toEqual(r1);
    expect(Array.from(s2.pos)).toEqual(Array.from(s1.pos));
    expect(Array.from(s2.rest)).toEqual(Array.from(s1.rest));
    // and again on a reused sim after reset
    s1.reset();
    const r3 = runCrash(s1, crashSpec(7));
    expect(r3).toEqual(r1);
  });

  test('NaN or runaway speed triggers a safe, logged reset', () => {
    const sim = new Sim();
    const base = sim.snapshot();
    launchAtWall(sim, 50);
    run(sim, 0.2);
    sim.vel[10] = NaN;
    sim.step();
    expect(sim.resetCount).toBe(1);
    expect(sim.log.length).toBe(1);
    expect(sim.events.some((e) => e.type === 'reset')).toBe(true);
    expect(Array.from(sim.pos)).toEqual(Array.from(base.pos));
    sim.vel[4] = PHYSICS.maxNodeSpeed * 2;
    sim.step();
    expect(sim.resetCount).toBe(2);
  });

  test('a wheel detaches when its mounting beams break', () => {
    const sim = new Sim();
    const hub = sim.def.wheels[0].hub;
    for (let b = 0; b < sim.nb; b++) if (sim.beamA[b] === hub || sim.beamB[b] === hub) sim.broken[b] = 1;
    sim.updateDamage();
    expect(sim.wheelDetached[0]).toBe(1);
    expect(sim.events.some((e) => e.type === 'wheel' && e.wheel === 0)).toBe(true);
  });

  test('a bent cage changes the wheel alignment (damage makes the car pull)', () => {
    const sim = new Sim();
    const toe = () => {
      const f = sim.wheelFwd;
      return Math.acos(Math.min(1, f[0] * f[3] + f[1] * f[4] + f[2] * f[5]));
    };
    const before = toe();
    launchAtWall(sim, 70, 25, 3);
    run(sim, 2.5);
    const after = sim.wheelDetached[0] || sim.wheelDetached[1] ? Infinity : toe();
    report('alignment', { beforeDeg: +((before * 180) / Math.PI).toFixed(3), afterDeg: +((after * 180) / Math.PI).toFixed(3) });
    expect(after - before).toBeGreaterThan((0.5 * Math.PI) / 180);
  });

  test('stepper caps catch-up steps (slow motion instead of freezing)', () => {
    const st = new Stepper(0.001, PHYSICS.maxStepsPerFrame);
    expect(st.advance(1 / 60, 1)).toBe(16);
    expect(st.advance(0.5, 1)).toBe(PHYSICS.maxStepsPerFrame);
    expect(st.advance(1 / 60, 0.2)).toBeLessThanOrEqual(4);
  });
});
