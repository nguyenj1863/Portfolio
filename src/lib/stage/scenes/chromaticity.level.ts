import * as THREE from 'three';
import { GAP, LAP, SLABS } from './chromaticity.run';

/**
 * The first 48 metres of the game's real level, piece by piece. Sizes, places
 * and colours are the ones in its code (github.com/nguyenj1863/Chromaticity,
 * components/game), in its own units: y is up, and the player runs toward -z.
 *
 * It is a lap: whatever has gone by behind the camera comes again at the far
 * end. Every piece therefore knows its own middle (`part.z`), by which the
 * shader moves all of it at once. The cave's shell stands still: it is the
 * same all the way.
 */

/** width, height, depth, x, y, z, colour, how much it glows */
type Box = readonly [number, number, number, number, number, number, string, number?];

/** a piece starts again when its middle has come this near (the camera is at -9.05) */
export const ENDS = -8;

const ROCK = '#484c55';
const DIRT = '#2b211b';
const WALL = '#292d38';
const WOOD = '#4a3526';
const LIP = '#9af7ff';

/** the cave itself: it doesn't move */
const SHELL: Box[] = [
  [0.7, 8.5, 42, 5.5, 3.4, -26, WALL],
  [0.7, 8.5, 42, -5.5, 3.4, -26, WALL],
  [11, 1.2, 42, 0, 7.2, -26, '#2b2f3a'],
  [11, 9, 0.2, 0, 3, -45.5, WALL],
];

const BOXES: Box[] = [
  // what the ground is made of, where the gap lets one see it
  [12, 3, 4.32, 0, -1.6, -12.16, DIRT],
  [12, 3, 4.32, 0, -1.6, -17.84, DIRT],
  // the gap, and the light along its edge
  [4.61, 2.1, 0.16, 0, -1.05, -15.6, '#121826'],
  [4.8, 0.2, 1.35, 0, -0.35, -15, '#02040a'],
  [4.8, 0.06, 0.12, 0, 0.05, -14.38, LIP, 1],
  [4.8, 0.06, 0.12, 0, 0.05, -15.62, LIP, 1],
  [0.12, 0.06, 1.35, 2.34, 0.05, -15, LIP, 1],
  [0.12, 0.06, 1.35, -2.34, 0.05, -15, LIP, 1],
];

/** the ground from one gap to the next, in lengths that are gone before they start again */
const LENGTHS = 7;
const LONG = (LAP - (GAP.from - GAP.to)) / LENGTHS;
for (let i = 0; i < LENGTHS; i++) BOXES.push([12, 0.3, LONG, 0, 0.05, GAP.to - LONG * (i + 0.5), ROCK]);

/** the arches */
const FRAMES = [-25, -30.5, -39, -47, -56];
for (const z of FRAMES) BOXES.push([0.28, 5.4, 0.34, 3.9, 2.7, z, WOOD], [0.28, 5.4, 0.34, -3.9, 2.7, z, WOOD], [8, 0.3, 0.4, 0, 5.1, z, WOOD]);

for (const [w, d, y, z] of SLABS) BOXES.push([w, 0.2, d, 0, y, z, '#5c6573'], [w * 0.92, 0.05, d * 0.92, 0, y + 0.125, z, '#8b95a5']);

/** rocks on the walls: place, scale, turn, colour */
const ROCKS = [
  [5.28, 2.27, -15.98, 1.47, 2.48, 2.41, 2.58, -0.99, -2.56, '#30323a'],
  [-5, 4.55, -19.34, 0.98, 2.44, 1.33, -0.43, -0.14, 0.33, '#252832'],
  [3.76, 6.91, -19.16, 1.01, 1.78, 1.34, 0, -1.25, 3.14, '#292b35'],
  [4.75, 4.67, -22.13, 0.9, 2.54, 1.44, 2.89, -0.81, -3.05, '#252832'],
  [-5.35, 1.83, -27.21, 1.21, 0.95, 3.16, 2.96, -1.42, -2.89, '#30323a'],
  [-3.75, 7.14, -27.24, 1.09, 1.3, 1.7, 0, -1.17, 3.14, '#292b35'],
  [4.96, 3.91, -31.62, 1.51, 1.46, 2.04, 2.74, -1.23, -2.69, '#252832'],
  [-4.89, 1.84, -34.69, 1.19, 0.97, 2.47, -0.25, -1.23, 0.51, '#252832'],
  [5.27, 1.97, -38.03, 1.68, 2.34, 1.31, -0.39, -1.08, 0.21, '#30323a'],
  [-5.12, 3.24, -42.4, 1.12, 1.94, 2.28, 0.34, 1.1, 0.42, '#252832'],
  [3.42, 7.02, -43.1, 1.21, 1.62, 1.12, 0, 0.88, 3.14, '#292b35'],
  [5.04, 4.36, -46.8, 1.38, 2.21, 1.74, 0.52, 2.04, 0.18, '#252832'],
  [-5.31, 1.92, -50.9, 0.96, 1.52, 2.9, 0.22, 1.72, 0.5, '#30323a'],
  [-3.62, 6.88, -51.6, 1.32, 1.24, 1.55, 0, 2.31, 3.14, '#292b35'],
  [5.18, 2.62, -55.2, 1.62, 1.31, 2.05, 0.61, 0.74, 0.33, '#252832'],
  [-4.94, 4.08, -59.3, 1.24, 2.38, 1.36, 0.15, 2.62, 0.27, '#30323a'],
] as const;

/** the lanterns */
export const LANTERNS = [
  [2.2, 1.4, -26],
  [-2.2, 1.4, -34],
  [2.2, 1.4, -45.8],
  [-2.2, 1.4, -57.8],
] as const;

// ---------------------------------------------------------------------------
// the runner (TorontoManAvatar.tsx), in pieces, each from the joint it turns about; it looks along +z.
// Standing straight it is the game's own figure; here it has elbows, knees and ankles as well, to run with.
// ---------------------------------------------------------------------------
const SKIN = '#d7b395';
const PUFFER = '#11151c';
const QUILT = '#242a35';
const CARGO = '#15181d';
const WHITE = '#f3f4ef';
const HAIR = '#171313';

/** the joints: of the body from where its feet stand, of a limb from the one above it. `_l` is the side of -x */
export const JOINTS = {
  body: [0, 0.52, 0],
  head: [0, 0.52, 0],
  arm_l: [-0.4, 1.54, 0],
  arm_r: [0.4, 1.54, 0],
  fore_l: [0, -0.26, 0],
  fore_r: [0, -0.26, 0],
  leg_l: [-0.17, 0.86, 0],
  leg_r: [0.17, 0.86, 0],
  shin_l: [0, -0.38, 0],
  shin_r: [0, -0.38, 0],
  foot_l: [0, -0.36, 0],
  foot_r: [0, -0.36, 0],
} as const;
export type Joint = keyof typeof JOINTS;
export const JOINT_NAMES = Object.keys(JOINTS) as Joint[];

const CURLS = [
  [0, 1.58, -0.02, 0.17], [-0.12, 1.56, 0.02, 0.15], [0.12, 1.56, 0.02, 0.15], [-0.18, 1.5, -0.04, 0.14], [0.18, 1.5, -0.04, 0.14], [0, 1.54, -0.14, 0.16],
  [-0.11, 1.52, -0.16, 0.14], [0.11, 1.52, -0.16, 0.14], [-0.16, 1.46, -0.12, 0.13], [0.16, 1.46, -0.12, 0.13], [0, 1.48, -0.2, 0.15], [-0.2, 1.42, -0.02, 0.12],
  [0.2, 1.42, -0.02, 0.12], [0, 1.6, -0.08, 0.14],
] as const;

const arm: Box[] = [
  [0.24, 0.045, 0.025, 0, 0.05, -0.125, QUILT],
  [0.24, 0.045, 0.025, 0, -0.13, -0.125, QUILT],
];
const fore: Box[] = [
  [0.24, 0.045, 0.025, 0, -0.05, -0.12, QUILT],
  [0.16, 0.15, 0.17, 0, -0.28, 0, SKIN],
];
const leg = (s: number): Box[] => [
  [0.29, 0.45, 0.34, 0, -0.155, 0, CARGO],
  [0.09, 0.25, 0.27, s * 0.16, -0.24, 0.01, '#22262d'],
];
const shin: Box[] = [[0.28, 0.36, 0.33, 0, -0.13, 0, CARGO]];
const foot: Box[] = [
  [0.31, 0.2, 0.48, 0, 0.02, 0.17, WHITE],
  [0.34, 0.08, 0.51, 0, -0.08, 0.17, '#dfe3e1'],
];
const RUNNER: Record<Joint, Box[]> = {
  body: [
    [0.42, 0.13, 0.34, 0, 0.36, 0.04, WHITE],
    [0.32, 0.62, 0.06, 0, 0.73, 0.225, WHITE],
    [0.64, 0.7, 0.46, 0, 0.78, 0, PUFFER],
    ...[0.54, 0.72, 0.9, 1.08].map((y): Box => [0.66, 0.07, 0.035, 0, y, -0.235, QUILT]),
    ...[-0.18, 0.18].map((x): Box => [0.27, 0.64, 0.045, x, 0.79, 0.25, QUILT]),
    [0.48, 0.16, 0.45, 0, 1.14, 0, PUFFER],
  ],
  head: [
    [0.42, 0.4, 0.38, 0, 1.24, 0, SKIN],
    [0.045, 0.028, 0.018, -0.09, 1.28, 0.195, '#1a1514'],
    [0.045, 0.028, 0.018, 0.09, 1.28, 0.195, '#1a1514'],
    [0.16, 0.025, 0.03, 0, 1.145, 0.2, HAIR],
    [0.05, 0.05, 0.05, -0.225, 1.24, 0.02, '#f5fbff', 0.5],
    [0.05, 0.05, 0.05, 0.225, 1.24, 0.02, '#f5fbff', 0.5],
  ],
  arm_l: arm,
  arm_r: arm,
  fore_l: fore,
  fore_r: fore,
  leg_l: leg(-1),
  leg_r: leg(1),
  shin_l: shin,
  shin_r: shin,
  foot_l: foot,
  foot_r: foot,
};

/** all of it as one mesh: `color`, and `part` = which joint moves it (0: none), how much it glows, where its middle is on the lap (0: it isn't on it) */
export function levelGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, color: string, glow = 0, joint = 0, middle = 0) => {
    const p = g.getAttribute('position');
    const from = pos.length / 3;
    c.set(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
      part.push(joint, glow, middle);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(from + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) index.push(from + i);
    g.dispose();
  };
  const at = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const box = ([w, h, d, x, y, z, color, glow]: Box, joint = 0, middle = 0) => add(new THREE.BoxGeometry(w, h, d), at(x, y, z), color, glow, joint, middle);

  for (const b of SHELL) box(b);
  for (const b of BOXES) box(b, 0, b[5]);
  for (const [x, y, z, sx, sy, sz, rx, ry, rz, color] of ROCKS) add(new THREE.DodecahedronGeometry(0.75), at(x, y, z, sx, sy, sz, rx, ry, rz), color, 0, 0, z);
  // the marks on the slabs, and the one in the gap
  for (const [, , y, z, a, b] of SLABS) add(new THREE.RingGeometry(a, b, 4), at(0, y + 0.16, z, 1, 1, 1, -Math.PI / 2), '#c5d0de', 0.5, 0, z);
  add(new THREE.RingGeometry(0.2, 0.6, 4), at(0, 0.04, -15, 1, 1, 1, -Math.PI / 2), '#7cf0ff', 0.7, 0, -15);
  for (const [x, y, z] of LANTERNS) {
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8), at(x, y - 0.2, z), '#5a5a5a', 0, 0, z);
    add(new THREE.SphereGeometry(0.15, 12, 10), at(x, y, z), '#ffbd72', 1.3, 0, z);
  }
  for (const z of FRAMES) add(new THREE.TorusGeometry(0.7, 0.04, 5, 16, Math.PI), at(-4.3, 3.7, z - 0.2, 1, 1, 1, -Math.PI, 0, -2.94), '#79634a', 0, 0, z);

  JOINT_NAMES.forEach((name, i) => {
    for (const b of RUNNER[name]) box(b, i + 1);
  });
  const head = JOINT_NAMES.indexOf('head') + 1;
  add(new THREE.SphereGeometry(0.235, 8, 6), at(0, 1.36, -0.02, 1.05, 0.62, 0.98), HAIR, 0, head);
  add(new THREE.SphereGeometry(0.2, 8, 6), at(0, 1.5, -0.06, 0.95, 0.55, 0.9), HAIR, 0, head);
  for (const [x, y, z, s] of CURLS) add(new THREE.DodecahedronGeometry(1), at(x, y, z, s, s, s), HAIR, 0, head);
  const of = (name: Joint) => JOINT_NAMES.indexOf(name) + 1;
  for (const s of ['l', 'r'] as const) {
    add(new THREE.CapsuleGeometry(0.13, 0.22, 4, 8), at(0, -0.15, 0), PUFFER, 0, of(`arm_${s}`));
    add(new THREE.CapsuleGeometry(0.125, 0.12, 4, 8), at(0, -0.1, 0), PUFFER, 0, of(`fore_${s}`));
    // what is seen of a knee when it bends
    add(new THREE.CylinderGeometry(0.158, 0.158, 0.27, 12), at(0, -0.38, 0, 1, 1, 1, 0, 0, Math.PI / 2), CARGO, 0, of(`leg_${s}`));
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(index);
  return g;
}
