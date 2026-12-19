// Four round wheels that follow the physics wheel transforms (position, steer, spin).
import * as THREE from 'three';
import { WHEELS } from '../config';
import type { Sim } from '../physics/sim';

export function makeWheelMesh(): THREE.Group {
  const g = new THREE.Group();
  const r = WHEELS.radius;
  const w = WHEELS.width;
  const tyre = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, w, 32, 1, false),
    new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.85 }),
  );
  tyre.rotation.x = Math.PI / 2; // axis along local z (= car right)
  tyre.castShadow = true;
  g.add(tyre);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#dfe3e8', metalness: 0.55, roughness: 0.3 });
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.02, 28), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.z = side * (w / 2 + 0.002);
    g.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12), new THREE.MeshStandardMaterial({ color: '#2a2a2a' }));
    hub.rotation.x = Math.PI / 2;
    hub.position.z = side * (w / 2 + 0.012);
    g.add(hub);
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, r * 0.6, 0.018), new THREE.MeshStandardMaterial({ color: '#33373c', metalness: 0.6, roughness: 0.4 }));
      spoke.position.set(0, r * 0.32, 0);
      const pivot = new THREE.Group();
      pivot.add(spoke);
      pivot.rotation.z = (k / 5) * Math.PI * 2;
      pivot.position.z = side * (w / 2 + 0.014);
      g.add(pivot);
    }
  }
  return g;
}

export class Wheels {
  readonly meshes: THREE.Group[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly fx = new THREE.Vector3();
  private readonly ux = new THREE.Vector3();
  private readonly rx = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly spinQ = new THREE.Quaternion();
  private readonly zAxis = new THREE.Vector3(0, 0, 1);

  constructor(parent: THREE.Object3D) {
    for (let i = 0; i < 4; i++) {
      const g = makeWheelMesh();
      this.meshes.push(g);
      parent.add(g);
    }
  }

  update(sim: Sim): void {
    for (let i = 0; i < 4; i++) {
      const g = this.meshes[i];
      if (sim.wheelDetached[i]) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      const k = i * 3;
      this.fx.set(sim.wheelFwd[k], sim.wheelFwd[k + 1], sim.wheelFwd[k + 2]);
      this.ux.set(sim.wheelUp[k], sim.wheelUp[k + 1], sim.wheelUp[k + 2]);
      this.rx.set(sim.wheelRight[k], sim.wheelRight[k + 1], sim.wheelRight[k + 2]);
      this.m.makeBasis(this.fx, this.ux, this.rx);
      this.q.setFromRotationMatrix(this.m);
      this.spinQ.setFromAxisAngle(this.zAxis, -sim.wheelSpin[i]);
      g.quaternion.copy(this.q).multiply(this.spinQ);
      g.position.set(sim.wheelPos[k], sim.wheelPos[k + 1], sim.wheelPos[k + 2]);
    }
  }
}
