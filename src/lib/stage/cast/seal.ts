import * as THREE from 'three';
import { loadGLB } from '../assets';
import { Spring } from '../../motion/spring';
import { coat, createFelt } from '../stipple/felt';
import { createInkMaterial } from '../stipple/ink';
import { createBead } from '../stipple/bead';
import { Thread } from '../stipple/thread';
import type { SceneContext, ShadowPen } from '../scenes/types';

/**
 * The seal (build_seal.py): a small handmade animal of felt, 1 m high here. It
 * runs the restaurant of the opening, steers a robot on the homepage, and turns
 * up again where the site tells how it was made and at the end.
 *
 * It is one soft body. The runtime bends it: the head turns, nods and tilts on
 * its neck, the trunk leans on its hind part, all of it breathes. What is hard
 * (eyes, nose, whatever it wears) goes with the head as a whole.
 *
 * Its face is made the way a puppet's would be: glossy beads whose shape
 * changes, and a mouth and brows of thread laid onto the wool. A mood is a set
 * of numbers for those; the face moves from one to the next by springs, so any
 * mood can be broken off for another at any time.
 */

/** where the head turns, and between which heights the wool twists with it (build_seal.py) */
const NECK = new THREE.Vector3(0, 0.45, 0);
const LOW = 0.38;
const HIGH = 0.53;
/** where the trunk leans, and from where to where */
const HIP = new THREE.Vector3(0, 0.09, -0.06);
const FOOT = 0.08;
const CHEST = 0.42;

const f3 = (v: number) => v.toFixed(4);
const vec = (v: THREE.Vector3) => `vec3(${f3(v.x)}, ${f3(v.y)}, ${f3(v.z)})`;

/** the same bend for every point of the wool: head first, then the trunk, then its breath and height */
const BODY = /* glsl */ `
uniform vec4 uHead;
uniform vec4 uTrunk;
mat3 aboutX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 aboutY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 aboutZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void deform(inout vec3 p, inout vec3 n) {
  float k = smoothstep(${f3(LOW)}, ${f3(HIGH)}, p.y);
  float t = smoothstep(${f3(FOOT)}, ${f3(CHEST)}, p.y);
  // the breath fills the belly and stops short of the tail
  float belly = exp(-pow((p.y - 0.24) / 0.17, 2.0)) * smoothstep(-0.34, -0.1, p.z);
  p += n * uHead.w * belly;
  mat3 h = aboutY(uHead.x * k) * aboutX(uHead.y * k) * aboutZ(uHead.z * k);
  p = h * (p - ${vec(NECK)}) + ${vec(NECK)};
  mat3 b = aboutY(uTrunk.w * t) * aboutX(uTrunk.x * t) * aboutZ(uTrunk.y * t);
  p = b * (p - ${vec(HIP)}) + ${vec(HIP)};
  n = b * (h * n);
  float tall = 1.0 + uTrunk.z;
  float wide = 1.0 / sqrt(tall);
  p *= vec3(wide, tall, wide);
  n = normalize(n / vec3(wide, tall, wide));
}
`;

/** pink wool worked into the cheeks */
const BLUSH = /* glsl */ `
uniform float uBlush;
uniform vec3 uBlushHi;
uniform vec3 uBlushLo;
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  vec2 q = (vec2(abs(at.x), at.y) - vec2(0.215, 0.592)) / vec2(0.062, 0.04);
  float k = uBlush * exp(-dot(q, q) * 1.1) * smoothstep(0.1, 0.24, at.z);
  hi = mix(hi, uBlushHi, k);
  lo = mix(lo, uBlushLo, k);
}
`;

/** everything a face can do, 0 being nothing in particular */
export interface Face {
  /** how high its eyes stand open (1 plain, 0 shut) */
  open: number;
  /** 1: they are laughing, two crescents */
  arch: number;
  /** how far a flat lid comes down over them (0..1), and how much further on the inside */
  lid: number;
  slope: number;
  /** the corners of its mouth: up (1), level (0); how wide it is; and how much more one side smiles than the other */
  smile: number;
  wide: number;
  skew: number;
  /** a small round open mouth */
  oh: number;
  /** its brows: higher, and drawn together (negative: raised on the inside) */
  brow: number;
  frown: number;
  blush: number;
}

const FACE: Face = { open: 1, arch: 0, lid: 0, slope: 0, smile: 0.62, wide: 1, skew: 0, oh: 0, brow: 0, frown: -0.1, blush: 0.75 };

/** and what the rest of it does with it: how far it leans forward, tilts and lifts its head (rad) */
interface Mood extends Partial<Face> {
  lean?: number;
  tilt?: number;
  nod?: number;
}

export const MOODS = {
  rest: {},
  curious: { open: 1.13, smile: 0.5, wide: 0.9, brow: 0.7, frown: -0.25, tilt: 0.17, lean: 0.03 },
  focus: { open: 0.86, lid: 0.56, slope: 0.3, smile: 0.02, wide: 0.62, brow: -0.5, frown: 0.66, blush: 0.5, lean: 0.12, nod: 0.1 },
  surprised: { open: 1.2, smile: 0.1, wide: 0.5, oh: 1, brow: 1.15, frown: -0.2, lean: -0.06, nod: -0.07 },
  glad: { open: 0.9, arch: 1, smile: 1, wide: 1.12, brow: 0.5, frown: -0.3, blush: 1, nod: -0.06 },
  proud: { open: 0.95, lid: 0.26, slope: -0.1, smile: 0.95, wide: 1.1, skew: 0.35, brow: 0.35, frown: -0.35, blush: 0.95, nod: -0.05 },
} satisfies Record<string, Mood>;
export type MoodName = keyof typeof MOODS;

const KEYS = Object.keys(FACE) as (keyof Face)[];
const DEG = Math.PI / 180;
const A = new THREE.Vector3();
const M = new THREE.Matrix4();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();

export class Seal {
  readonly group = new THREE.Group();
  /** what is hard on its head, or worn there: in the body's own frame, turning about the neck */
  readonly head = new THREE.Group();
  /** its front flippers, in the shoulders: x forward and back, z out from the body */
  readonly left: THREE.Object3D;
  readonly right: THREE.Object3D;
  readonly body: THREE.Mesh;
  /** where the head turns to (rad): to its left, and down */
  readonly turn = new Spring(0, { frequency: 1.25, damping: 0.78 });
  readonly nod = new Spring(0, { frequency: 1.5, damping: 0.75 });
  readonly tilt = new Spring(0, { frequency: 1.35, damping: 0.62 });
  /** the trunk: forward, sideways, round */
  readonly lean = new Spring(0, { frequency: 1.1, damping: 0.72 });
  readonly sway = new Spring(0, { frequency: 1.4, damping: 0.5 });
  readonly twist = new Spring(0, { frequency: 1.1, damping: 0.78 });
  readonly tall = new Spring(0, { frequency: 3.1, damping: 0.34 });
  /** flippers: [forward, out] each */
  readonly arms = { l: [new Spring(0, { frequency: 1.6, damping: 0.6 }), new Spring(0, { frequency: 1.6, damping: 0.6 })], r: [new Spring(0, { frequency: 1.6, damping: 0.6 }), new Spring(0, { frequency: 1.6, damping: 0.6 })] };
  readonly face = Object.fromEntries(KEYS.map((k) => [k, new Spring(FACE[k], { frequency: 3.2, damping: 0.86 })])) as Record<keyof Face, Spring>;
  mood: MoodName = 'rest';
  /** seconds to the next blink */
  nextBlink = 3;
  private blinking = 1;
  private shut = 0;
  private readonly feel = { lean: 0, tilt: 0, nod: 0 };
  /** where it looks: added to what the mood does with the head */
  private readonly gaze = { turn: 0, nod: 0 };
  private readonly made: THREE.ShaderMaterial[] = [];
  private readonly solids: { value: number }[] = [];
  private readonly u = {
    uHead: { value: new THREE.Vector4() },
    uTrunk: { value: new THREE.Vector4() },
    uBlush: { value: FACE.blush },
  };
  private readonly eyes: { mesh: THREE.Mesh; u: Record<string, THREE.IUniform>; at: THREE.Vector3 }[] = [];
  private readonly mouth: Thread;
  private readonly lip: Thread;
  private readonly brows: Thread[];
  private readonly o: THREE.Mesh;
  private readonly map: { z: number[]; x: number; lo: number; hi: number; nx: number; ny: number };

  static async load(ctx: SceneContext) {
    const gltf = await loadGLB('seal');
    const s = new Seal(gltf.scene.clone(true));
    ctx.prepare(s.group);
    return s;
  }

  private constructor(tree: THREE.Group) {
    const nodes = new Map<string, THREE.Mesh>();
    tree.traverse((o) => nodes.set(o.name, o as THREE.Mesh));
    const get = (n: string) => nodes.get(n)!;
    this.body = get('body');
    const [w, lo, hi, nx, ny] = this.body.userData.faceBox as number[];
    this.map = { z: this.body.userData.face as number[], x: w, lo, hi, nx, ny };
    const wool = { light: ['#F8F0E2', '#F3E8D7'], dark: ['#4E4036', '#86705D'], baked: true } satisfies Parameters<typeof createFelt>[0];
    const felt = createFelt({ ...wool, deform: BODY, paint: BLUSH }, { ...this.u, uBlushHi: { value: new THREE.Color('#EFA597') }, uBlushLo: { value: new THREE.Color('#8E5248') } });
    this.body.material = this.own(felt.wool);
    coat(this.body, felt.fuzz);
    this.made.push(felt.fuzz);
    this.group.add(this.body, this.head);
    this.head.position.copy(NECK);
    const plain = createFelt(wool);
    this.own(plain.wool);
    this.made.push(plain.fuzz);
    [this.left, this.right] = ['flipper_l', 'flipper_r'].map((n) => {
      const m = get(n);
      m.material = plain.wool;
      coat(m, plain.fuzz);
      m.userData.at = m.position.clone();
      m.rotation.order = 'ZXY';
      this.group.add(m);
      return m;
    });
    for (const n of ['eye_l', 'eye_r']) {
      const mesh = get(n);
      const { yaw, pitch, half } = mesh.userData as { yaw: number; pitch: number; half: [number, number, number] };
      const u = { uOpen: { value: 1 }, uArch: { value: 0 }, uLid: { value: 0 }, uSlope: { value: 0 }, uGaze: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector3(...half) }, uSide: { value: n === 'eye_l' ? -1 : 1 } };
      mesh.material = this.own(createBead(u));
      mesh.rotation.set(pitch * DEG, yaw * DEG, 0, 'YXZ');
      this.wear(mesh);
      this.eyes.push({ mesh, u, at: mesh.position.clone() });
    }
    const sewn = this.own(createInkMaterial({ light: ['#B49A7E', '#A98E71'], dark: ['#77604B', '#77604B'], from: 0.5, to: 0, soft: 0.7, edge: 0 }));
    for (const n of ['stitch_l', 'stitch_r']) get(n).material = sewn;
    const nose = get('nose');
    nose.material = this.own(createInkMaterial({ light: ['#5A443A', '#4A372E'], dark: ['#1D1410', '#1A120E'], night: true, from: 1.25, to: 0.62, soft: 0.9, gloss: 0.7, edge: 0.15 }));
    this.wear(nose);
    const hair = get('whiskers');
    hair.material = this.own(createInkMaterial({ light: ['#9A8B78', '#7C6D5C'], dark: ['#7E705F', '#6A5C4D'], edge: 0 }));
    this.wear(hair);
    const dark = { light: ['#5A4034', '#54392D'], dark: ['#2A1B14', '#2A1B14'] } satisfies { light: [string, string]; dark: [string, string] };
    this.mouth = this.thread(44, 0.0056, dark);
    this.lip = this.thread(8, 0.0046, dark);
    this.brows = [-1, 1].map(() => this.thread(12, 0.0066, { light: ['#A98E72', '#A5886B'], dark: ['#6B5442', '#70563F'] }));
    this.o = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), this.own(createInkMaterial({ light: ['#4A2E27', '#4A2E27'], dark: ['#1C0F0C', '#1C0F0C'], night: true, from: 1.3, to: 0.7, soft: 0.6, edge: 0 })));
    this.head.add(this.o);
    this.rest();
    this.step(0, 0);
  }

  private own(m: THREE.ShaderMaterial) {
    this.made.push(m);
    if (m.uniforms.uAppear) this.solids.push(m.uniforms.uAppear as { value: number });
    return m;
  }

  private thread(n: number, r: number, c: { light: [string, string]; dark: [string, string] }) {
    const t = new Thread(n, r, c);
    this.own(t.material);
    this.head.add(t.mesh);
    return t;
  }

  /** put something on its head; it is where it is in the body's own frame */
  wear(o: THREE.Object3D) {
    this.head.add(o);
    o.position.sub(NECK);
  }

  /** the surface of its face in front of a point (m, the body's frame) */
  at(x: number, y: number, out = new THREE.Vector3()) {
    const { z, nx, ny, lo, hi, x: w } = this.map;
    const u = Math.max(0, Math.min(nx - 1.001, ((x + w) / (2 * w)) * (nx - 1)));
    const v = Math.max(0, Math.min(ny - 1.001, ((y - lo) / (hi - lo)) * (ny - 1)));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const [a, b] = [u - i, v - j];
    const g = (p: number, q: number) => z[q * nx + p];
    return out.set(x, y, (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b);
  }

  // --- what it does ----------------------------------------------------------

  /** `quick`: at once, for a still picture */
  feels(mood: MoodName, quick = false) {
    this.mood = mood;
    const m: Mood = MOODS[mood];
    for (const k of KEYS) {
      this.face[k].target = m[k] ?? FACE[k];
      if (quick) this.face[k].snap(this.face[k].target);
    }
    this.feel.lean = m.lean ?? 0;
    this.feel.tilt = m.tilt ?? 0;
    this.feel.nod = m.nod ?? 0;
    this.aim();
    if (quick) for (const s of [this.turn, this.nod, this.tilt, this.lean]) s.snap(s.target);
  }

  /** look that way (rad): to its left, and down */
  look(turn: number, nod = 0) {
    this.gaze.turn = turn;
    this.gaze.nod = nod;
    this.aim();
  }

  /** or at a point in the group's own frame */
  lookAt(p: THREE.Vector3, k = 1) {
    A.copy(p).sub(this.head.position);
    A.y -= 0.2;
    this.look(k * Math.atan2(A.x, A.z), k * -Math.atan2(A.y, Math.hypot(A.x, A.z)));
  }

  private aim() {
    this.turn.target = this.gaze.turn;
    this.nod.target = this.gaze.nod + this.feel.nod;
    this.tilt.target = this.feel.tilt;
    this.lean.target = this.feel.lean;
  }

  blink() {
    if (this.blinking >= 1) this.blinking = 0;
  }

  /** a small jump for joy */
  bounce(k = 1) {
    this.tall.velocity += 1.5 * k;
  }

  /** everything calm, looking straight ahead */
  rest() {
    this.gaze.turn = this.gaze.nod = 0;
    this.feels('rest', true);
    for (const s of [this.sway, this.twist, this.tall, ...this.arms.l, ...this.arms.r]) s.snap(0);
    this.blinking = 1;
    this.shut = 0;
  }

  /** its eyelids; `live`: it may blink by itself */
  lids(dt: number, t: number, live: boolean) {
    this.nextBlink -= dt;
    if (this.nextBlink < 0 && live) {
      if (this.face.arch.value < 0.3) this.blink();
      // now and then twice
      this.nextBlink = Math.sin(t * 5.1) > 0.72 ? 0.32 : 3.2 + 3.4 * Math.abs(Math.sin(t * 7.3));
    }
    if (this.blinking < 1) {
      this.blinking = Math.min(1, this.blinking + dt / 0.17);
      this.shut = Math.sin(Math.PI * this.blinking) ** 0.8;
    }
  }

  /** `t`: the scene's own time, for its breath */
  step(dt: number, t: number) {
    for (const s of [this.turn, this.nod, this.tilt, this.lean, this.sway, this.twist, this.tall, ...this.arms.l, ...this.arms.r]) s.step(dt);
    for (const k of KEYS) this.face[k].step(dt);
    const breath = Math.sin(t * 1.55);
    const tall = this.tall.value + 0.004 * breath;
    this.u.uHead.value.set(this.turn.value, this.nod.value, this.tilt.value, 0.005 * breath);
    this.u.uTrunk.value.set(this.lean.value, this.sway.value, tall, this.twist.value);
    this.u.uBlush.value = this.face.blush.value;
    this.head.position.copy(NECK);
    this.head.quaternion.identity();
    this.carry(this.head, 1);
    this.head.quaternion.multiply(Q.setFromEuler(E.set(this.nod.value, this.turn.value, this.tilt.value, 'YXZ')));
    this.head.scale.set(1 / Math.sqrt(1 + tall), 1 + tall, 1 / Math.sqrt(1 + tall));
    for (const [m, arm, side] of [
      [this.left, this.arms.l, -1],
      [this.right, this.arms.r, 1],
    ] as const) {
      m.position.copy(m.userData.at as THREE.Vector3);
      m.rotation.set(-arm[0].value, 0, side * arm[1].value + 0.02 * side * breath);
      this.carry(m);
    }
    this.draw();
  }

  /** move something with the trunk: `o` is where it would be at rest; `k` how much of the lean it gets (nothing: by its height) */
  private carry(o: THREE.Object3D, k?: number) {
    const p = o.position;
    const t = k ?? THREE.MathUtils.smoothstep(p.y, FOOT, CHEST);
    M.makeRotationFromEuler(E.set(this.lean.value * t, this.twist.value * t, this.sway.value * t, 'YXZ'));
    p.sub(HIP).applyMatrix4(M).add(HIP);
    const tall = 1 + this.tall.value;
    p.set(p.x / Math.sqrt(tall), p.y * tall, p.z / Math.sqrt(tall));
    o.quaternion.premultiply(Q.setFromRotationMatrix(M));
  }

  /** the face as its numbers say */
  private draw() {
    const v = Object.fromEntries(KEYS.map((k) => [k, this.face[k].value])) as unknown as Face;
    const open = Math.max(0, v.open * (1 - this.shut));
    for (const e of this.eyes) {
      e.u.uOpen.value = open;
      e.u.uArch.value = v.arch;
      e.u.uLid.value = v.lid;
      e.u.uSlope.value = v.slope;
      const big = 1 + 0.12 * Math.max(0, v.open - 1);
      e.mesh.scale.setScalar(big);
    }
    // the mouth hangs from the nose by a stitch, and turns up at both ends
    const y0 = 0.5905 - 0.004 * v.oh;
    const half = 0.066 * v.wide;
    const up = 0.034 * v.smile;
    const peak = 0.0075 * Math.min(1, Math.max(0, v.smile + 0.4));
    const away = 1 - v.oh;
    this.mouth.mesh.visible = this.lip.mesh.visible = away > 0.12;
    if (away > 0.12) {
      this.mouth.set((s, p) => {
        const x = half * (s + 0.1 * v.skew) * away;
        const lift = up * (1 + v.skew * s) * s * s;
        return this.lay(x, y0 + lift * away + peak * Math.exp(-((s / 0.2) ** 2)), p);
      });
      this.lip.set((s, p) => this.lay(0, y0 + peak + (0.0285 - peak) * (s * 0.5 + 0.5), p));
    }
    this.o.visible = v.oh > 0.05;
    this.at(0, y0 + 0.004, A).sub(NECK);
    this.o.position.copy(A);
    this.o.scale.set(0.0175 * v.oh, 0.021 * v.oh, 0.006);
    this.brows.forEach((b, i) => {
      const side = i ? 1 : -1;
      const y = 0.7665 + 0.016 * v.brow;
      b.set((s, p) => this.lay(side * (0.137 + 0.034 * s), y + 0.0085 * (1 - s * s) * (1 - 0.7 * Math.max(0, v.frown)) + 0.0165 * v.frown * s, p));
    });
  }

  /** a point of a thread: on the wool, in the head's frame */
  private lay(x: number, y: number, out: THREE.Vector3) {
    return this.at(x, y, out).sub(NECK);
  }

  /** where a point of its body is now (`rest`: in the group's frame) */
  place(rest: THREE.Vector3, out = new THREE.Vector3()) {
    out.copy(rest).sub(NECK);
    return this.head.localToWorld(out);
  }

  /** all of it gathers (1) out of nothing (0) */
  assemble(k: number) {
    for (const u of this.solids) u.value = k;
  }

  /** what it is on: `at` (its place and turn on the plate) */
  shadows(pen: ShadowPen, x: number, z: number, yaw: number, size: number, k = 1) {
    const put = (px: number, pz: number, rx: number, rz: number, a: number, s: number) => {
      const c = Math.cos(yaw);
      const d = Math.sin(yaw);
      pen(x + size * (c * px + d * pz), z + size * (-d * px + c * pz), rx * size, rz * size, yaw + a, s * k);
    };
    put(0, -0.02, 0.36, 0.34, 0, 0.95);
    put(-0.1, -0.46, 0.25, 0.15, 0.5, 0.75);
  }

  dispose() {
    for (const m of this.made) m.dispose();
    for (const t of [this.mouth, this.lip, ...this.brows]) t.dispose();
    this.o.geometry.dispose();
  }
}
