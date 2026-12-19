// All tuning values for XYZ v0.1. Units: SI (m, kg, s, N) unless stated.
// Car frame: +x forward, +y up, +z right.

export const PHYSICS = {
  dt: 1 / 1000, // fixed step (s) = 1000 Hz
  maxStepsPerFrame: 40, // catch-up cap; beyond this the sim runs in slow motion
  gravity: 9.81,
  maxNodeSpeed: 150, // m/s, above this (or NaN) the car is reset and the event logged
  airDragCoeff: 0.36, // 0.5 * rho * Cd * A (N s^2/m^2), whole car
};

export const CAR = {
  totalMass: 1400,
  // Cage geometry
  stations: [-2.1, -1.75, -1.4, -1.05, -0.7, -0.35, 0, 0.35, 0.7, 1.05, 1.4, 1.75, 2.1],
  cabinRearX: -1.05, // passenger cell bulkheads (inclusive)
  cabinFrontX: 0.7,
  floorOuterZ: 0.9,
  floorInnerZ: 0.35,
  beltZ: 0.95,
  roofZ: 0.55,
  roofY: 0.98,
  roofStations: [-0.7, -0.35, 0, 0.35],
  bumperX: 2.3,
  bumperZ: 0.65,
  bumperY: 0.22,
  beamRadius: 1.0, // nodes closer than this are joined by a beam (gives diagonal bracing)
  massLumpByStiffness: 0.7, // 0 = mass by node role only, 1 = mass proportional to attached stiffness

  // Beam materials. k = N/m, c = N s/m, strains are relative to original rest length.
  cabin: { k: 500_000, c: 400, yieldStrain: 0.12, breakStrain: 0.45 },
  crumple: { k: 320_000, c: 300, yieldStrain: 0.07, breakStrain: 0.3 },
  bumper: { k: 160_000, c: 220, yieldStrain: 0.05, breakStrain: 0.22 },
  minRestRatio: 0.4, // plastic flow cannot shorten a beam below this * original (material piles up)
  maxRestRatio: 1.25,
  bentThreshold: 0.004, // |rest - rest0| / rest0 above this counts as permanently bent

  // Node-vs-world contact
  groundFriction: 0.6,
  wallFriction: 0.45,
  restitution: 0.0,
};

export const WHEELS = {
  radius: 0.34,
  width: 0.28,
  axleX: 1.4, // front axle +axleX, rear -axleX
  attachUp: 0.32, // attach point above the hub node, along cage up
  inset: -0.035, // wheel centre this far inboard of the hub node (negative = outboard, flush with the arches)
  restLength: 0.25, // suspension travel (attach -> wheel centre at full droop)
  springK: 42_000,
  damperC: 3_600,
  maxDamperVel: 4, // m/s clamp on the damper velocity
  maxSuspensionForce: 30_000, // N, bump-stop limit per wheel
  friction: 1.15, // tyre mu (friction circle radius = mu * load)
  lateralSlipSat: 0.12, // slip angle (rad) where front lateral grip saturates
  rearGrip: 1.15, // rear friction multiplier: rear lets go last => stable understeer at the limit
  rearSlipSat: 0.08, // rear saturation slip angle (stiffer rear)
  lowSpeedSlipVel: 0.6, // m/s floor for the slip denominator
  rollingResistance: 0.012,
  engineForce: 11_000, // total peak drive force (N), split over 4 wheels
  enginePower: 260_000, // W, drive force limited to P / v
  topSpeed: 200 / 3.6, // governor
  reverseTopSpeed: 30 / 3.6,
  brakeForce: 16_000, // total
  brakeStiffness: 9_000, // N per m/s, makes braking smooth near standstill
  maxSteer: 0.6, // rad at standstill
  // Speed-sensitive steering: full lock at speed v asks for about the lateral grip the
  // tyres have: atan(wheelbase * mu * g / v^2) + steerSlipMargin * lateralSlipSat.
  steerSlipMargin: 0.4,
  minSteer: 0.035, // rad, floor at very high speed
  steerRate: 3.0, // rad/s steering slew
  detachBrokenFraction: 0.5, // wheel falls off when this fraction of its mount beams are broken
  wheelbase: 2.8,
  frontCrushPowerCut: 0.55, // m of front crush where power reaches the minimum
  minPowerFactor: 0.15,
};

export const WORLD = {
  size: 300,
  wall: { x0: 60, x1: 61.5, z0: -12, z1: 12, height: 3 },
  ramp: { x0: 40, length: 10, height: 2.2, zCenter: 40, width: 8 },
  spawn: { x: 0, z: 0, yaw: 0 },
  launchGap: 4, // m between car nose and wall face for "Wall 100"
  rampRunUp: 8, // m between car nose and ramp start for "Ramp 100"
};

export const DAMAGE = {
  fullDamagePlasticStrain: 0.15, // beam plastic strain that counts as 100% damaged
  displayScale: 3, // damage% = scale * mean beam damage
  impactFilterTau: 0.008, // s, smoothing of cabin acceleration for g readout
};

export const DEBRIS = {
  maxPieces: 12,
  panelDetachStrain: 0.12, // mean plastic strain of a panel's anchor beams to tear it off
  restitution: 0.3,
  friction: 0.6,
};

export const RENDER = {
  maxPixelRatio: 1.5,
  minPixelRatio: 0.6,
  targetFps: 30,
  shadowMapSize: 1024,
  fogNear: 60,
  fogFar: 260,
  bodySegmentsU: 120, // along the car
  bodySegmentsV: 64, // around the cross-section
  skinNodes: 4,
  sparkPool: 160,
  dustPool: 80,
  glassPool: 80,
};
