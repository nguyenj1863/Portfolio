import * as THREE from 'three';
import { rrect } from '../techobjects';
import { clamp01, lerp, smooth } from './motion';

/** Small solid shapes the scenes share. */

/** a box with rounded edges, centred on the origin */
export function roundedBlock(w: number, h: number, d: number, r: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(rrect(w - bevel * 2, h - bevel * 2, r), {
    depth: d - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  g.translate(0, 0, -(d - bevel * 2) / 2);
  return g;
}

/** an arrow pointer facing +Z, its tip at the origin, `size` tall */
export function pointerGeometry(size = 0.22) {
  const P: [number, number][] = [
    [0, 0],
    [0, -0.17],
    [0.04, -0.133],
    [0.07, -0.198],
    [0.097, -0.186],
    [0.068, -0.122],
    [0.12, -0.122],
  ];
  const s = new THREE.Shape();
  s.moveTo(P[0][0], P[0][1]);
  for (const [x, y] of P.slice(1)) s.lineTo(x, y);
  s.lineTo(P[0][0], P[0][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -0.011);
  const k = size / 0.17;
  g.scale(k, k, k);
  return g;
}

/** a check mark facing +Z, centred, `size` wide */
export function checkGeometry(size = 0.08, depth = 0.016) {
  const s = new THREE.Shape();
  const P: [number, number][] = [
    [-0.5, 0.02],
    [-0.36, 0.16],
    [-0.14, -0.06],
    [0.36, 0.44],
    [0.5, 0.3],
    [-0.14, -0.34],
  ];
  s.moveTo(P[0][0], P[0][1]);
  for (const [x, y] of P.slice(1)) s.lineTo(x, y);
  s.lineTo(P[0][0], P[0][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0.0, -0.1);
  g.scale(size, size, depth / 0.32);
  return g;
}

/** an SMS bubble facing +Z, centred: a rounded box with its tail at a lower corner (or none) */
export function bubbleGeometry(w: number, h: number, depth: number, tail: 'left' | 'right' | 'none' = 'left', bevel = 0.006) {
  const r = Math.min(h * 0.42, w / 2);
  const m = tail === 'right' ? -1 : 1;
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -h / 2;
  const y1 = h / 2;
  const s = new THREE.Shape();
  // round from the bottom edge; the tail grows out of the lower corner on its side
  s.moveTo(m * (x0 + r), y0);
  s.lineTo(m * (x1 - r), y0);
  s.quadraticCurveTo(m * x1, y0, m * x1, y0 + r);
  s.lineTo(m * x1, y1 - r);
  s.quadraticCurveTo(m * x1, y1, m * (x1 - r), y1);
  s.lineTo(m * (x0 + r), y1);
  s.quadraticCurveTo(m * x0, y1, m * x0, y1 - r);
  s.lineTo(m * x0, y0 + r);
  if (tail === 'none') s.quadraticCurveTo(m * x0, y0, m * (x0 + r), y0);
  else {
    s.lineTo(m * (x0 - h * 0.07), y0 - h * 0.3);
    s.lineTo(m * (x0 + r * 0.9), y0);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 8,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

/**
 * An envelope facing +Z, centred: its body, and its flap as a separate
 * piece hinged on its own origin (put it at `hinge`; turn it about X by -π
 * to open it, the tip swinging out toward the viewer and up).
 */
export function envelopeGeometry(w: number, h: number, depth: number) {
  const body = roundedBlock(w, h, depth, 0.008, 0.003);
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + 0.006, 0);
  s.lineTo(w / 2 - 0.006, 0);
  s.lineTo(0, -h * 0.58);
  s.lineTo(-w / 2 + 0.006, 0);
  const flap = new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 2 });
  flap.translate(0, 0, 0.0015);
  return { body, flap, hinge: new THREE.Vector3(0, h / 2 - 0.004, depth / 2) };
}

/** the wireless sign facing +Z: three arcs over a dot, the dot at the origin */
export function wifiGeometry(size = 0.16, depth = 0.016) {
  const shapes: THREE.Shape[] = [];
  const t = size * 0.11;
  const a0 = Math.PI / 4;
  const a1 = (Math.PI * 3) / 4;
  for (let i = 1; i <= 3; i++) {
    const r = size * (0.2 + 0.27 * (i - 1)) + t;
    const s = new THREE.Shape();
    s.absarc(0, 0, r, a0, a1, false);
    s.absarc(0, 0, r - t, a1, a0, true);
    s.closePath();
    shapes.push(s);
  }
  const dot = new THREE.Shape();
  dot.absarc(0, 0, t * 0.95, 0, Math.PI * 2, false);
  shapes.push(dot);
  const g = new THREE.ExtrudeGeometry(shapes, { depth: depth - 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.0025, bevelSegments: 2, curveSegments: 16 });
  g.translate(0, 0, -(depth - 0.006) / 2);
  return g;
}

/** a bar struck through a sign: centred, from upper left to lower right, a little in front */
export function slashGeometry(length = 0.2, width = 0.02, depth = 0.02) {
  const g = roundedBlock(length, width, depth, width * 0.48, 0.004);
  g.rotateZ(-Math.PI / 4);
  g.translate(0, 0, depth * 0.35);
  return g;
}

// ---------------------------------------------------------------------------
// a paper airplane: a sheet whose corners and creases move from flat to folded
// ---------------------------------------------------------------------------

// for a sheet 0.18 wide and 0.22 long (other sizes scale it):
// N, FL, FR, Tc, WL, WR, KL, KR: nose, front corners, tail on the centre line, back corners, keel creases
const PA = 0.09;
const PB = 0.11;
const PK = 0.034;
const FLAT: number[][] = [
  [0, 0, PB],
  [-PA, 0, PB],
  [PA, 0, PB],
  [0, 0, -PB],
  [-PA, 0, -PB],
  [PA, 0, -PB],
  [-PK, 0, -PB],
  [PK, 0, -PB],
];
const DART: number[][] = [
  [0, 0, PB],
  [-0.014, 0.004, 0.03],
  [0.014, 0.004, 0.03],
  [0, -0.036, -PB],
  [-0.086, 0.014, -PB],
  [0.086, 0.014, -PB],
  [-0.002, 0, -PB],
  [0.002, 0, -PB],
];
// the keel folds first, then the wings
const KEEL = [false, false, false, true, false, false, true, true];
const TRIS = [
  [0, 6, 3],
  [0, 1, 4],
  [0, 4, 6],
  [0, 3, 7],
  [0, 7, 5],
  [0, 5, 2],
];

interface PlaneShape {
  flat: number[][];
  dart: number[][];
  tris: number[][];
}

/**
 * A paper airplane's sheet, `2 * sa` wide and `2 * sb` long, its nose toward
 * +Z and its top toward +Y. It starts flat; foldPlane() folds it into a dart.
 * Its uv runs from the tail to the nose (u) and from left to right (v), so
 * whatever is printed on the sheet folds with it. Its normals face down (-Y)
 * unless `up`, for a sheet whose top is the side that shows (and is printed).
 */
export function planeGeometry(sa = PA, sb = PB, up = false) {
  const kx = sa / PA;
  const kz = sb / PB;
  const shape: PlaneShape = {
    flat: FLAT.map(([x, y, z]) => [x * kx, y * kx, z * kz]),
    dart: DART.map(([x, y, z]) => [x * kx, y * kx, z * kz]),
    tris: up ? TRIS.map(([a, b, c]) => [a, c, b]) : TRIS,
  };
  const n = TRIS.length * 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(n * 2);
  let k = 0;
  for (const tri of shape.tris)
    for (const i of tri) {
      const [x, , z] = shape.flat[i];
      uv[k++] = (z + sb) / (2 * sb);
      uv[k++] = (x + sa) / (2 * sa);
    }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.userData.plane = shape;
  foldPlane(g, 0);
  return g;
}

const KEY_P = FLAT.map(() => new THREE.Vector3());

/** set a plane sheet's shape: 0 flat, 1 a dart */
export function foldPlane(g: THREE.BufferGeometry, m: number) {
  const { flat, dart, tris } = g.userData.plane as PlaneShape;
  const keel = smooth(clamp01(m * 1.7));
  const wing = smooth(clamp01((m - 0.25) / 0.75));
  for (let i = 0; i < flat.length; i++) {
    const k = KEEL[i] ? keel : wing;
    KEY_P[i].set(lerp(flat[i][0], dart[i][0], k), lerp(flat[i][1], dart[i][1], k), lerp(flat[i][2], dart[i][2], k));
  }
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  let n = 0;
  for (const tri of tris) for (const i of tri) pos.setXYZ(n++, KEY_P[i].x, KEY_P[i].y, KEY_P[i].z);
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}

/** a plane sheet stood up to face +Z: its top (+Y) toward the viewer, its nose (+Z) up */
export const PLANE_UP = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)),
);
