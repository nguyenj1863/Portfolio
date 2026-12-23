import * as THREE from 'three';
import { clamp01, lerp, smooth } from './motion';

/**
 * The player as the game sees them: seventeen points that pose tracking finds
 * in a webcam picture, and the lines between them. There is no body, only
 * where its joints are.
 *
 * It runs on the spot, jumps, falls to pieces when a hurdle catches it, and
 * can be picked up and thrown. Then it is found again and runs on.
 *
 * Frame: the belt's middle; x along it (the runner faces +x), y up from it.
 */

/** the points of MoveNet, in its order, and the middle of the head */
const [NOSE, EYE_L, EYE_R, EAR_L, EAR_R, SHO_L, SHO_R, ELB_L, ELB_R, WRI_L, WRI_R, HIP_L, HIP_R, KNE_L, KNE_R, ANK_L, ANK_R, HEAD] = Array.from({ length: 18 }, (_, i) => i);
const POINTS = 18;
const BONES: [number, number][] = [
  [SHO_L, SHO_R], [SHO_L, ELB_L], [ELB_L, WRI_L], [SHO_R, ELB_R], [ELB_R, WRI_R], [SHO_L, HIP_L], [SHO_R, HIP_R],
  [HIP_L, HIP_R], [HIP_L, KNE_L], [KNE_L, ANK_L], [HIP_R, KNE_R], [KNE_R, ANK_R],
];
/** what else keeps its length when it is thrown about */
const STAYS: [number, number][] = [[SHO_L, HIP_R], [SHO_R, HIP_L], [HEAD, SHO_L], [HEAD, SHO_R], [HEAD, NOSE], [HEAD, EYE_L], [HEAD, EYE_R], [HEAD, EAR_L], [HEAD, EAR_R], [NOSE, EYE_L], [NOSE, EYE_R], [NOSE, SHO_L], [NOSE, SHO_R], [EAR_L, SHO_L], [EAR_R, SHO_R]];

const S = 1.08;
const THIGH = 0.104 * S;
const SHIN = 0.104 * S;
const TORSO = 0.13 * S;
const ARM = 0.07 * S;
const FORE = 0.068 * S;
const HEAD_R = 0.036 * S;
const FOOT = 0.012;
const G = 7;
const LEAP = 1.72;
export const AIRTIME = (2 * LEAP) / G;

/** paint numbers of kit.py, as the solid material reads them */
const GREEN = 1 - 5 / 8;
const WHITE = 1;

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();

export class Runner {
  readonly mesh: THREE.Mesh;
  /** where each point is now */
  readonly at = Array.from({ length: POINTS }, () => new THREE.Vector3());
  /** how high it is off the belt, and how fast */
  high = 0;
  private up = 0;
  /** 1 in the air, eased both ways */
  private air = 0;
  private bend = 0;
  private phase = 0;
  private cheer = 0;
  /** 0 it holds its pose, 1 it is loose */
  loose = 0;
  private lost = 0;
  private held: { i: number; at: THREE.Vector3 } | null = null;
  private readonly want = Array.from({ length: POINTS }, () => new THREE.Vector3());
  private readonly was = Array.from({ length: POINTS }, () => new THREE.Vector3());
  private readonly links: [number, number, number][];
  private readonly balls: { at: number; first: number; n: number; r: Float32Array }[] = [];
  private readonly rods: { a: number; b: number; first: number; r: number }[] = [];

  constructor(
    /** where on the belt it runs */
    readonly x: number,
    /** what it falls on, at a point of its own frame */
    private readonly floor: (x: number, z: number) => number,
  ) {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const sides = 7;
    for (const [a, b] of BONES) {
      const first = pos.length / 3;
      this.rods.push({ a, b, first, r: 0.0098 });
      for (let i = 0; i < sides * 2; i++) {
        pos.push(0, 0, 0);
        nor.push(0, 1, 0);
        col.push(1, 1, 1, GREEN);
      }
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        idx.push(first + i, first + sides + i, first + j, first + j, first + sides + i, first + sides + j);
      }
    }
    const ball = (at: number, r: number, paint: number, detail: number) => {
      const g = new THREE.IcosahedronGeometry(r, detail);
      const p = g.getAttribute('position');
      const first = pos.length / 3;
      this.balls.push({ at, first, n: p.count, r: new Float32Array(p.array) });
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        V.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
        nor.push(V.x, V.y, V.z);
        col.push(1, 1, 1, paint);
        idx.push(first + i);
      }
      g.dispose();
    };
    for (let i = SHO_L; i <= ANK_R; i++) ball(i, 0.0162, WHITE, 1);
    ball(HEAD, HEAD_R, WHITE, 3);
    for (let i = NOSE; i <= EAR_R; i++) ball(i, 0.0075, GREEN, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g);
    this.mesh.name = 'runner';
    this.mesh.frustumCulled = false;
    this.pose();
    this.at.forEach((p, i) => p.copy(this.want[i]));
    this.links = [...BONES, ...STAYS].map(([a, b]) => [a, b, this.want[a].distanceTo(this.want[b])]);
    this.draw();
  }

  get grounded() {
    return this.high <= 0.0005 && !this.lost;
  }

  get tracked() {
    return !this.lost && !this.held;
  }

  /** the lowest point of its feet */
  get feet() {
    return Math.min(this.at[ANK_L].y, this.at[ANK_R].y) - FOOT;
  }

  jump(k = 1) {
    if (!this.grounded || this.held) return false;
    this.up = LEAP * k;
    this.high = 0.001;
    return true;
  }

  celebrate(s: number) {
    this.cheer = s;
  }

  /** it loses its hold: every joint for itself (m/s for the legs and for the head) */
  fall(legs: number, head: number) {
    if (this.lost || this.held) return;
    this.lost = 1.5;
    this.loose = 1;
    this.at.forEach((p, i) => {
      const k = clamp01(p.y / 0.45);
      this.was[i].copy(p).sub(V.set(lerp(legs, head, k), 0.55 + 0.7 * k, ((i * 37) % 11) * 0.05 - 0.25).multiplyScalar(1 / 60));
    });
  }

  /** hold the point nearest to a place */
  grab(at: THREE.Vector3) {
    let i = HIP_L;
    let near = 9;
    this.at.forEach((p, j) => {
      const d = p.distanceTo(at);
      if (j >= SHO_L && d < near) [near, i] = [d, j];
    });
    if (!this.lost) this.at.forEach((p, j) => this.was[j].copy(p));
    this.held = { i, at: at.clone() };
    this.loose = 1;
    this.lost = 9;
  }

  drag(at: THREE.Vector3) {
    this.held?.at.copy(at);
  }

  release(v: THREE.Vector3) {
    if (!this.held) return;
    this.held = null;
    this.lost = 2;
    V.copy(v).clampLength(0, 4).multiplyScalar(1 / 60);
    this.at.forEach((p, i) => this.was[i].lerp(X.copy(p).sub(V), 0.7));
  }

  /** `run`: how fast the belt goes, 1 as usual */
  update(dt: number, run: number) {
    this.phase += dt * run * 9.6;
    this.cheer = Math.max(0, this.cheer - dt);
    if (this.high > 0) {
      this.up -= G * dt;
      this.high += this.up * dt;
      if (this.high <= 0) {
        this.high = 0;
        this.bend = Math.min(1, -this.up * 0.5);
        this.up = 0;
      }
    } else if (this.cheer > 0.2 && !this.lost && !this.bend) this.jump(0.62);
    const e = (rate: number) => 1 - Math.exp(-rate * dt);
    this.air += ((this.high > 0 ? 1 : 0) - this.air) * e(this.high > 0 ? 20 : 15);
    this.bend = Math.max(0, this.bend - dt * 6.5);
    this.pose();
    if (this.lost) {
      if (!this.held) this.lost = Math.max(0, this.lost - dt);
      const n = Math.max(1, Math.round(dt * 60));
      for (let i = 0; i < n && dt > 0; i++) this.tumble();
      if (!this.lost) this.high = this.up = 0;
    } else this.loose = Math.max(0, this.loose - dt * 2.6);
    if (!this.lost) {
      // the points find their places again, one after another
      const k = 1 - this.loose;
      this.at.forEach((p, i) => p.lerpVectors(this.was[i], this.want[i], this.loose ? smooth(clamp01(k * 1.7 - (i / POINTS) * 0.7)) : 1));
    }
    this.draw();
  }

  /** one sixtieth of a second of falling about */
  private tumble() {
    this.at.forEach((p, i) => {
      V.copy(p).sub(this.was[i]).multiplyScalar(0.988);
      this.was[i].copy(p);
      p.add(V);
      p.y -= G / 3600;
    });
    for (let k = 0; k < 7; k++) {
      if (this.held) this.at[this.held.i].copy(this.held.at);
      for (const [a, b, l] of this.links) {
        const [p, q] = [this.at[a], this.at[b]];
        V.subVectors(q, p);
        const d = V.length() || 1e-6;
        V.multiplyScalar(((d - l) / d) * 0.5);
        p.add(V);
        q.sub(V);
      }
      this.at.forEach((p, i) => {
        const y = this.floor(p.x, p.z) + (i === HEAD ? HEAD_R : FOOT);
        if (p.y >= y || p.y < y - 0.12) return;
        p.y = y;
        // it drags where it lies
        this.was[i].x = lerp(this.was[i].x, p.x, 0.25);
        this.was[i].z = lerp(this.was[i].z, p.z, 0.25);
      });
    }
    // what comes to rest stays where it is until it is found again
    if (this.lost < 1 / 50 && !this.held) this.at.forEach((p, i) => this.was[i].copy(p));
  }

  /** the pose it wants to have */
  private pose() {
    const { want: w, air, phase } = this;
    const cheer = smooth(clamp01(this.cheer * 2));
    const lean = lerp(lerp(0.2, 0.34, air), -0.06, cheer) + this.bend * 0.25;
    const legs = [phase, phase + Math.PI].map((f, i) => {
      const u = ((((f - 1.4 * Math.PI) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const run = [0.16 + 0.74 * Math.cos(f), 0.28 + 1.5 * Math.exp(-(u * u) / 0.95)];
      const tuck = i ? [1.35, 1.9] : [0.95, 2.1];
      const out = [run[0], run[1]].map((a, j) => lerp(a, lerp(tuck[j], j ? 0.35 : 0.1 + i * 0.35, cheer), Math.max(air, cheer * 0.8)));
      return [out[0] + this.bend * 0.5, out[1] + this.bend * 1.1];
    });
    const drop = legs.map(([h, kn]) => THIGH * Math.cos(h) + SHIN * Math.cos(h - kn));
    // on the ground it stands on the lower foot; in the air its hips follow the jump
    const stand = Math.max(...drop) + FOOT;
    const hip = lerp(stand + 0.012 * Math.abs(Math.sin(phase)), THIGH + SHIN * 0.92, air) + this.high;
    const put = (i: number, x: number, y: number, z: number) => w[i].set(this.x + x, y, z);
    const side = [0.029 * S, -0.029 * S];
    legs.forEach(([h, kn], i) => {
      const z = side[i];
      const [kx, ky] = [Math.sin(h) * THIGH, hip - Math.cos(h) * THIGH];
      put(HIP_L + i, 0, hip, z);
      put(KNE_L + i, kx, ky, z * 1.05);
      put(ANK_L + i, kx + Math.sin(h - kn) * SHIN, ky - Math.cos(h - kn) * SHIN, z * 0.95);
    });
    const [sx, sy] = [Math.sin(lean) * TORSO, hip + Math.cos(lean) * TORSO];
    [phase + Math.PI, phase].forEach((f, i) => {
      const z = (i ? -1 : 1) * 0.05 * S;
      const a = lerp(lerp(-0.1 + 0.85 * Math.cos(f), 1.5 + i * 0.5, air), 2.75 + 0.2 * Math.sin(phase * 1.3 + i), cheer);
      const b = a + lerp(lerp(1.45, 0.9, air), 0.35, cheer);
      const [ex, ey] = [sx + Math.sin(a) * ARM, sy - Math.cos(a) * ARM];
      put(SHO_L + i, sx, sy, z);
      put(ELB_L + i, ex, ey, z * 1.35);
      put(WRI_L + i, ex + Math.sin(b) * FORE, ey - Math.cos(b) * FORE, z * lerp(0.9, 1.5, cheer));
    });
    const hx = sx + Math.sin(lean * 0.7) * 0.068 * S;
    const hy = sy + Math.cos(lean * 0.7) * 0.068 * S;
    put(HEAD, hx, hy, 0);
    const r = HEAD_R * 1.02;
    put(NOSE, hx + r * 0.98, hy - r * 0.12, 0);
    put(EYE_L, hx + r * 0.86, hy + r * 0.32, r * 0.4);
    put(EYE_R, hx + r * 0.86, hy + r * 0.32, -r * 0.4);
    put(EAR_L, hx + r * 0.05, hy + r * 0.1, r);
    put(EAR_R, hx + r * 0.05, hy + r * 0.1, -r);
  }

  private draw() {
    const g = this.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    const sides = 7;
    for (const { a, b, first, r } of this.rods) {
      const [p, q] = [this.at[a], this.at[b]];
      N.subVectors(q, p).normalize();
      X.set(0, 0, 1);
      if (Math.abs(N.z) > 0.9) X.set(0, 1, 0);
      X.cross(N).normalize();
      Y.crossVectors(N, X);
      for (let i = 0; i < sides; i++) {
        const t = (i / sides) * Math.PI * 2;
        V.copy(X).multiplyScalar(Math.cos(t)).addScaledVector(Y, Math.sin(t));
        for (const [k, o] of [[0, p], [sides, q]] as const) {
          nor.setXYZ(first + k + i, V.x, V.y, V.z);
          pos.setXYZ(first + k + i, o.x + V.x * r, o.y + V.y * r, o.z + V.z * r);
        }
      }
    }
    for (const { at, first, n, r } of this.balls) {
      const p = this.at[at];
      for (let i = 0; i < n; i++) pos.setXYZ(first + i, p.x + r[i * 3], p.y + r[i * 3 + 1], p.z + r[i * 3 + 2]);
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
