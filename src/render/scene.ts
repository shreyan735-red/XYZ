// Static scene: asphalt with grid markings, ramp, concrete wall, cones, sky dome, sun, fog.
import * as THREE from 'three';
import { RENDER, WORLD } from '../config';
import type { World } from '../physics/world';

export interface Cone {
  mesh: THREE.Object3D;
  home: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  hit: boolean;
}

export class SceneSetup {
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly cones: Cone[] = [];

  constructor(world: World) {
    const s = this.scene;
    const skyCol = new THREE.Color('#9cc3e6');
    s.fog = new THREE.Fog(skyCol, RENDER.fogNear, RENDER.fogFar);
    s.background = skyCol;

    // sky dome with vertical gradient
    const skyGeo = new THREE.SphereGeometry(400, 24, 12);
    const cols: number[] = [];
    const top = new THREE.Color('#3f7fc4');
    const hor = new THREE.Color('#cfe3f2');
    const p = skyGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, p.getY(i) / 400);
      const c = hor.clone().lerp(top, Math.pow(t, 0.6));
      cols.push(c.r, c.g, c.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -1;
    s.add(sky);

    s.add(new THREE.HemisphereLight('#dbe9ff', '#4a4038', 1.1));
    const sun = (this.sun = new THREE.DirectionalLight('#fff1dc', 2.4));
    sun.castShadow = true;
    sun.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
    const sc = sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 80;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    s.add(sun, sun.target);

    // asphalt
    const size = WORLD.size;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#3b3e42', roughness: 0.95, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground);
    const grid = new THREE.GridHelper(size, size / 5, '#8a8d90', '#55595d');
    grid.position.y = 0.01;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    s.add(grid);
    // run-up lane markings towards the wall and the ramp
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#f2f2f2' });
    const stripeGeo = new THREE.PlaneGeometry(3, 0.25);
    stripeGeo.rotateX(-Math.PI / 2);
    for (let x = 6; x < world.wall.x0 - 4; x += 6) {
      for (const z of [-2.2, 2.2]) {
        const m = new THREE.Mesh(stripeGeo, stripeMat);
        m.position.set(x, 0.015, z);
        s.add(m);
      }
    }
    // ramp approach lane
    const r = world.ramp;
    for (let x = r.x0 - 30; x < r.x0 - 2; x += 6) {
      for (const z of [r.z0 + 0.2, r.z1 - 0.2]) {
        const m = new THREE.Mesh(stripeGeo, stripeMat);
        m.position.set(x, 0.015, z);
        s.add(m);
      }
    }

    // ramp (wedge)
    const rv = new Float32Array([
      r.x0, 0, r.z0, r.x1, 0, r.z0, r.x1, r.height, r.z0,
      r.x0, 0, r.z1, r.x1, 0, r.z1, r.x1, r.height, r.z1,
    ]);
    const rampGeo = new THREE.BufferGeometry();
    rampGeo.setAttribute('position', new THREE.BufferAttribute(rv, 3));
    rampGeo.setIndex([0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3]);
    const rampNI = rampGeo.toNonIndexed();
    rampNI.computeVertexNormals();
    const ramp = new THREE.Mesh(rampNI, new THREE.MeshStandardMaterial({ color: '#c9a24a', roughness: 0.7 }));
    ramp.castShadow = ramp.receiveShadow = true;
    s.add(ramp);
    // chevrons on the ramp
    const chev = new THREE.MeshBasicMaterial({ color: '#202020' });
    const slope = Math.atan2(r.height, r.x1 - r.x0);
    for (let i = 1; i < 5; i++) {
      const x = r.x0 + ((r.x1 - r.x0) * i) / 5;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, r.z1 - r.z0 - 0.6), chev);
      m.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), slope));
      m.position.set(x, world.rampSurfaceY(x) + 0.02, (r.z0 + r.z1) / 2);
      s.add(m);
    }

    // concrete wall with hazard stripes
    const w = world.wall;
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(w.x1 - w.x0, w.height, w.z1 - w.z0),
      new THREE.MeshStandardMaterial({ color: '#a7a7a2', roughness: 0.9 }),
    );
    wall.position.set((w.x0 + w.x1) / 2, w.height / 2, (w.z0 + w.z1) / 2);
    wall.castShadow = wall.receiveShadow = true;
    s.add(wall);
    const hz = new THREE.MeshBasicMaterial({ color: '#f0c419' });
    const hzDark = new THREE.MeshBasicMaterial({ color: '#1d1d1d' });
    const n = 16;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry((w.z1 - w.z0) / n, 0.5), i % 2 ? hz : hzDark);
      m.rotation.y = -Math.PI / 2;
      m.position.set(w.x0 - 0.01, 0.7, w.z0 + ((i + 0.5) * (w.z1 - w.z0)) / n);
      s.add(m);
    }

    // cones
    const coneGeo = new THREE.ConeGeometry(0.17, 0.6, 14);
    coneGeo.translate(0, 0.3, 0);
    const coneMat = new THREE.MeshStandardMaterial({ color: '#ff6a00', roughness: 0.6 });
    const bandGeo = new THREE.CylinderGeometry(0.095, 0.12, 0.1, 14);
    bandGeo.translate(0, 0.33, 0);
    const bandMat = new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.5 });
    const baseGeo = new THREE.BoxGeometry(0.4, 0.04, 0.4);
    baseGeo.translate(0, 0.02, 0);
    const places: [number, number][] = [];
    for (let i = 0; i < 8; i++) places.push([12 + i * 5, -12 + (i % 2) * 3]); // slalom
    for (let i = 0; i < 6; i++) places.push([w.x0 - 1.5, -10 + i * 4]); // in front of the wall
    for (let i = 0; i < 4; i++) places.push([r.x0 - 3, r.z0 - 0.8 + (i % 2) * (r.z1 - r.z0 + 1.6)]);
    for (const [x, z] of places) {
      const g = new THREE.Group();
      const c = new THREE.Mesh(coneGeo, coneMat);
      const b = new THREE.Mesh(bandGeo, bandMat);
      const base = new THREE.Mesh(baseGeo, coneMat);
      c.castShadow = true;
      g.add(c, b, base);
      g.position.set(x, 0, z);
      s.add(g);
      this.cones.push({ mesh: g, home: g.position.clone(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), hit: false });
    }
  }

  /** Keeps the shadow camera centred on the car. */
  followSun(target: THREE.Vector3): void {
    this.sun.position.set(target.x + 18, target.y + 30, target.z + 10);
    this.sun.target.position.copy(target);
  }

  /** Cones are scenery: nodes that pass close knock them over (render-side only). */
  updateCones(pos: Float64Array, vel: Float64Array, n: number, dt: number): void {
    for (const c of this.cones) {
      const m = c.mesh;
      if (!c.hit) {
        for (let i = 0; i < n; i++) {
          const dx = pos[i * 3] - m.position.x;
          const dz = pos[i * 3 + 2] - m.position.z;
          if (dx * dx + dz * dz < 0.25 && pos[i * 3 + 1] < 0.9) {
            c.hit = true;
            c.vel.set(vel[i * 3] * 0.9, 2 + Math.abs(vel[i * 3]) * 0.12, vel[i * 3 + 2] * 0.9);
            c.spin.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 12);
            break;
          }
        }
      }
      if (c.hit) {
        c.vel.y -= 9.81 * dt;
        m.position.addScaledVector(c.vel, dt);
        m.rotation.x += c.spin.x * dt;
        m.rotation.z += c.spin.z * dt;
        if (m.position.y < 0) {
          m.position.y = 0;
          c.vel.y = Math.abs(c.vel.y) * 0.3;
          c.vel.x *= 0.8;
          c.vel.z *= 0.8;
          c.spin.multiplyScalar(0.8);
          if (Math.abs(c.vel.y) < 0.4) {
            c.vel.y = 0;
            m.rotation.x = Math.PI / 2;
            m.rotation.z = 0;
          }
        }
      }
    }
  }

  resetCones(): void {
    for (const c of this.cones) {
      c.hit = false;
      c.mesh.position.copy(c.home);
      c.mesh.rotation.set(0, 0, 0);
      c.vel.set(0, 0, 0);
    }
  }
}
