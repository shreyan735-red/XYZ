import { expect, test } from 'vitest';
import { DebrisPool } from '../src/physics/debris';
import { Rng } from '../src/physics/rng';
import { World } from '../src/physics/world';

test('loose pieces: max 12, tumble, settle on the ground, stay finite', () => {
  const pool = new DebrisPool(new World());
  const rng = new Rng(5);
  for (let i = 0; i < 15; i++) {
    pool.spawn(i, [rng.range(-5, 5), 1 + rng.next(), rng.range(-5, 5)], [rng.range(-8, 8), rng.range(0, 6), rng.range(-8, 8)], [0, 0, 0, 1], [rng.range(-9, 9), rng.range(-9, 9), rng.range(-9, 9)], [0.6, 0.05, 0.4]);
  }
  expect(pool.count()).toBe(12);
  for (let f = 0; f < 600; f++) pool.update(1 / 60);
  for (let i = 0; i < pool.max; i++) {
    expect(Number.isFinite(pool.pos[i * 3])).toBe(true);
    expect(pool.pos[i * 3 + 1]).toBeGreaterThan(-0.01);
    expect(pool.pos[i * 3 + 1]).toBeLessThan(1.0);
    expect(Math.hypot(pool.vel[i * 3], pool.vel[i * 3 + 1], pool.vel[i * 3 + 2])).toBeLessThan(0.5);
  }
});
