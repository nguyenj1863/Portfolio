/**
 * Damped springs solved in closed form.
 *
 * `step(dt)` advances the exact analytic solution of a damped harmonic
 * oscillator, so the motion is identical at 30, 60 or 144 Hz and never
 * explodes on a long frame. Changing `target` at any moment keeps the current
 * value and velocity: animations are interruptible by construction and always
 * head for the latest intent.
 */
export interface SpringConfig {
  /** Natural frequency in Hz. Higher settles faster. */
  frequency: number;
  /** Damping ratio: 1 = critical (no overshoot), < 1 = bouncy. */
  damping: number;
}

export const SPRINGS = {
  /** Layout glide between home and interior pages. */
  layout: { frequency: 1.05, damping: 1 },
  /** Slightly softer follower for the lower half of the column. */
  layoutTrail: { frequency: 0.92, damping: 1 },
  /** Hover and press feedback. */
  ui: { frequency: 3.2, damping: 0.86 },
  /** Character secondary motion (lean, head turns). */
  body: { frequency: 1.6, damping: 0.72 },
  /** Eye / look-at targets. */
  gaze: { frequency: 2.6, damping: 0.92 },
  /** Point-cloud travel between anchors. */
  travel: { frequency: 1.15, damping: 0.95 },
} satisfies Record<string, SpringConfig>;

const EPS = 1e-4;

/** Advance (x, v) toward 0 by dt. Returns [x, v]. Allocation free via out. */
function solve(x0: number, v0: number, dt: number, f: number, zeta: number, out: Float64Array, i: number) {
  const w = 2 * Math.PI * f;
  if (zeta < 1) {
    const wd = w * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-zeta * w * dt);
    const c = Math.cos(wd * dt);
    const s = Math.sin(wd * dt);
    const b = (v0 + zeta * w * x0) / wd;
    out[i] = e * (x0 * c + b * s);
    // derivative of e^{-zw t}(x0 cos + b sin)
    out[i + 1] = e * (-zeta * w * (x0 * c + b * s) - x0 * wd * s + b * wd * c);
  } else if (zeta === 1) {
    const e = Math.exp(-w * dt);
    const c = v0 + w * x0;
    out[i] = (x0 + c * dt) * e;
    out[i + 1] = (v0 - w * c * dt) * e;
  } else {
    const r = Math.sqrt(zeta * zeta - 1);
    const r1 = -w * (zeta - r);
    const r2 = -w * (zeta + r);
    const c1 = (v0 - r2 * x0) / (r1 - r2);
    const c2 = x0 - c1;
    const e1 = Math.exp(r1 * dt);
    const e2 = Math.exp(r2 * dt);
    out[i] = c1 * e1 + c2 * e2;
    out[i + 1] = c1 * r1 * e1 + c2 * r2 * e2;
  }
}

const scratch = new Float64Array(2);

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  config: SpringConfig;

  constructor(value = 0, config: SpringConfig = SPRINGS.ui) {
    this.value = value;
    this.target = value;
    this.config = config;
  }

  /** Jump without animating (used for reduced motion and first layout). */
  snap(value: number) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  /** Add an impulse (px/s or units/s) for reactions. */
  kick(velocity: number) {
    this.velocity += velocity;
  }

  step(dt: number) {
    if (this.settled) {
      this.value = this.target;
      this.velocity = 0;
      return this.value;
    }
    solve(this.value - this.target, this.velocity, dt, this.config.frequency, this.config.damping, scratch, 0);
    this.value = this.target + scratch[0];
    this.velocity = scratch[1];
    return this.value;
  }

  get settled() {
    return Math.abs(this.value - this.target) < EPS && Math.abs(this.velocity) < EPS * 10;
  }
}

/** N springs sharing one config, stored flat (x, v pairs) to avoid allocation. */
export class SpringVec {
  readonly size: number;
  readonly state: Float64Array; // [x0, v0, x1, v1, ...] relative to target
  readonly target: Float64Array;
  config: SpringConfig;

  constructor(size: number, config: SpringConfig) {
    this.size = size;
    this.state = new Float64Array(size * 2);
    this.target = new Float64Array(size);
    this.config = config;
  }

  value(i: number) {
    return this.target[i] + this.state[i * 2];
  }

  velocity(i: number) {
    return this.state[i * 2 + 1];
  }

  /** Retarget component i, keeping its current value and velocity. */
  setTarget(i: number, t: number) {
    const v = this.value(i);
    this.target[i] = t;
    this.state[i * 2] = v - t;
  }

  snap(i: number, t: number) {
    this.target[i] = t;
    this.state[i * 2] = 0;
    this.state[i * 2 + 1] = 0;
  }

  step(dt: number) {
    const { frequency, damping } = this.config;
    for (let i = 0; i < this.size; i++) {
      const k = i * 2;
      if (Math.abs(this.state[k]) < EPS && Math.abs(this.state[k + 1]) < EPS * 10) {
        this.state[k] = 0;
        this.state[k + 1] = 0;
        continue;
      }
      solve(this.state[k], this.state[k + 1], dt, frequency, damping, this.state, k);
    }
  }

  get settled() {
    for (let i = 0; i < this.size * 2; i++) if (Math.abs(this.state[i]) > EPS * (i % 2 ? 10 : 1)) return false;
    return true;
  }
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach: rate in 1/s. */
export const damp = (current: number, target: number, rate: number, dt: number) =>
  target + (current - target) * Math.exp(-rate * dt);
