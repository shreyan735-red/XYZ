import * as THREE from 'three';
import { PHYSICS, RENDER, WHEELS } from './config';
import { DebrisPool } from './physics/debris';
import { crashSpec, launchAtRamp, launchAtWall, runCrash } from './physics/scenarios';
import { Sim } from './physics/sim';
import { Stepper } from './physics/stepper';
import { Audio } from './render/audio';
import { CameraRig } from './render/cameras';
import { CarBody } from './render/carBody';
import { DebugBeams } from './render/debugView';
import { Effects } from './render/effects';
import { SceneSetup } from './render/scene';
import { makeWheelMesh, Wheels } from './render/wheels';
import { Input } from './ui/input';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------- setup
const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const maxPR = Math.min(window.devicePixelRatio || 1, RENDER.maxPixelRatio);
let pixelRatio = maxPR;
renderer.setPixelRatio(pixelRatio);

const sim = new Sim();
const stepper = new Stepper(PHYSICS.dt, PHYSICS.maxStepsPerFrame);
const setup = new SceneSetup(sim.world);
const scene = setup.scene;
const carGroup = new THREE.Group();
scene.add(carGroup);
const body = new CarBody(sim);
carGroup.add(body.group);
const wheels = new Wheels(carGroup);
const debugBeams = new DebugBeams(sim);
scene.add(debugBeams.lines);
const effects = new Effects(scene);
const debris = new DebrisPool(sim.world);
const audio = new Audio();
const rig = new CameraRig(window.innerWidth / window.innerHeight);

// debris meshes per slot (panel meshes are re-parented; wheels get a fresh mesh)
const debrisMesh: (THREE.Object3D | null)[] = new Array(debris.max).fill(null);
const spareWheels: THREE.Group[] = [];

let slowmo = false;
let debugOn = false;
let glassBroken = false;

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  rig.camera.aspect = w / h;
  rig.camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- UI
const input = new Input($('steer'), $('steer-knob'), $('pedal-gas'), $('pedal-brake'));
const toastEl = $('toast');
let toastTimer = 0;
function toast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2200);
}

function clearDebris(): void {
  for (let i = 0; i < debris.max; i++) {
    const m = debrisMesh[i];
    if (m && !body.panels.some((p) => p.mesh === m)) carGroup.remove(m);
    debrisMesh[i] = null;
  }
  debris.clear();
  body.reattachAll();
  for (const p of body.panels) if (p.mesh.parent !== body.group) body.group.add(p.mesh);
}

function afterTeleport(): void {
  stepper.reset();
  clearDebris();
  effects.clear();
  glassBroken = false;
  rig.snap();
  body.update();
  wheels.update(sim);
}

function doReset(): void {
  sim.reset();
  setup.resetCones();
  afterTeleport();
  toast('Reset');
}
function wall100(): void {
  launchAtWall(sim, 100);
  afterTeleport();
  toast('Wall at 100 km/h');
}
function ramp100(): void {
  launchAtRamp(sim, 100);
  afterTeleport();
  toast('Ramp at 100 km/h');
}
function toggleSlow(): void {
  slowmo = !slowmo;
  $('btn-slow').classList.toggle('on', slowmo);
}
function toggleCam(): void {
  rig.toggle();
  $('btn-cam').classList.toggle('on', rig.mode === 'orbit');
  toast(rig.mode === 'orbit' ? 'Orbit camera (drag to rotate)' : 'Chase camera');
}
function toggleDebug(): void {
  debugOn = !debugOn;
  $('btn-debug').classList.toggle('on', debugOn);
  $('debug').classList.toggle('hidden', !debugOn);
  debugBeams.lines.visible = debugOn;
  body.material.transparent = debugOn;
  body.material.opacity = debugOn ? 0.28 : 1;
  body.material.depthWrite = !debugOn;
  body.material.needsUpdate = true;
}

const bind = (id: string, fn: () => void) =>
  $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  });
bind('btn-reset', doReset);
bind('btn-slow', toggleSlow);
bind('btn-cam', toggleCam);
bind('btn-debug', toggleDebug);
bind('btn-wall', wall100);
bind('btn-ramp', ramp100);
input.onKey = (k) => {
  if (k === 'r') doReset();
  else if (k === 't') toggleSlow();
  else if (k === 'c') toggleCam();
};
input.onFirstInteraction = () => {
  audio.start();
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen && matchMedia('(pointer: coarse)').matches) {
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => {});
  }
};

// orbit camera drag on the canvas (any pointer that is not on a control)
let orbitPointer = -1;
let lastX = 0;
let lastY = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (rig.mode !== 'orbit') return;
  orbitPointer = e.pointerId;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== orbitPointer) return;
  rig.orbitYaw += (e.clientX - lastX) * 0.008;
  rig.orbitPitch = Math.max(0.05, Math.min(1.3, rig.orbitPitch + (e.clientY - lastY) * 0.006));
  lastX = e.clientX;
  lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => (orbitPointer = -1));
canvas.addEventListener('wheel', (e) => (rig.orbitDist = Math.max(4, Math.min(30, rig.orbitDist + e.deltaY * 0.01))), { passive: true });

// "Run 50 crashes": separate headless sim, one crash per tick so the page stays responsive
let batchRunning = false;
bind('btn-batch', () => {
  if (batchRunning) return;
  batchRunning = true;
  const out = $('batch-text');
  const bsim = new Sim();
  const results: ReturnType<typeof runCrash>[] = [];
  const t0 = performance.now();
  const tick = () => {
    const r = runCrash(bsim, crashSpec(results.length));
    results.push(r);
    out.textContent = `running ${results.length}/50 ...`;
    if (results.length < 50) {
      setTimeout(tick, 0);
      return;
    }
    const fail = results.filter((x) => x.nan || x.resets > 0 || x.insideObstacle > 0 || x.tunnelled > 0 || x.maxEnergyRise > 1e-3 * x.energyStart);
    const worst = Math.max(...results.map((x) => x.maxEnergyRise));
    out.textContent = `${50 - fail.length}/50 pass  ${((performance.now() - t0) / 1000).toFixed(1)} s\nmax node ${Math.max(...results.map((x) => x.maxNodeSpeed)).toFixed(1)} m/s\nworst dE ${worst.toFixed(1)} J  peak ${Math.max(...results.map((x) => x.peakG)).toFixed(0)} g`;
    batchRunning = false;
    (window as unknown as Record<string, unknown>).__xyzBatch = { pass: 50 - fail.length, worst };
  };
  setTimeout(tick, 0);
});

// ---------------------------------------------------------------- frame loop
const hudSpeed = $('hud-speed');
const hudDamage = $('hud-damage');
const hudG = $('hud-g');
const debugText = $('debug-text');
const center = new THREE.Vector3();
const forward = new THREE.Vector3();
let last = performance.now();
let fpsFrames = 0;
let fpsTime = 0;
let fps = 60;
let physMs = 0;
let physMsAvg = 0;
let lowFpsTime = 0;
let highFpsTime = 0;
let stepsLast = 0;

function carCenter(): void {
  const def = sim.def;
  center.set(0, 0, 0);
  for (const i of def.cabinNodes) center.add(new THREE.Vector3(sim.pos[i * 3], sim.pos[i * 3 + 1], sim.pos[i * 3 + 2]));
  center.divideScalar(def.cabinNodes.length);
  const a = def.rearBulkhead[5] * 3;
  const b = def.frontBulkhead[5] * 3;
  forward.set(sim.pos[b] - sim.pos[a], sim.pos[b + 1] - sim.pos[a + 1], sim.pos[b + 2] - sim.pos[a + 2]).normalize();
}

function handleEvents(): void {
  for (const ev of sim.events) {
    if (ev.type === 'panel') {
      const pm = body.panels[ev.panel];
      const c = body.detach(ev.panel);
      const nodes = sim.def.panels[ev.panel].nodes;
      const v = [0, 0, 0];
      for (const i of nodes) for (let k = 0; k < 3; k++) v[k] += sim.vel[i * 3 + k] / nodes.length;
      v[1] += 1.5;
      const slot = debris.spawn(100 + ev.panel, [c.x, c.y, c.z], v, [0, 0, 0, 1], [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6], pm.half);
      const old = debrisMesh[slot];
      if (old && old !== pm.mesh) {
        old.visible = false;
        if (!body.panels.some((p) => p.mesh === old)) carGroup.remove(old);
      }
      debrisMesh[slot] = pm.mesh;
      carGroup.add(pm.mesh);
      audio.crash(8);
    } else if (ev.type === 'wheel') {
      const k = ev.wheel * 3;
      const src = wheels.meshes[ev.wheel];
      const m = spareWheels.pop() ?? makeWheelMesh();
      m.visible = true;
      const mount = sim.def.wheels[ev.wheel].hub * 3;
      const slot = debris.spawn(200 + ev.wheel, [sim.wheelPos[k], sim.wheelPos[k + 1], sim.wheelPos[k + 2]],
        [sim.vel[mount], sim.vel[mount + 1] + 2, sim.vel[mount + 2]], [src.quaternion.x, src.quaternion.y, src.quaternion.z, src.quaternion.w],
        [(Math.random() - 0.5) * 10, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 10], [WHEELS.radius, WHEELS.radius, WHEELS.width / 2]);
      const old = debrisMesh[slot];
      if (old) {
        old.visible = false;
        if (!body.panels.some((p) => p.mesh === old)) carGroup.remove(old);
      }
      debrisMesh[slot] = m;
      carGroup.add(m);
      audio.crash(10);
    } else if (ev.type === 'reset') {
      afterTeleport();
      toast('Physics reset (instability caught)');
    }
  }
  sim.events.length = 0;
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;

  input.update(realDt);
  sim.controls.throttle = input.throttle;
  sim.controls.brake = input.brake;
  sim.controls.steer = input.steer;

  const timeScale = slowmo ? 0.2 : 1;
  const steps = stepper.advance(realDt, timeScale);
  stepsLast = steps;
  const t0 = performance.now();
  for (let i = 0; i < steps; i++) sim.step();
  physMs = performance.now() - t0;
  physMsAvg += (physMs - physMsAvg) * 0.05;
  sim.updateDamage();
  handleEvents();

  // effects from this frame's contacts
  const simDt = steps * PHYSICS.dt;
  if (sim.frameImpact > 3) {
    const p = sim.frameImpactPos;
    effects.burstSparks(p[0], p[1], p[2], sim.frameImpact);
    effects.puffDust(p[0], p[1], p[2], Math.min(12, Math.floor(sim.frameImpact)));
    audio.crash(sim.frameImpact);
    if (!glassBroken && sim.frameImpact > 9) {
      glassBroken = true;
      carCenter();
      effects.shatterGlass(center.x, center.y + 0.5, center.z, sim.vel[0], sim.vel[1], sim.vel[2]);
      audio.glass();
    }
  }
  if (sim.frameScrape > 4 && simDt > 0) {
    const p = sim.frameScrapePos;
    effects.burstSparks(p[0], p[1], p[2], Math.min(10, sim.frameScrape * 0.6));
  }
  let slip = 0;
  for (let w = 0; w < 4; w++) {
    if (sim.wheelContact[w] && sim.wheelSlip[w] > 3 && Math.random() < 0.5) {
      const k = w * 3;
      effects.puffDust(sim.wheelPos[k], sim.wheelPos[k + 1] - WHEELS.radius, sim.wheelPos[k + 2], 1, 0.8);
    }
    slip = Math.max(slip, sim.wheelContact[w] ? sim.wheelSlip[w] : 0);
  }
  audio.update(sim.speed, Math.abs(sim.driveForce) / WHEELS.engineForce, slip, sim.frameScrape);
  sim.clearFrame();

  debris.update(realDt * timeScale);
  for (let i = 0; i < debris.max; i++) {
    const m = debrisMesh[i];
    if (!m || !debris.active[i]) continue;
    m.position.set(debris.pos[i * 3], debris.pos[i * 3 + 1], debris.pos[i * 3 + 2]);
    m.quaternion.set(debris.quat[i * 4], debris.quat[i * 4 + 1], debris.quat[i * 4 + 2], debris.quat[i * 4 + 3]);
  }

  body.update();
  wheels.update(sim);
  if (debugOn) debugBeams.update();
  setup.updateCones(sim.pos, sim.vel, sim.n, realDt * timeScale);
  effects.update(realDt * timeScale);

  carCenter();
  rig.update(center, forward, realDt);
  setup.followSun(center);
  renderer.render(scene, rig.camera);

  // HUD
  hudSpeed.textContent = Math.round(Math.abs(sim.speed) * 3.6).toString();
  hudDamage.textContent = Math.round(sim.damage).toString();
  hudG.textContent = sim.peakG.toFixed(1);

  // FPS + adaptive resolution
  fpsFrames++;
  fpsTime += realDt;
  if (fpsTime >= 0.5) {
    fps = fpsFrames / fpsTime;
    fpsFrames = 0;
    fpsTime = 0;
    if (debugOn) {
      debugText.textContent =
        `FPS ${fps.toFixed(0)}  res x${pixelRatio.toFixed(2)}\n` +
        `physics ${physMsAvg.toFixed(2)} ms/frame\n` +
        `steps/frame ${stepsLast}${slowmo ? '  (slow-mo)' : ''}\n` +
        `nodes ${sim.n}  beams ${sim.nb}\n` +
        `bent ${sim.bentCount}  broken ${sim.brokenCount}\n` +
        `loose ${debris.count()}/12  resets ${sim.resetCount}\n` +
        `verts ${body.vertexCount}`;
    }
  }
  if (fps < RENDER.targetFps - 2) {
    lowFpsTime += realDt;
    highFpsTime = 0;
  } else if (fps > 55) {
    highFpsTime += realDt;
    lowFpsTime = 0;
  } else {
    lowFpsTime = highFpsTime = 0;
  }
  if (lowFpsTime > 1.5 && pixelRatio > RENDER.minPixelRatio) {
    pixelRatio = Math.max(RENDER.minPixelRatio, pixelRatio * 0.85);
    renderer.setPixelRatio(pixelRatio);
    resize();
    lowFpsTime = 0;
  } else if (highFpsTime > 4 && pixelRatio < maxPR) {
    pixelRatio = Math.min(maxPR, pixelRatio * 1.1);
    renderer.setPixelRatio(pixelRatio);
    resize();
    highFpsTime = 0;
  }

  (window as unknown as Record<string, unknown>).__xyz = {
    fps, physMs: physMsAvg, steps: stepsLast, speed: sim.speed, damage: sim.damage, peakG: sim.peakG,
    bent: sim.bentCount, broken: sim.brokenCount, resets: sim.resetCount, loose: debris.count(),
    verts: body.vertexCount, pixelRatio, camera: rig.mode, slowmo, debug: debugOn,
  };
}
(window as unknown as Record<string, unknown>).__sim = sim;
(window as unknown as Record<string, unknown>).__wheels = wheels;
(window as unknown as Record<string, unknown>).__rig = rig;
requestAnimationFrame(frame);
