# AGENTS.md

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
