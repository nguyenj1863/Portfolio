import * as THREE from 'three';

/**
 * Where the records stand, and the way one of them takes from the rack to the
 * front and back. In the rack each sleeve is a step higher than the one before
 * it, so that a strip of every cover shows. (The model has the same numbers:
 * build_shelf.py.) All in the records' own frame, m.
 *
 * A sleeve that is taken out goes up until it is clear of its slot, then to
 * the right, always in its own plane, so it never touches the ones beside it.
 * Clear of them it swings round to the front and is put down.
 *
 * While the records wait at the side, the rack stands behind the one that is
 * out instead of next to it (`open` 0).
 */

/** a sleeve's side and thickness */
export const S = 0.97;
export const THICK = 0.0152;
/** how many stand in the rack */
export const SLOTS = 8;

const deg = Math.PI / 180;
/** the rack: its middle, how it is turned, how deep its slots are; and where its ribs are */
export const RACK = { x: -0.52, z: -0.2, yaw: 6 * deg, deep: 0.05, rib: 0.3 };
/** the foot of the first sleeve in the rack's own frame, the way to the next one, and how they all lean back */
export const FOOT = { y: 0.05, z: 0.25 };
export const STEP = { y: 0.07, z: -0.062 };
export const LEAN = -12 * deg;

/** what holds the one in front: where its foot stands, and how it leans */
export const STAND = { x: 0.2, z: 0.5, yaw: -5 * deg, foot: 0.105, lean: -8 * deg };

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();

/** where the rack's middle is, and how it is turned */
export const rackAt = (open: number) => ({ x: STAND.x + (RACK.x - STAND.x) * open, z: RACK.z, yaw: STAND.yaw + (RACK.yaw - STAND.yaw) * open });

/** the middle of the sleeve in slot `k`, `up` metres out of it, and how it is turned */
export function inRack(k: number, up: number, p: THREE.Vector3, q: THREE.Quaternion, open = 1) {
  const at = rackAt(open);
  const r = S / 2 + up;
  p.set(0, FOOT.y + k * STEP.y + Math.cos(LEAN) * r, FOOT.z + k * STEP.z + Math.sin(LEAN) * r).applyAxisAngle(Y, at.yaw);
  p.x += at.x;
  p.z += at.z;
  q.setFromAxisAngle(Y, at.yaw).multiply(Q.setFromAxisAngle(X, LEAN));
}

/** the middle of the one in front, leaning `more` than it usually does */
export function inFront(more: number, p: THREE.Vector3, q: THREE.Quaternion) {
  const a = STAND.lean + more;
  p.set(0, STAND.foot + (Math.cos(a) * S) / 2, (Math.sin(a) * S) / 2).applyAxisAngle(Y, STAND.yaw);
  p.x += STAND.x;
  p.z += STAND.z;
  q.setFromAxisAngle(Y, STAND.yaw).multiply(Q.setFromAxisAngle(X, a));
}

/** how far over its slot it passes the others, and how far it goes to the right in its plane */
const OVER = 0.045;
const ASIDE = 1.06;

/** the way between a slot and the front: 0 in the rack (`up` metres out of it already), 1 in front */
export class Way {
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  /** how long it is (m) */
  readonly length: number;

  constructor(slot: number, up = 0) {
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    inRack(slot, up, from, this.q0);
    inFront(0, to, this.q1);
    const u = new THREE.Vector3(0, 1, 0).applyQuaternion(this.q0);
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(this.q0);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q0);
    const lift = Math.max(0.05, RACK.deep + OVER - up);
    const at = (a: number, b: number) => from.clone().addScaledVector(u, a).addScaledVector(r, b);
    this.curve = new THREE.CatmullRomCurve3(
      [from, at(lift * 0.9, 0.002), at(lift + 0.05, 0.12), at(lift + 0.05, ASIDE * 0.6), at(lift + 0.045, ASIDE * 0.96), at(lift + 0.03, ASIDE).addScaledVector(n, 0.05), to.clone().add(V.set(0.36, 0.34, -0.42)), to.clone().add(V.set(0.02, 0.13, -0.05)), to],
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
