import * as THREE from 'three';
import { clamp01, easeIn, easeOut, inOut, smooth, win } from './motion.ts';

/**
 * Off the Clock: the spoon that breaks the caramel. It stands upright beside
 * the dish; it is taken off its rod, brought round the front to where the
 * visitor pointed, and knocks once with the back of its bowl.
 *
 * All in the dessert's own frame (m; build_shelf.py), times in seconds. Only
 * numbers, so that a test can see that it goes round the dish and not through.
 */

/** the dish: its middle, how far it is tipped toward the viewer, how high the caramel lies in it, its rim */
export const PLATE = { at: new THREE.Vector3(0, 0.66, -0.02), tip: (42 * Math.PI) / 180, sugar: 0.142, rim: 0.19, r: 0.66 };
/** where the spoon stands: its neck */
export const SPOON = new THREE.Vector3(0.86, 0.72, 0.02);
/** how far from the middle it can knock: its bowl has to stay inside the rim */
export const REACH = 0.4;

/** what happens when */
export const TAP = { there: 0.46, hits: 0.56, back: 0.68, off: 0.78, home: 1.32 } as const;

/** the point on the back of the bowl that knocks (the spoon's own frame), how flat it comes, and from where: its handle points up to the right */
const BACK = new THREE.Vector3(0, 0.285, -0.0545);
const FLAT = (26 * Math.PI) / 180;
const FROM = (32 * Math.PI) / 180;
/** how far off the caramel it waits before it knocks */
const OFF = 0.17;

const TILT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PLATE.tip);
const N = new THREE.Vector3(0, 1, 0).applyQuaternion(TILT);
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const M = new THREE.Matrix4();
const V = new THREE.Vector3();
const STANDS = new THREE.Quaternion();

/** a point on the caramel (its own x, z) in the dessert's frame */
export const onSugar = (x: number, z: number, out = new THREE.Vector3()) => out.set(x, PLATE.sugar, z).applyQuaternion(TILT).add(PLATE.at);

/** and back: where on the caramel a point of the dessert's frame lies, kept inside the rim */
export function sugarAt(p: THREE.Vector3, out = new THREE.Vector2()) {
  V.copy(p).sub(PLATE.at).applyQuaternion(Q.copy(TILT).invert());
  out.set(V.x, V.z);
  return out.length() > REACH ? out.setLength(REACH) : out;
}
const Q = new THREE.Quaternion();

/** the spoon with the back of its bowl `off` the caramel at (x, z), its handle lifted by `more` (rad) */
export function knock(x: number, z: number, off: number, more: number, p: THREE.Vector3, q: THREE.Quaternion) {
  const a = FLAT + more;
  // toward the end of its handle, along the caramel
  V.set(Math.cos(FROM), 0, -Math.sin(FROM)).applyQuaternion(TILT);
  Y.copy(V).multiplyScalar(-Math.cos(a)).addScaledVector(N, -Math.sin(a));
  Z.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(V, -Math.sin(a));
  X.crossVectors(Y, Z);
  q.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  onSugar(x, z, p).addScaledVector(N, off).sub(V.copy(BACK).applyQuaternion(q));
}

/** where it is `t` seconds after it was asked to knock at (x, z), having been at (p0, q0) */
export function spoonAt(t: number, x: number, z: number, p0: THREE.Vector3, q0: THREE.Quaternion, p: THREE.Vector3, q: THREE.Quaternion) {
  if (t >= TAP.home) {
    p.copy(SPOON);
    q.copy(STANDS);
    return;
  }
  const hit = easeIn(win(t, TAP.there - 0.03, TAP.hits));
  const up = easeOut(win(t, TAP.hits, TAP.back));
  knock(x, z, OFF * (1 - hit) + OFF * 0.45 * up, 0.24 * (1 - hit) + 0.08 * up, p, q);
  // on its way it keeps to the front
  const come = win(t, 0, TAP.there);
  const go = win(t, TAP.off, TAP.home);
  const k = t < TAP.there ? 1 - inOut(come) : smooth(go);
  if (k > 0) {
    p.lerp(t < TAP.there ? p0 : SPOON, k);
    q.slerp(t < TAP.there ? q0 : STANDS, k);
    p.z += (t < TAP.there ? 0.34 : 0.42) * Math.sin(Math.PI * clamp01(k));
  }
}
