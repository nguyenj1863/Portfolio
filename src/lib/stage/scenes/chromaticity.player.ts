import { clamp01, easeOut, smooth, win } from './motion.ts';

/**
 * The player, the way the game's camera sees one: seventeen points on a body
 * (those of MoveNet, the model the game uses) and the lines between them. The
 * figure on the platform is bent out of wire through exactly these.
 *
 * In its own frame it looks along +z, its left hand is on the side of +x, and
 * y = 0 is what it stands on (m).
 */
export const POINTS = [
  'nose', 'eye_l', 'eye_r', 'ear_l', 'ear_r',
  'shoulder_l', 'shoulder_r', 'elbow_l', 'elbow_r', 'wrist_l', 'wrist_r',
  'hip_l', 'hip_r', 'knee_l', 'knee_r', 'ankle_l', 'ankle_r',
] as const;
export type Point = (typeof POINTS)[number];
export const P = Object.fromEntries(POINTS.map((n, i) => [n, i])) as Record<Point, number>;

export const BONES: readonly (readonly [Point, Point])[] = [
  ['shoulder_l', 'shoulder_r'], ['hip_l', 'hip_r'], ['shoulder_l', 'hip_l'], ['shoulder_r', 'hip_r'],
  ['shoulder_l', 'elbow_l'], ['elbow_l', 'wrist_l'], ['shoulder_r', 'elbow_r'], ['elbow_r', 'wrist_r'],
  ['hip_l', 'knee_l'], ['knee_l', 'ankle_l'], ['hip_r', 'knee_r'], ['knee_r', 'ankle_r'],
];

/** how long things are (m) */
export const LIMB = { thigh: 0.128, shin: 0.128, upper: 0.086, fore: 0.08, torso: 0.156, neck: 0.066, head: 0.034 } as const;
const HIPS = 0.036;
const SHOULDERS = 0.057;
/** the point of an ankle lies this high when it stands */
export const SOLE = 0.012;

/** a jump: down, up, and down again (s), and how high (m) */
export const LEAVES = 0.24;
const AIR = 0.5;
export const LANDS = LEAVES + AIR;
export const RECOVERS = LANDS + 0.42;
export const HEIGHT = 0.125;

export type Doing = 'stand' | 'jog' | 'jump';

type Vec = [number, number, number];

export class Player {
  doing: Doing = 'stand';
  /** since the jump began (s) */
  t = 0;
  /** 0..1: how much it jogs, and the phase of its steps */
  private pace = 0;
  private stride = 0;
  /** where the seventeen points are */
  readonly at = new Float32Array(POINTS.length * 3);

  constructor() {
    this.pose(0);
  }

  jump() {
    if (this.doing === 'jump') return false;
    this.doing = 'jump';
    this.t = 0;
    return true;
  }

  /** its feet are off the ground */
  get up() {
    return this.doing === 'jump' && this.t > LEAVES && this.t < LANDS;
  }

  /** `runs`: whoever is in the game is running; `now`: for breathing */
  step(dt: number, runs: boolean, now = 0) {
    if (this.doing === 'jump') {
      this.t += dt;
      if (this.t >= RECOVERS) this.doing = 'stand';
    }
    const jogs = runs && (this.doing !== 'jump' || this.t > LANDS + 0.08);
    this.pace += ((jogs ? 1 : 0) - this.pace) * (1 - Math.exp(-dt * 7));
    if (this.pace < 0.004 && !jogs) this.pace = this.stride = 0;
    this.stride += dt * 9.4 * (jogs || this.pace > 0.02 ? 1 : 0);
    this.pose(now);
  }

  private pose(now: number) {
    const t = this.doing === 'jump' ? this.t : 9;
    const air = win(t, LEAVES, LANDS);
    const lift = t < 9 ? HEIGHT * 4 * air * (1 - air) : 0;
    // down before it goes up, and down again to catch itself
    const bend = t >= 9 ? 0 : t < LEAVES ? (t < LEAVES * 0.62 ? easeOut(t / (LEAVES * 0.62)) : 1 - 1.12 * smooth(win(t, LEAVES * 0.62, LEAVES))) : t < LANDS ? -0.12 * (1 - air) : 0.72 * Math.sin(Math.PI * Math.pow(win(t, LANDS, RECOVERS), 0.55));
    // the legs are drawn up on the way
    const tuck = t < 9 ? Math.sin(Math.PI * air) : 0;
    const jog = this.pace;
    const s = this.stride;
    const breath = Math.sin(now * 1.7) * 0.0016 * (1 - jog);

    const lean = 0.05 + 0.1 * jog + 0.62 * Math.max(0, bend) + 0.16 * tuck;
    const hip: Vec = [0, SOLE + (LIMB.thigh + LIMB.shin) * 0.972 - 0.072 * bend + lift + breath + jog * (0.006 * Math.abs(Math.sin(s)) - 0.006), -0.05 * Math.max(0, bend)];
    const chest: Vec = [0, hip[1] + LIMB.torso * Math.cos(lean), hip[2] + LIMB.torso * Math.sin(lean)];
    const nod = lean * 0.45;
    const head: Vec = [0, chest[1] + LIMB.neck * Math.cos(nod), chest[2] + LIMB.neck * Math.sin(nod) + 0.006];
    const twist = Math.sin(s) * 0.1 * jog;

    const put = (n: Point, v: Vec) => this.at.set(v, P[n] * 3);
    const r = LIMB.head;
    put('nose', [0, head[1] - r * 0.1, head[2] + r]);
    for (const [side, q] of [['l', 1], ['r', -1]] as const) {
      put(`eye_${side}`, [q * r * 0.4, head[1] + r * 0.22, head[2] + r * 0.88]);
      put(`ear_${side}`, [q * r * 0.98, head[1] + r * 0.06, head[2] - r * 0.1]);
      const h: Vec = [q * HIPS, hip[1], hip[2] - q * twist * 0.12];
      const c: Vec = [q * SHOULDERS * Math.cos(twist), chest[1] + (q < 0 ? 0.004 : 0), chest[2] + q * twist * SHOULDERS * 2.2];
      put(`hip_${side}`, h);
      put(`shoulder_${side}`, c);
      // the foot: on the ground, coming up in a run, or hanging under the hips
      const phase = s + (q > 0 ? 0 : Math.PI);
      const step = Math.max(0, Math.sin(phase)) * jog;
      const foot: Vec = [q * (HIPS + 0.004), SOLE + lift + 0.05 * step + 0.045 * tuck, q * 0.014 * (1 - jog) - 0.012 * step - 0.052 * tuck];
      this.limb(`knee_${side}`, `ankle_${side}`, h, foot, LIMB.thigh, LIMB.shin, q * 0.06, -1);
      // the right hand aims at the screen all the while; the left one swings
      const swing = Math.sin(phase + Math.PI) * jog;
      const back = Math.max(0, bend);
      const hand: Vec =
        q < 0
          ? [c[0] + 0.012, c[1] - 0.004 + 0.02 * tuck - 0.018 * back, c[2] + 0.152 - 0.01 * back]
          : [c[0] + 0.022, c[1] - 0.146 + jog * 0.07 + 0.16 * tuck + 0.02 * back, c[2] + 0.034 + jog * (0.045 + 0.05 * swing) + 0.08 * tuck - 0.115 * back];
      this.limb(`elbow_${side}`, `wrist_${side}`, c, hand, LIMB.upper, LIMB.fore, q * 0.4, 1);
    }
  }

  /**
   * A joint between two bones that reach from a to b (or as far toward it as they can). It bends as a body does:
   * an elbow (1) to the back of the arm, a knee (-1) to the front of the leg, and a little `out` to its side.
   */
  private limb(joint: Point, end: Point, a: Vec, b: Vec, l1: number, l2: number, out: number, bends: 1 | -1) {
    const d: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const far = Math.max(1e-6, Math.hypot(...d));
    const reach = Math.min(far, (l1 + l2) * 0.999);
    const u = d.map((x) => x / far) as Vec;
    const x = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
    const y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const way: Vec = [out, -bends * u[2], bends * u[1]];
    const k = way[0] * u[0] + way[1] * u[1] + way[2] * u[2];
    const w = [way[0] - u[0] * k, way[1] - u[1] * k, way[2] - u[2] * k] as Vec;
    const len = Math.max(1e-6, Math.hypot(...w));
    this.at.set([a[0] + u[0] * x + (w[0] / len) * y, a[1] + u[1] * x + (w[1] / len) * y, a[2] + u[2] * x + (w[2] / len) * y], P[joint] * 3);
    this.at.set([a[0] + u[0] * reach, a[1] + u[1] * reach, a[2] + u[2] * reach], P[end] * 3);
  }

  /** how sure the camera is that this is a jump, 0..1: it looks at the hips */
  get seen() {
    if (this.doing !== 'jump') return 0;
    return clamp01((this.t - LEAVES * 0.9) / 0.08) * (1 - smooth(win(this.t, LANDS, RECOVERS)));
  }
}
