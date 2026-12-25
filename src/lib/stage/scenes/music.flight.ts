import * as THREE from 'three';

/**
 * Where the records stand, and the way one of them takes from the crate to the
 * front and back. The crate stands turned a little to the right, and each
 * sleeve in it is a step higher than the one before it, so that a strip of
 * every cover shows. (The model has the same numbers: build_music.py.)
 *
 * A sleeve that is taken out goes up until its foot is over the crate's side,
 * then to the right, always in its own plane, so it never touches the ones
 * beside it. Clear of them it swings round to the front and is put down.
 */

/** a sleeve's side and thickness (m) */
export const S = 0.97;
export const THICK = 0.0152;
/** how many stand in the crate */
export const SLOTS = 8;

export const CRATE = { x: -0.49, z: -0.27, yaw: (19 * Math.PI) / 180, w: 1.12, h: 0.55, d: 0.6, t: 0.026 };
/** the foot of the first sleeve in the crate's own frame, the way to the next one, and how they all lean back (rad) */
const FOOT = { y: 0.04, z: 0.236 };
const STEP = { y: 0.072, z: -0.063 };
const LEAN = (-12 * Math.PI) / 180;

/** what holds the one in front: where its foot stands, and how it leans */
export const STAND = { x: 0.6, z: 0.46, yaw: (-7 * Math.PI) / 180, foot: 0.052, lean: (-9 * Math.PI) / 180, w: 0.56, h: 0.1, d: 0.2 };

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();

/** the middle of the sleeve in slot `k`, `up` metres out of it, and how it is turned (the sculpture's frame) */
export function inCrate(k: number, up: number, p: THREE.Vector3, q: THREE.Quaternion) {
  const r = S / 2 + up;
  p.set(0, FOOT.y + k * STEP.y + Math.cos(LEAN) * r, FOOT.z + k * STEP.z + Math.sin(LEAN) * r).applyAxisAngle(Y, CRATE.yaw);
  p.x += CRATE.x;
  p.z += CRATE.z;
  q.setFromAxisAngle(Y, CRATE.yaw).multiply(Q.setFromAxisAngle(X, LEAN));
}

/** the middle of the one in front, leaning `more` than it usually does */
export function inFront(more: number, p: THREE.Vector3, q: THREE.Quaternion) {
  const a = STAND.lean + more;
  p.set(0, STAND.foot + (Math.cos(a) * S) / 2, (Math.sin(a) * S) / 2).applyAxisAngle(Y, STAND.yaw);
  p.x += STAND.x;
  p.z += STAND.z;
  q.setFromAxisAngle(Y, STAND.yaw).multiply(Q.setFromAxisAngle(X, a));
}

/** its foot is this far over the crate's side while it passes (m), and how far it goes to the right in its plane */
const OVER = 0.05;
const ASIDE = 1.3;

/** the way between a slot and the front: 0 in the crate (`up` metres out of it already), 1 in front */
export class Way {
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  /** how long it is (m) */
  readonly length: number;

  constructor(slot: number, up = 0) {
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    inCrate(slot, up, from, this.q0);
    inFront(0, to, this.q1);
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(this.q0);
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.q0);
    const foot = FOOT.y + slot * STEP.y + up;
    const lift = Math.max(0.06, (CRATE.h + OVER - foot) / u.y);
    const at = (a: number, b: number) => from.clone().addScaledVector(u, a).addScaledVector(r, b);
    this.curve = new THREE.CatmullRomCurve3(
      [from, at(lift * 0.9, 0.004), at(lift + 0.05, 0.14), at(lift + 0.05, ASIDE * 0.62), at(lift + 0.02, ASIDE), to.clone().add(V.set(0.36, 0.36, -0.42)), to.clone().add(V.set(0.02, 0.13, -0.05)), to],
      false,
      'centripetal',
    );
    this.length = this.curve.getLength();
  }

  at(u: number, p: THREE.Vector3, q: THREE.Quaternion) {
    this.curve.getPointAt(Math.min(1, Math.max(0, u)), p);
    const k = Math.min(1, Math.max(0, (u - 0.5) / 0.42));
    q.slerpQuaternions(this.q0, this.q1, k * k * (3 - 2 * k));
  }
}
