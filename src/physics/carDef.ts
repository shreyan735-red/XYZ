// Builds the node-beam cage of the car as flat data. Car-local frame:
// +x forward, +y up (y = 0 is the cage floor), +z right.
import { CAR, WHEELS } from '../config';

export const enum Zone {
  Cabin = 0,
  Crumple = 1,
  Bumper = 2,
}

export type NodeKind = 'floor' | 'belt' | 'roof' | 'bumper';

export interface WheelMount {
  name: string;
  front: boolean;
  side: -1 | 1; // -1 left, +1 right
  hub: number; // node index
  fwdA: number; // node behind hub (same side)
  fwdB: number; // node ahead of hub
  upNode: number; // node above hub
  mountNodes: number[]; // nodes that receive the wheel forces
  mountWeights: number[];
}

export interface PanelDef {
  name: string;
  nodes: number[]; // nodes that carry the panel
}

export interface CarDef {
  nodeCount: number;
  beamCount: number;
  pos: Float64Array; // 3 * nodeCount, car-local rest positions
  mass: Float64Array;
  kind: NodeKind[];
  station: Int32Array; // station index or -1 (bumper/roof use nearest)
  beamA: Int32Array;
  beamB: Int32Array;
  beamZone: Uint8Array;
  wheels: WheelMount[];
  panels: PanelDef[];
  frontNodes: number[]; // nose nodes, used for crush depth
  frontBulkhead: number[]; // nodes at cabinFrontX
  rearBulkhead: number[]; // nodes at cabinRearX
  cabinNodes: number[];
}

function beltY(x: number, center: boolean): number {
  // Low nose, higher around the cabin, slightly lower rear deck.
  const t = Math.min(1, Math.abs(x) / 2.1);
  const base = x > 0 ? 0.55 - 0.13 * t * t : 0.55 - 0.08 * t * t;
  return center ? base + 0.07 : base;
}

export function buildCarDef(): CarDef {
  const px: number[] = [];
  const py: number[] = [];
  const pz: number[] = [];
  const kind: NodeKind[] = [];
  const station: number[] = [];
  const weight: number[] = [];

  const add = (x: number, y: number, z: number, k: NodeKind, st: number, w: number): number => {
    px.push(x);
    py.push(y);
    pz.push(z);
    kind.push(k);
    station.push(st);
    weight.push(w);
    return px.length - 1;
  };

  // index lookup: [station][slot]
  const S = CAR.stations;
  const floorOuterL: number[] = [];
  const floorOuterR: number[] = [];
  const beltL: number[] = [];
  const beltR: number[] = [];
  const beltC: number[] = [];
  const allAtStation: number[][] = [];

  for (let i = 0; i < S.length; i++) {
    const x = S[i];
    const inCabin = x >= CAR.cabinRearX - 1e-9 && x <= CAR.cabinFrontX + 1e-9;
    const fw = inCabin ? 1.6 : 1.3; // floor carries engine/passengers/fuel
    const ids: number[] = [];
    floorOuterL.push(add(x, 0, -CAR.floorOuterZ, 'floor', i, fw));
    ids.push(floorOuterL[i]);
    ids.push(add(x, 0, -CAR.floorInnerZ, 'floor', i, fw));
    ids.push(add(x, 0, CAR.floorInnerZ, 'floor', i, fw));
    floorOuterR.push(add(x, 0, CAR.floorOuterZ, 'floor', i, fw));
    ids.push(floorOuterR[i]);
    beltL.push(add(x, beltY(x, false), -CAR.beltZ, 'belt', i, 1));
    beltC.push(add(x, beltY(x, true), 0, 'belt', i, 0.9));
    beltR.push(add(x, beltY(x, false), CAR.beltZ, 'belt', i, 1));
    ids.push(beltL[i], beltC[i], beltR[i]);
    allAtStation.push(ids);
  }
  const roof: number[] = [];
  for (const x of CAR.roofStations) {
    const st = S.indexOf(x);
    roof.push(add(x, CAR.roofY, -CAR.roofZ, 'roof', st, 0.6));
    roof.push(add(x, CAR.roofY, CAR.roofZ, 'roof', st, 0.6));
    allAtStation[st].push(roof[roof.length - 2], roof[roof.length - 1]);
  }
  const bumperFront: number[] = [];
  const bumperRear: number[] = [];
  for (const z of [-CAR.bumperZ, 0, CAR.bumperZ]) {
    bumperFront.push(add(CAR.bumperX, CAR.bumperY, z, 'bumper', S.length - 1, 0.5));
  }
  for (const z of [-CAR.bumperZ, 0, CAR.bumperZ]) {
    bumperRear.push(add(-CAR.bumperX, CAR.bumperY, z, 'bumper', 0, 0.5));
  }

  const n = px.length;
  const pos = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = px[i];
    pos[i * 3 + 1] = py[i];
    pos[i * 3 + 2] = pz[i];
  }

  // Beams: every pair closer than beamRadius. This yields a fully triangulated
  // cage with diagonal bracing in every face and across two stations.
  const isCabinX = (x: number) => x >= CAR.cabinRearX - 1e-9 && x <= CAR.cabinFrontX + 1e-9;
  const ba: number[] = [];
  const bb: number[] = [];
  const bz: number[] = [];
  const R2 = CAR.beamRadius * CAR.beamRadius;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = px[j] - px[i];
      const dy = py[j] - py[i];
      const dz = pz[j] - pz[i];
      if (dx * dx + dy * dy + dz * dz > R2) continue;
      let zone = Zone.Crumple;
      if (kind[i] === 'bumper' || kind[j] === 'bumper') zone = Zone.Bumper;
      else if (isCabinX(px[i]) && isCabinX(px[j])) zone = Zone.Cabin;
      ba.push(i);
      bb.push(j);
      bz.push(zone);
    }
  }

  // Mass lumping: part of each node's mass follows the stiffness attached to it,
  // which keeps the explicit stability number similar on every node.
  const kZone = [CAR.cabin.k, CAR.crumple.k, CAR.bumper.k];
  const ksum = new Float64Array(n);
  for (let b = 0; b < ba.length; b++) {
    ksum[ba[b]] += kZone[bz[b]];
    ksum[bb[b]] += kZone[bz[b]];
  }
  const kmean = ksum.reduce((a, b) => a + b, 0) / n;
  const wmean = weight.reduce((a, b) => a + b, 0) / n;
  const lw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    lw[i] = (1 - CAR.massLumpByStiffness) * (weight[i] / wmean) + CAR.massLumpByStiffness * (ksum[i] / kmean);
  }
  const wsum = lw.reduce((a, b) => a + b, 0);
  const mass = new Float64Array(n);
  for (let i = 0; i < n; i++) mass[i] = (CAR.totalMass * lw[i]) / wsum;

  const stIdx = (x: number) => S.findIndex((s) => Math.abs(s - x) < 1e-9);
  const wheels: WheelMount[] = [];
  for (const front of [true, false]) {
    for (const side of [-1, 1] as const) {
      const st = stIdx(front ? WHEELS.axleX : -WHEELS.axleX);
      const outer = side < 0 ? floorOuterL : floorOuterR;
      const belt = side < 0 ? beltL : beltR;
      const hub = outer[st];
      const fwdA = outer[st - 1];
      const fwdB = outer[st + 1];
      const upNode = belt[st];
      wheels.push({
        name: (front ? 'F' : 'R') + (side < 0 ? 'L' : 'R'),
        front,
        side,
        hub,
        fwdA,
        fwdB,
        upNode,
        mountNodes: [hub, upNode, fwdA, fwdB],
        mountWeights: [0.4, 0.2, 0.2, 0.2],
      });
    }
  }

  const last = S.length - 1;
  const stFront = stIdx(CAR.cabinFrontX);
  const stRear = stIdx(CAR.cabinRearX);
  const doorStations = S.map((_, i) => i).filter((i) => S[i] > CAR.cabinRearX + 0.1 && S[i] < CAR.cabinFrontX - 0.1);
  const panels: PanelDef[] = [
    { name: 'bumperFront', nodes: bumperFront },
    { name: 'bumperRear', nodes: bumperRear },
    { name: 'bonnet', nodes: [last - 2, last - 1, last].flatMap((i) => [beltL[i], beltC[i], beltR[i]]) },
    { name: 'doorL', nodes: doorStations.map((i) => beltL[i]) },
    { name: 'doorR', nodes: doorStations.map((i) => beltR[i]) },
  ];

  const cabinNodes: number[] = [];
  for (let i = 0; i < n; i++) if (isCabinX(px[i]) && kind[i] !== 'bumper') cabinNodes.push(i);

  return {
    nodeCount: n,
    beamCount: ba.length,
    pos,
    mass,
    kind,
    station: Int32Array.from(station),
    beamA: Int32Array.from(ba),
    beamB: Int32Array.from(bb),
    beamZone: Uint8Array.from(bz),
    wheels,
    panels,
    frontNodes: allAtStation[last],
    frontBulkhead: allAtStation[stFront],
    rearBulkhead: allAtStation[stRear],
    cabinNodes,
  };
}
