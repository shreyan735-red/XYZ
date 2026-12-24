// LOW FOLD: the one floor plan every module follows. Metres. +x east, +y up, +z towards the front (the lane); the front door faces +z.
// Seen from the lane, west (-x) is on the left. Pure data and small helpers: no scene objects.
import { THREE } from './core.js';
export const Y0 = 0, CEIL0 = 2.4, Y1 = 2.6, CEIL1 = 4.8, EAVES = 5.0, RIDGE = 7.2, RIDGE_Z = -0.6; // upstairs room height is 2.2, as the script says
export const WALL = 0.12, OUTER = 0.45; // inner walls are centred on their line; outer walls stand outside the inner faces below
export const X0 = -4.8, X1 = 4.8, Z0 = -5.0, Z1 = 3.8; // inner faces of the outer walls
export const ROOMS = { // [x0, x1, z0, z1, floorY, ceilY]
  hall: [-1.1, 1.1, Z0, Z1, Y0, CEIL0], kitchen: [X0, -1.1, Z0, Z1, Y0, CEIL0], parlour: [1.1, X1, Z0, Z1, Y0, CEIL0],
  landing: [-1.1, 1.1, Z0, 0.6, Y1, CEIL1], back: [1.1, X1, Z0, 0.6, Y1, CEIL1], bath: [X0, -1.1, Z0, 0.6, Y1, CEIL1], front: [X0, X1, 0.6, Z1, Y1, CEIL1],
};
export const DOORWAY = { w: 0.9, h: 2.0 }; // clear opening; painted-over hinges on the frames, no doors
export const DOORWAYS = { // axis: the wall's normal axis; c: centre along the wall; y: floor
  kitchen: { axis: 'x', x: -1.1, c: 0.1, y: Y0 }, parlour: { axis: 'x', x: 1.1, c: 0.1, y: Y0 },
  back: { axis: 'x', x: 1.1, c: -0.5, y: Y1 }, bath: { axis: 'x', x: -1.1, c: -0.5, y: Y1 }, front: { axis: 'z', z: 0.6, c: 0.5, y: Y1 },
};
export const FRONT_DOOR = { x: 0, z: Z1, w: 0.95, h: 2.05, hinge: 0.475 }; // hinge on the parlour side (+x), opens inwards; the only door left
export const STAIRS = { x0: -1.1, x1: -0.1, z0: -1.3, z1: -3.9, steps: 13, rise: 0.2, run: 0.2 }; // climbs from z0 to z1 against the west wall of the hall; the opening in the landing floor is the same rectangle; banister along x1 and the z0 edge upstairs
export const WINDOWS = [ // w x h, sill height above that floor; no curtains, no blinds
  { room: 'kitchen', wall: 'front', x: -3, y: Y0 + 0.9, w: 1.1, h: 1.1 }, { room: 'parlour', wall: 'front', x: 3, y: Y0 + 0.9, w: 1.1, h: 1.1 },
  { room: 'front', wall: 'front', x: -3, y: Y1 + 0.75, w: 1.0, h: 1.05 }, { room: 'front', wall: 'front', x: 3, y: Y1 + 0.75, w: 1.0, h: 1.05 },
  { room: 'kitchen', wall: 'back', x: -3, y: Y0 + 1.05, w: 1.1, h: 0.95 }, { room: 'parlour', wall: 'back', x: 3, y: Y0 + 0.9, w: 1.1, h: 1.1 },
  { room: 'landing', wall: 'back', x: 0.35, y: Y1 + 0.8, w: 0.7, h: 1.0 }, { room: 'back', wall: 'back', x: 3, y: Y1 + 0.75, w: 1.0, h: 1.05 }, { room: 'bath', wall: 'back', x: -3, y: Y1 + 1.1, w: 0.6, h: 0.6 },
];
export const FURNITURE = { // position on the floor, yaw (0 faces +z)
  chair: { p: [0.2, Y0, -0.6], yaw: 0 }, // faces the front door
  table: { p: [-3.0, Y0, 0.3], yaw: 0, size: [1.5, 0.75, 0.9] }, tableChair: { p: [-3.75, Y0, 0.25], yaw: Math.PI / 2 }, // the narrator sits here looking +x: across the table, through the kitchen doorway, across the hall, into the parlour doorway
  sink: { p: [-3.0, Y0, -4.65], yaw: 0 }, range: { p: [-4.45, Y0, -1.6], yaw: Math.PI / 2 }, dresser: { p: [-1.45, Y0, -2.6], yaw: -Math.PI / 2 },
  fireplace: { p: [4.8, Y0, -0.6], yaw: -Math.PI / 2 }, armchair: { p: [3.6, Y0, -2.4], yaw: 0.7 },
  bed: { p: [3.75, Y1, -2.4], yaw: -Math.PI / 2 }, drawers: { p: [1.45, Y1, -3.6], yaw: Math.PI / 2 }, bedFront: { p: [-3.0, Y1, 1.9], yaw: 0 }, bathtub: { p: [-4.3, Y1, -2.4], yaw: 0 },
};
export const SEAT_EYE = [0.2, 1.15, -0.5]; // eye of someone sitting in the hall chair, looking +z
export const EYE = 1.6; // standing eye height
// 14 mirrors: [x, y, z, width, height, kind, target seen from the seat]. Each is angled so the seat (or the mirror before it) sees the target.
export const MIRRORS = [
  { id: 'kitchenDoor', p: [-0.98, 1.55, 0.72], s: [0.26, 0.34], kind: 'shaving', to: [-3.0, 1.0, -4.4] }, { id: 'parlourDoor', p: [0.98, 1.55, 0.72], s: [0.3, 0.4], kind: 'dressing', to: [3.2, 1.0, -4.2] },
  { id: 'frontDoorL', p: [-0.98, 1.62, 3.2], s: [0.32, 0.42], kind: 'dressing', to: [-0.6, 1.5, -2.6] }, { id: 'frontDoorR', p: [0.98, 1.75, 3.1], s: [0.3, 0.4], kind: 'bathroom', to: [-0.6, 3.4, -4.3] },
  { id: 'overDoor', p: [0.0, 2.24, 3.66], s: [0.5, 0.22], kind: 'mantel', to: [0.5, 3.2, -3.0] }, { id: 'stairs', p: [-1.0, 2.75, -2.7], s: [0.34, 0.46], kind: 'dressing', to: [0.5, 4.0, -4.5], from: [-0.6, 1.8, -1.2] },
  { id: 'stairTop', p: [-0.7, 4.1, -4.9], s: [0.3, 0.3], kind: 'shaving', to: [0.5, 3.8, -0.4], from: [-0.6, 3.0, -2.4] }, { id: 'backDoor', p: [0.98, 4.15, 0.1], s: [0.24, 0.3], kind: 'wing', to: [3.2, 3.4, -3.8], from: [0.4, 4.1, -3.4] },
  { id: 'backRoom', p: [4.7, 4.1, 0.35], s: [0.34, 0.44], kind: 'dressing', to: [1.6, 3.6, -4.6], from: [0.9, 4.1, -0.5] }, { id: 'bathDoor', p: [-0.98, 4.15, 0.1], s: [0.22, 0.28], kind: 'shaving', to: [-3.4, 3.4, -3.6], from: [0.4, 4.1, -3.0] },
  { id: 'frontDoorUp', p: [0.95, 4.15, 0.48], s: [0.24, 0.3], kind: 'wing', to: [-3.0, 3.4, 3.0], from: [0.5, 4.1, -2.4] }, { id: 'frontRoom', p: [-4.7, 4.1, 3.6], s: [0.34, 0.44], kind: 'dressing', to: [4.2, 3.4, 1.4], from: [0.5, 4.1, 0.8] },
  { id: 'kitchen', p: [-4.68, 1.6, -4.3], s: [0.42, 0.56], kind: 'dressing', to: [-1.0, 1.2, 0.1], from: [-3.0, 1.5, -2.2] }, { id: 'parlour', p: [4.68, 1.6, 3.4], s: [0.42, 0.56], kind: 'mantel', to: [1.6, 1.2, -4.4], from: [1.3, 1.5, 0.1] },
];
const v = a => new THREE.Vector3(...a);
export function mirrorNormal(m) { const p = v(m.p), a = v(m.from || SEAT_EYE).sub(p).normalize(), b = v(m.to).sub(p).normalize(); return a.add(b).normalize(); } // unit normal of the glass
export const SCANNER_H = 1.45; // height of the scanner's laser above the floor it stands on
export const SCANS = { // scanner floor position, and where IT stands in that scan (null: nothing there)
  hall: { p: [0.35, Y0, 1.6], it: null }, kitchen: { n: 6, p: [-3.0, Y0, -2.2], it: 'falseRoom' }, parlour: { p: [3.0, Y0, 0.9], it: null }, front: { p: [0.6, Y1, 2.2], it: null },
  back: { n: 19, p: [3.1, Y1, -1.0], it: 'corner' }, landing: { n: 24, p: [0.5, Y1, -0.3], it: 'window' }, stairs: { n: 27, p: [-0.35, Y0, -0.5], it: 'stairs' }, slow: { n: 31, p: [3.2, Y0, 0.3], it: 'parlourDoor' },
};
export const IT_AT = { // feet position, yaw (0 faces +z), pose name in it.js
  corner: { p: [1.5, Y1, 0.18], yaw: 2.2, pose: 'stand' }, window: { p: [0.25, Y1, -4.65], yaw: 0, pose: 'stand' }, stairs: { p: [-0.6, 1.4, -2.65], yaw: 0, pose: 'stairs' },
  falseRoom: { p: [-0.75, Y0, 0.15], yaw: -2.4, pose: 'stand' }, // real spot, in the hall just past the kitchen doorway: seen in the kitchen scan only through mirror 'kitchen' (move it slightly if the light path needs it)
  parlourDoor: { p: [1.22, Y0, 0.1], yaw: -Math.PI / 2, pose: 'doorway' }, // facing the hall, one hand on the frame
  chair: { p: [0.2, Y0, -1.12], yaw: 0, pose: 'chair' }, // behind the chair, one hand on its back, facing the front door
  upstairsWindow: { p: [-3.0, Y1, 3.3], yaw: 0, pose: 'stand' }, stairTop: { p: [-0.35, Y1, -4.3], yaw: 0, pose: 'stand' },
};
