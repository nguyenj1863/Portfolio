import * as THREE from 'three';

/**
 * What the arm's six joints have to do so that its hand is somewhere
 * (build_arm.py has the same lengths). With every joint at nought it stands
 * straight up; they turn about y, x, x, y, x and y.
 *
 * Only numbers, nothing that is drawn: tests walk the whole way with these.
 */

/** the shoulder above the plate, shoulder to elbow, elbow to wrist, and the wrist to the middle between the pads (m) */
export const LINKS = { s: 0.34, a: 0.56, b: 0.54, t: 0.29 } as const;

/** the angles of its joints (rad) */
export type Joints = [number, number, number, number, number, number];

/** where the hand is: the middle between its pads, which way it points, and which way its fingers are apart (unit vectors, square to each other) */
export interface Grasp {
  at: THREE.Vector3;
  way: THREE.Vector3;
  side: THREE.Vector3;
}

const W = new THREE.Vector3();
const X = new THREE.Vector3();
const Z = new THREE.Vector3();
const M = new THREE.Matrix4();
const R = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const TURN = Math.PI * 2;

/** the same direction, but as few turns from `near` as can be */
const wound = (x: number, near: number) => x + Math.round((near - x) / TURN) * TURN;

/**
 * The angles that bring the hand there, as near to `last` as possible (the
 * wrist can always reach a place in two ways). In the arm's own frame.
 * -> how far away the wrist has to stay (m): 0 where the arm is long enough
 */
export function reach(g: Grasp, last: Joints, out: Joints): number {
  const { s, a, b, t } = LINKS;
  W.copy(g.at).addScaledVector(g.way, -t);
  const r = Math.hypot(W.x, W.z);
  const h = W.y - s;
  const want = Math.hypot(r, h);
  const far = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, want));
  const bend = Math.acos(Math.max(-1, Math.min(1, (far * far - a * a - b * b) / (2 * a * b))));
  const j1 = Math.atan2(W.x, W.z);
  const j2 = Math.atan2(r, h) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
  // what is left for the wrist: the hand as the forearm sees it
  M.makeRotationY(j1).multiply(R.makeRotationX(j2 + bend)).transpose();
  X.copy(g.side);
  Z.crossVectors(X, g.way);
  R.makeBasis(X, g.way, Z).premultiply(M);
  const e = R.elements;
  const c = Math.max(-1, Math.min(1, e[5]));
  const j5 = Math.acos(c);
  let best = Infinity;
  for (const way of [1, -1]) {
    // in line with the forearm the first and the last turn are the same one: the first stays as it is
    const free = Math.sin(j5) < 1e-4;
    const j4 = free ? last[3] : Math.atan2(way * e[4], way * e[6]);
    const j6 = free ? Math.atan2(e[8], e[0]) - (c > 0 ? j4 : -j4) : Math.atan2(way * e[1], -way * e[9]);
    const q: Joints = [wound(j1, last[0]), j2, bend, wound(j4, last[3]), way * j5, wound(j6, last[5])];
    const cost = Math.abs(q[3] - last[3]) + Math.abs(q[4] - last[4]) + 0.5 * Math.abs(q[5] - last[5]);
    if (cost < best) {
      best = cost;
      for (let i = 0; i < 6; i++) out[i] = q[i];
    }
  }
  return Math.max(0, want - far);
}

/** and back: where the hand is with these angles; `wrist`, `elbow`: so are those */
export function stand(q: Joints, g: Grasp, wrist?: THREE.Vector3, elbow?: THREE.Vector3) {
  const { s, a, b, t } = LINKS;
  M.makeRotationY(q[0]).multiply(R.makeRotationX(q[1]));
  W.set(0, a, 0).applyMatrix4(M);
  W.y += s;
  elbow?.copy(W);
  M.multiply(R.makeRotationX(q[2]));
  W.add(X.set(0, b, 0).applyMatrix4(M));
  wrist?.copy(W);
  M.multiply(R.makeRotationY(q[3])).multiply(R.makeRotationX(q[4])).multiply(R.makeRotationY(q[5]));
  g.way.copy(UP).applyMatrix4(M);
  g.side.set(1, 0, 0).applyMatrix4(M);
  g.at.copy(W).addScaledVector(g.way, t);
  return g;
}

/** a hand that points along `way` with its fingers apart as nearly along `side` as that allows */
export function grasp(at: THREE.Vector3, way: THREE.Vector3, side: THREE.Vector3): Grasp {
  const w = way.clone().normalize();
  const x = side.clone().addScaledVector(w, -side.dot(w)).normalize();
  return { at: at.clone(), way: w, side: x };
}

/** a moment on the way: the joints, and half the way between the pads (m). It stands still there, or passes through */
export interface Key {
  t: number;
  q: Joints;
  open: number;
  still?: boolean;
}

/**
 * A way through moments: between two at which it stands still every joint
 * follows one smooth curve (a cubic spline with no jumps in its acceleration),
 * so it passes the ones between them without stopping.
 */
export class Path {
  readonly keys: Key[];
  private readonly v: number[][] = [];

  constructor(keys: Key[]) {
    this.keys = keys;
    const all = (k: Key) => [...k.q, k.open];
    for (let i = 0; i < keys.length; i++) this.v.push(new Array(7).fill(0));
    let from = 0;
    for (let i = 1; i < keys.length; i++) {
      if (!keys[i].still && i < keys.length - 1) continue;
      const n = i - from;
      // the speeds at the moments between, so that accelerations agree: a tridiagonal system
      if (n > 1)
        for (let d = 0; d < 7; d++) {
          const h = (j: number) => keys[from + j + 1].t - keys[from + j].t;
          const slope = (j: number) => (all(keys[from + j + 1])[d] - all(keys[from + j])[d]) / h(j);
          const c: number[] = [];
          const r: number[] = [];
          for (let j = 1; j < n; j++) {
            const lower = 1 / h(j - 1);
            const upper = 1 / h(j);
            const rhs = 3 * (slope(j - 1) / h(j - 1) + slope(j) / h(j));
            const m = 2 * (lower + upper) - (j > 1 ? lower * c[j - 2] : 0);
            c.push(upper / m);
            r.push((rhs - (j > 1 ? lower * r[j - 2] : 0)) / m);
          }
          for (let j = n - 1; j >= 1; j--) this.v[from + j][d] = r[j - 1] - (j < n - 1 ? c[j - 1] * this.v[from + j + 1][d] : 0);
        }
      from = i;
    }
  }

  get end() {
    return this.keys[this.keys.length - 1].t;
  }

  /** -> half the way between the pads */
  at(t: number, out: Joints): number {
    const { keys, v } = this;
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const [k0, k1] = [keys[i], keys[Math.min(keys.length - 1, i + 1)]];
    const h = k1.t - k0.t;
    const u = h > 0 ? Math.min(1, Math.max(0, (t - k0.t) / h)) : 1;
    // two that are both still: speed and acceleration begin and end at nothing
    const calm = k0.still && k1.still;
    const e = calm ? u * u * u * (10 - 15 * u + 6 * u * u) : 0;
    const u2 = u * u;
    const u3 = u2 * u;
    const mix = (a: number, b: number, d: number) => (calm ? a + (b - a) * e : (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * v[i][d] + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * v[i + 1][d]);
    for (let d = 0; d < 6; d++) out[d] = mix(k0.q[d], k1.q[d], d);
    return mix(k0.open, k1.open, 6);
  }
}
