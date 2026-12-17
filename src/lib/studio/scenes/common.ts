import * as THREE from 'three';
import type { Actor } from '../actor';
import type { Pose, Side } from '../rig';
import type { Studio } from '../studio';

/** Easing and keyframe helpers for authored clips. */
export type Ease = 'linear' | 'in' | 'out' | 'inOut' | 'back' | 'hold' | 'outBack' | 'elastic';

export function ease(e: Ease | undefined, x: number) {
  switch (e) {
    case 'in':
      return x * x * x;
    case 'out':
      return 1 - Math.pow(1 - x, 3);
    case 'back': {
      const c = 1.70158;
      return x * x * ((c + 1) * x - c);
    }
    case 'outBack': {
      const c = 1.9;
      const y = x - 1;
      return 1 + y * y * ((c + 1) * y + c);
    }
    case 'elastic':
      return x === 0 || x === 1 ? x : Math.pow(2, -9 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    case 'hold':
      return 0;
    case 'linear':
      return x;
    default:
      return x * x * (3 - 2 * x);
  }
}

/** [time, value, ease into this key] */
export type Key = [number, number, Ease?];

/** Piecewise curve through keys; the ease on a key shapes the segment that arrives at it. */
export function curve(keys: Key[]) {
  return (t: number) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1, e] = keys[i];
      if (t <= t1) {
        const [t0, v0] = keys[i - 1];
        const x = (t - t0) / Math.max(1e-6, t1 - t0);
        return v0 + (v1 - v0) * ease(e, x);
      }
    }
    return keys[keys.length - 1][1];
  };
}

/** attack / hold / release envelope: 0 before a, ramps to 1 by b, holds to c, back to 0 by d */
export function env(t: number, a: number, b: number, c: number, d: number, e: Ease = 'inOut') {
  if (t <= a || t >= d) return 0;
  if (t < b) return ease(e, (t - a) / (b - a));
  if (t <= c) return 1;
  return 1 - ease(e, (t - c) / (d - c));
}

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const DOWN = v3(0, -1, 0);

const _w = new THREE.Vector3();
const _c = new THREE.Vector3();
const _pl = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _hq = new THREE.Quaternion();
const _fr = new THREE.Vector3();
const _pr = new THREE.Vector3();

/** world direction -> character space (rotation only) */
export function dirToRig(a: Actor, d: THREE.Vector3, out: THREE.Vector3) {
  a.root.getWorldQuaternion(_q);
  return out.copy(d).applyQuaternion(_q.invert()).normalize();
}

/**
 * Put a hand on something: `contact` is where the palm touches (world), the
 * fingers point along `finger`, the palm faces `palm` (e.g. down), and the
 * elbow bends toward `pole`. Wrist position and hand orientation follow, so
 * hands land on surfaces instead of hovering near them.
 */
export function placeHand(
  p: Pose,
  a: Actor,
  side: Side,
  contact: THREE.Vector3,
  finger: THREE.Vector3,
  palm: THREE.Vector3,
  pole: THREE.Vector3,
  w = 1,
  depth = 0.026,
) {
  if (w <= 0.0001) return;
  const s = a.root.scale.x;
  _f.copy(finger).normalize();
  _n.copy(palm).normalize();
  _w.copy(contact).addScaledVector(_f, -0.04 * s).addScaledVector(_n, -depth * s);
  p.reach(side, a.local(_w, _c), a.local(pole, _pl), w);
  dirToRig(a, _f, _fr);
  dirToRig(a, _n, _pr);
  p.orientHand(side, a.rig.handFrame(side, _fr, _pr, _hq), w);
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** leaning over the deck, both hands on it: the DJ's resting stance */
export function djStance(p: Pose, a: Actor, s: Studio) {
  p.add('spine', 8, 0, 0);
  p.add('chest', 7, 0, 0);
  p.add('neck', -6, 0, 0);
  p.add('head', -4, 0, 0);
  p.addPair('shoulder', 0, 0, -3);
  const d = s.deck!;
  // right hand: fingertips resting on the near edge of the record
  d.recordFixed(0.255, Math.PI * 0.53, _a);
  placeHand(p, a, 'R', _a, v3(0.25, -0.12, 1), DOWN, v3(-0.75, 0.55, -0.9));
  // left hand: flat on the plate near the tonearm
  d.toWorld(0.19, 0.404, -0.29, _b);
  placeHand(p, a, 'L', _b, v3(-0.15, -0.1, 1), DOWN, v3(0.75, 0.55, -0.9));
  p.grip('R', 0.28, 0.32, 0.12);
  p.grip('L', 0.18, 0.3, 0.1);
}

/** a seeded-ish random pick that avoids repeating the last choice */
export function pick<T>(items: T[], last: T | null) {
  const pool = items.length > 1 ? items.filter((i) => i !== last) : items;
  return pool[Math.floor(Math.random() * pool.length)];
}
