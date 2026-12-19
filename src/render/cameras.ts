// Chase camera (smoothed, behind the cabin) and orbit camera (drag to rotate).
import * as THREE from 'three';

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: 'chase' | 'orbit' = 'chase';
  orbitYaw = 0.6;
  orbitPitch = 0.35;
  orbitDist = 9;
  private readonly smoothPos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private initialised = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.1, 600);
  }

  toggle(): void {
    this.mode = this.mode === 'chase' ? 'orbit' : 'chase';
  }

  snap(): void {
    this.initialised = false;
  }

  update(center: THREE.Vector3, forward: THREE.Vector3, dt: number): void {
    const cam = this.camera;
    if (this.mode === 'chase') {
      const fwd = this.tmp.set(forward.x, 0, forward.z);
      if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0);
      fwd.normalize();
      const desired = new THREE.Vector3().copy(center).addScaledVector(fwd, -7.2).add(new THREE.Vector3(0, 2.6, 0));
      if (!this.initialised) {
        this.smoothPos.copy(desired);
        this.look.copy(center);
        this.initialised = true;
      }
      const k = 1 - Math.exp(-dt * 5);
      this.smoothPos.lerp(desired, k);
      if (this.smoothPos.y < 0.5) this.smoothPos.y = 0.5;
      this.look.lerp(center, 1 - Math.exp(-dt * 12));
      cam.position.copy(this.smoothPos);
      cam.lookAt(this.look.x, this.look.y + 0.5, this.look.z);
    } else {
      const cp = Math.cos(this.orbitPitch);
      cam.position.set(
        center.x + Math.cos(this.orbitYaw) * cp * this.orbitDist,
        center.y + Math.sin(this.orbitPitch) * this.orbitDist,
        center.z + Math.sin(this.orbitYaw) * cp * this.orbitDist,
      );
      cam.lookAt(center);
      this.initialised = false;
    }
  }
}
