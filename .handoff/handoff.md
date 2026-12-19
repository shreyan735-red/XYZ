---
date: 2026-12-19T07:01:11.335Z
project: XYZ
session: fa78e9dd
schema_version: 1
next_steps_count: 3
has_blockers: false
keywords: xyz, crash test, node-beam, physics, three.js, github pages, crumple, supercar
headline: Goal: XYZ v0.1, a 3D browser crash test for mid-range Android in landscape. Core intent: prove a node-beam car can crump
---

# Session Handoff Snapshot
> **Generated:** 12/19/2026, 7:01:11 AM

## 🎯 High-Level Objective
* **Goal:** Goal: XYZ v0.1, a 3D browser crash test for mid-range Android in landscape. Core intent: prove a node-beam car can crumple convincingly, stay numerically stable and be fun to crash, before any wider game scope.

## 📌 Current State & Next Steps
* **Status:** Done: every spec item, tests, browser check, CI, Pages deploy (live, verified). Remaining: only things the user can test on real hardware (phone FPS, touch feel, audio, fullscreen and orientation lock, notch safe areas); they can't be verified in headless SwiftShader.
* **Next Action:** User tests on a real phone: FPS, physics ms (debug panel), touch, audio, fullscreen, notch

### Remaining Queue
- [ ] If slow: lower RENDER.bodySegmentsU/V, shadowMapSize, or PHYSICS.maxStepsPerFrame
- [ ] Optional polish: tail lights, more crumple folds, cone physics; keep v0.1 scope

## 🛠️ Modified Files Delta
* src/config.ts: all tuning values
* src/physics/{carDef,sim,world,stepper,debris,scenarios,rng}.ts: node-beam physics
* src/render/{scene,carBody,wheels,effects,audio,debugView,cameras}.ts: three.js rendering
* src/ui/{input.ts,style.css}, index.html, src/main.ts: HUD, controls, frame loop, adaptive resolution
* tests/physics.test.ts, tests/debris.test.ts: 23 headless tests
* scripts/browser-check.cjs: 16 Playwright checks
* .github/workflows/deploy.yml: test, build, Pages deploy
* CLAUDE.md, README.md, docs/screenshots/*

## 🚫 Failed Approaches (DO NOT RETRY)
* Approach: linear speed-sensitive steering, min 0.09 rad → Result: spin at 130 km/h, all tyres saturated (neutral steer) → Lesson: limit steer to available grip, bias rear grip
* Approach: damper velocity = d(comp)/dt → Result: wheel node kicked to 56 m/s on ramp landing (seed 41) → Lesson: use the mount's normal velocity, clamp, cap force
* Approach: crumple 260 kN/m, 6% yield → Result: 1.09 m crush at 100 km/h, wheels poked out ahead of the body → Lesson: stiffer crumple zone reads better
* Approach: wheel-arch cutter for any vertex with |z|>0.42 → Result: dark blotches on the bonnet → Lesson: restrict to sides below shoulder
* Approach: wheel inset 0.06 inboard → Result: wheels hidden inside the body → Lesson: put wheels flush with the arches (inset -0.035)
* Approach: enable Pages via gh api POST /pages → Result: proxy 403 → Lesson: the user must enable Pages in Settings

## 🔑 Crucial Context & Implicit Rules
* Stack: Vite 6, TypeScript 5.7 strict, three 0.170, Vitest 2; Node 22
* src/physics must not import three or touch window/document; no allocation in step(); no Math.random in physics
* Every tuning number lives in src/config.ts
* Never weaken, skip or delete a test; explain before changing a limit
* Car frame: +x forward, +y up, +z right
* The cloud environment XYZ needs package managers enabled and shreyan735-red.github.io allowed; npm installs need npm_config_noproxy cleared to go through the proxy
* Window debug hooks __xyz, __sim, __rig, __wheels are used by the browser check

## Key Decisions
- Decision: beams join every node pair within 1.0 m — Reason: automatic triangulation and diagonal bracing; lands in the 500-900 beam window
- Decision: node mass 70% lumped by attached stiffness — Reason: keeps the per-node Gershgorin stability number below 4 (max 3.12) with k=500k, c=400
- Decision: crumple 320 kN/m, 7% yield; cabin 500 kN/m, 12% yield; min rest ratio 0.4 — Reason: 100 km/h crush 0.61 m with the cabin at 99.9%, 30 km/h dynamic crush 0.077 m, no node inversion
- Decision: node collisions by projection using the previous position (slab method) with inelastic normal response and Coulomb friction — Reason: no tunnelling, unconditionally stable, energy never rises
- Decision: grip-aware steering limit atan(L*mu*g/v^2) + 0.4*slipSat, rear grip 1.15, rear slip sat 0.08 — Reason: stable understeer, no spin at speed
- Decision: damper velocity from the mount's approach speed along the contact normal, clamped at 4 m/s, 30 kN suspension cap — Reason: no damper spike on landing or ramp edges
- Decision: body skinning in per-node local frames (2 reference neighbours each) — Reason: dents follow rotation correctly; panels are separate meshes so they can detach
- Decision: Pages workflow uses configure-pages base_path and deploys only from main — Reason: correct /XYZ/ base; CI tests and builds every branch

## 🙋 User Contribution (human-authored)
Wrote the full v0.1 spec. Approved the environment changes (package managers, github.io host). Asked for the PR, the watch and the merge. Made the repo public and turned on Pages.

## 🙋 User Decisions (made by the human)
- **Merge PR #1 into main**
  - Reason: user asked directly
- **Made the repo public and enabled Pages with GitHub Actions as the source**
  - Reason: needed for the live deploy

## Summary
Built the full v0.1: Vite + TS strict + three.js + Vitest. 105-node / 836-beam / 1400 kg cage, 1000 Hz semi-implicit Euler, plastic bend + break, swept collisions with ground/ramp/wall, raycast AWD wheels mounted on cage nodes, debris pool. Procedural supercar shell (8.3k vertices, each skinned to its 4 nearest nodes), multi-touch HUD, pooled effects, synthesised Web Audio, debug beams, in-browser 50-crash batch. 23/23 Vitest tests pass. PR shreyan735-red/XYZ#1 merged into main. Deployed to https://shreyan735-red.github.io/XYZ/; all 16 Playwright checks pass on the live site.

---
*A short hint surfaces on session start; full context loads only if your next prompt matches a keyword above, or via manual `/handoff-resume`. The same record is available as a sibling `.json` file for external tools.*