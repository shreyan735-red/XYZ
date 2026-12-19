// Pooled particles: sparks (additive), dust (soft grey), glass (glints). No allocation per frame.
import * as THREE from 'three';
import { RENDER } from '../config';

class Pool {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly col: Float32Array;
  private next = 0;
  constructor(
    readonly n: number,
    size: number,
    private readonly gravity: number,
    private readonly drag: number,
    additive: boolean,
    private readonly base: THREE.Color,
    private readonly fadeTo: THREE.Color,
  ) {
    this.pos = new Float32Array(n * 3).fill(-1000);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.col = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size, vertexColors: true, transparent: true, opacity: additive ? 1 : 0.6, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
  }
  update(dt: number): void {
    const d = Math.max(0, 1 - this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        this.pos[i * 3 + 1] = -1000;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] -= this.gravity * dt;
      this.vel[k] *= d; this.vel[k + 1] *= d; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < 0.01) {
        this.pos[k + 1] = 0.01;
        this.vel[k + 1] *= -0.3;
        this.vel[k] *= 0.6; this.vel[k + 2] *= 0.6;
      }
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.col[k] = (this.fadeTo.r + (this.base.r - this.fadeTo.r) * t) * t;
      this.col[k + 1] = (this.fadeTo.g + (this.base.g - this.fadeTo.g) * t) * t;
      this.col[k + 2] = (this.fadeTo.b + (this.base.b - this.fadeTo.b) * t) * t;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
  clear(): void {
    this.life.fill(0);
  }
}

export class Effects {
  readonly sparks = new Pool(RENDER.sparkPool, 0.09, 9.81, 0.5, true, new THREE.Color('#fff3b0'), new THREE.Color('#ff5a00'));
  readonly dust = new Pool(RENDER.dustPool, 0.9, -0.3, 1.6, false, new THREE.Color('#b9b2a6'), new THREE.Color('#8c877f'));
  readonly glass = new Pool(RENDER.glassPool, 0.07, 9.81, 0.3, true, new THREE.Color('#d8f0ff'), new THREE.Color('#6fa0c0'));

  constructor(scene: THREE.Scene) {
    scene.add(this.sparks.points, this.dust.points, this.glass.points);
  }

  burstSparks(x: number, y: number, z: number, strength: number, vx = 0, vz = 0): void {
    const n = Math.min(40, Math.floor(strength * 2));
    for (let i = 0; i < n; i++) {
      const s = 2 + Math.random() * strength * 0.5;
      this.sparks.emit(x, y, z, vx * 0.4 + (Math.random() - 0.5) * s, Math.random() * s * 0.7, vz * 0.4 + (Math.random() - 0.5) * s, 0.25 + Math.random() * 0.45);
    }
  }
  puffDust(x: number, y: number, z: number, n: number, spread = 1.5): void {
    for (let i = 0; i < n; i++) {
      this.dust.emit(x + (Math.random() - 0.5) * 0.4, y + 0.1, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * spread, 0.3 + Math.random() * spread * 0.6, (Math.random() - 0.5) * spread, 0.8 + Math.random() * 0.9);
    }
  }
  shatterGlass(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    for (let i = 0; i < 40; i++) {
      this.glass.emit(x + (Math.random() - 0.5) * 1.2, y + Math.random() * 0.3, z + (Math.random() - 0.5) * 1.4,
        vx * 0.5 + (Math.random() - 0.5) * 5, vy * 0.5 + Math.random() * 3, vz * 0.5 + (Math.random() - 0.5) * 5, 0.8 + Math.random() * 0.8);
    }
  }
  update(dt: number): void {
    this.sparks.update(dt);
    this.dust.update(dt);
    this.glass.update(dt);
  }
  clear(): void {
    this.sparks.clear();
    this.dust.clear();
    this.glass.clear();
  }
}
