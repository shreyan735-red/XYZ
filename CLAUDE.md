# XYZ — v0.1

## Goal
A 3D browser crash test for a mid-range Android phone in landscape. v0.1 exists only to
prove that a car can **crumple convincingly, stay numerically stable, and be fun to crash**.

## Architecture
```
src/
  config.ts          ALL tuning values (physics, car, wheels, render, perf). Nothing tunable elsewhere.
  physics/           Pure TypeScript. NO three.js, NO DOM, NO allocation inside step().
    rng.ts           Seeded PRNG (mulberry32) for deterministic scenarios.
    carDef.ts        Builds the node-beam cage (nodes, beams, zones, wheel mounts) as flat data.
    world.ts         Static obstacles: ground plane, ramp (wedge), wall (box). Collision + raycast.
    sim.ts           The simulation: flat typed arrays, fixed 1000 Hz semi-implicit Euler,
                     beams (stiffness, damping, plastic bend, break), node collisions,
                     raycast wheels, damage metrics, energy, snapshot/reset, NaN guard.
    stepper.ts       Accumulator: real time -> fixed steps, catch-up cap => slow motion.
    debris.ts        Rigid tumbling loose pieces (panels, wheels), max 12.
    scenarios.ts     Launch helpers ("Wall 100", "Ramp 100") and the seeded crash batch.
  render/            three.js + DOM. Reads physics state, never writes it (except via inputs).
    scene.ts         Ground, grid, ramp, wall, cones, sky, sun, shadows, fog.
    carBody.ts       Procedural supercar shell; every vertex skinned to its 4 nearest nodes.
    wheels.ts        Wheel meshes following physics wheel transforms.
    effects.ts       Pooled sparks, dust, glass.
    audio.ts         Web Audio engine + crash sounds (synthesised, no files).
    debugView.ts     Beam lines coloured by state.
    cameras.ts       Chase + orbit cameras.
  ui/                Plain HTML/CSS HUD (style.css), touch + keyboard input (input.ts).
  main.ts            Wiring, frame loop, adaptive resolution.
tests/               Vitest, headless Node, physics only.
```
Data flow per frame: input -> sim controls -> stepper runs N fixed steps -> render reads
node positions / wheel transforms / events (impacts, detachments) -> HUD.

## Commands
```bash
npm install
npm test          # headless physics tests (vitest)
npm run dev       # local dev server
npm run build     # typecheck + production build into dist/
npm run typecheck
# browser check (Playwright, 915x412 touch): every button, multi-touch, screenshots -> docs/screenshots
npm run build && npx vite preview --port 4173 &
node scripts/browser-check.cjs
```
Deploy: `.github/workflows/deploy.yml` tests, builds with `BASE_PATH=/<repo>/`, publishes to Pages.

## Coding rules
- TypeScript strict. No `any` unless commented why.
- `src/physics/**` must never import `three` or touch `window`/`document`. Tests run it in Node.
- No allocation inside the physics step loop: preallocated `Float64Array`/`Int32Array`/`Uint8Array`.
- Every tuning number lives in `src/config.ts`.
- Determinism: same seed + same inputs => identical arrays. No `Math.random()` in physics.
- No physics library, no server, no external models/textures/sounds, no real car brands.
- Never weaken, skip or delete a test to make it pass. If a limit is physically wrong,
  write down why before changing it.
- Commit after each work step, on the feature branch.

## Not in v0.1
City, traffic, garage, shop, money, police, menus, APK.

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Stack: Vite 6, TypeScript 5.7 strict, three 0.170, Vitest 2; Node 22
- src/physics must not import three or touch window/document; no allocation in step(); no Math.random in physics
- Every tuning number lives in src/config.ts
- Never weaken, skip or delete a test; explain before changing a limit
- Car frame: +x forward, +y up, +z right
- The cloud environment XYZ needs package managers enabled and shreyan735-red.github.io allowed; npm installs need npm_config_noproxy cleared to go through the proxy
- Window debug hooks __xyz, __sim, __rig, __wheels are used by the browser check

### Key Decisions
- Decision: beams join every node pair within 1.0 m — Reason: automatic triangulation and diagonal bracing; lands in the 500-900 beam window
- Decision: node mass 70% lumped by attached stiffness — Reason: keeps the per-node Gershgorin stability number below 4 (max 3.12) with k=500k, c=400
- Decision: crumple 320 kN/m, 7% yield; cabin 500 kN/m, 12% yield; min rest ratio 0.4 — Reason: 100 km/h crush 0.61 m with the cabin at 99.9%, 30 km/h dynamic crush 0.077 m, no node inversion
- Decision: node collisions by projection using the previous position (slab method) with inelastic normal response and Coulomb friction — Reason: no tunnelling, unconditionally stable, energy never rises
- Decision: grip-aware steering limit atan(L*mu*g/v^2) + 0.4*slipSat, rear grip 1.15, rear slip sat 0.08 — Reason: stable understeer, no spin at speed
- Decision: damper velocity from the mount's approach speed along the contact normal, clamped at 4 m/s, 30 kN suspension cap — Reason: no damper spike on landing or ramp edges
- Decision: body skinning in per-node local frames (2 reference neighbours each) — Reason: dents follow rotation correctly; panels are separate meshes so they can detach
- Decision: Pages workflow uses configure-pages base_path and deploys only from main — Reason: correct /XYZ/ base; CI tests and builds every branch

<!-- handoff:learnings:end -->
