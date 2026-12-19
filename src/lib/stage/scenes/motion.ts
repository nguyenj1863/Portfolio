import * as THREE from 'three';

/**
 * Small tools for authored motion: easing, time windows and pose tracks.
 * Scenes describe their choreography as functions of a sequence time, so any
 * moment can be shown directly (an intro that starts half way, a deep link
 * that shows the finished state, a test that captures a given second).
 */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0..1 progress of t through the window [a, b] */
export const win = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x: number) => x * x * x;
export const linear = (x: number) => x;
/** overshoots the end a little, then settles (anticipated arrival) */
export const backOut = (x: number, s = 1.7) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
/** pulls back a little before leaving (anticipation) */
export const backIn = (x: number, s = 1.7) => (s + 1) * x * x * x - s * x * x;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type Ease = (x: number) => number;

export interface Key {
  t: number;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** easing of the segment that ends at this key */
  ease: Ease;
  /** control point of the arc that ends at this key (default: straight) */
  via: THREE.Vector3 | null;
}

const EUL = new THREE.Euler();

/** a key at time t, position p, rotation r (Euler radians, YXZ: heading, then pitch, then roll) */
export function key(t: number, p: readonly number[], r: readonly number[] = [0, 0, 0], ease: Ease = inOut, via?: readonly number[]): Key {
  return {
    t,
    p: new THREE.Vector3(p[0], p[1], p[2]),
    q: new THREE.Quaternion().setFromEuler(EUL.set(r[0], r[1], r[2], 'YXZ')),
    ease,
    via: via ? new THREE.Vector3(via[0], via[1], via[2]) : null,
  };
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();

/** pose of a track at time t; returns the weight of the track's motion (0 before its first key and after its last) */
export function sampleTrack(keys: Key[], t: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (t <= first.t) {
    pos.copy(first.p);
    quat.copy(first.q);
    return 0;
  }
  if (t >= last.t) {
    pos.copy(last.p);
    quat.copy(last.q);
    return 0;
  }
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const u = k1.ease(clamp01((t - k0.t) / Math.max(1e-6, k1.t - k0.t)));
  if (k1.via) {
    // quadratic arc through the control point
    A.copy(k0.p).lerp(k1.via, u);
    B.copy(k1.via).lerp(k1.p, u);
    pos.copy(A).lerp(B, u);
  } else {
    pos.copy(k0.p).lerp(k1.p, u);
  }
  quat.slerpQuaternions(k0.q, k1.q, u);
  return 1;
}

/**
 * Gentle floating that never repeats exactly: two incommensurate sines per
 * axis with per-object phases. `amp` is the travel in world units.
 */
export function drift(t: number, seed: number, amp: number, out: THREE.Vector3) {
  const a = seed * 12.9898;
  out.set(
    (Math.sin(t * 0.43 + a) * 0.6 + Math.sin(t * 0.71 + a * 1.7) * 0.4) * amp * 0.5,
    (Math.sin(t * 0.61 + a * 2.3) * 0.65 + Math.sin(t * 1.03 + a * 0.6) * 0.35) * amp,
    (Math.sin(t * 0.37 + a * 3.1) * 0.6 + Math.sin(t * 0.89 + a * 1.1) * 0.4) * amp * 0.4,
  );
  return out;
}
