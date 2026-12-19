// Beam lines coloured by state: green normal, yellow bent, red broken.
import * as THREE from 'three';
import { CAR } from '../config';
import type { Sim } from '../physics/sim';

export class DebugBeams {
  readonly lines: THREE.LineSegments;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;

  constructor(private readonly sim: Sim) {
    this.pos = new Float32Array(sim.nb * 6);
    this.col = new Float32Array(sim.nb * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
    this.lines.renderOrder = 10;
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  update(): void {
    const s = this.sim;
    for (let b = 0; b < s.nb; b++) {
      const a = s.beamA[b] * 3;
      const c = s.beamB[b] * 3;
      const o = b * 6;
      this.pos[o] = s.pos[a]; this.pos[o + 1] = s.pos[a + 1]; this.pos[o + 2] = s.pos[a + 2];
      this.pos[o + 3] = s.pos[c]; this.pos[o + 4] = s.pos[c + 1]; this.pos[o + 5] = s.pos[c + 2];
      let r = 0.15, g = 0.9, bl = 0.25; // green
      if (s.broken[b]) (r = 1), (g = 0.1), (bl = 0.1);
      else if (Math.abs(s.rest[b] - s.rest0[b]) / s.rest0[b] > CAR.bentThreshold) (r = 1), (g = 0.85), (bl = 0.1);
      this.col[o] = this.col[o + 3] = r;
      this.col[o + 1] = this.col[o + 4] = g;
      this.col[o + 2] = this.col[o + 5] = bl;
    }
    // broken beams: collapse to a point so they read as gone, but keep a red stub
    (this.lines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.lines.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
