/**
 * The visitor's hand on the turntable. A sideways drag turns the sculpture as
 * far as they like, an up-and-down one tips the view within limits; let go
 * and it runs on, slows down, rests a while and then comes gently back to the
 * front. Taking hold of it again at any moment stops whatever it was doing.
 *
 * Pure and framework-free (tested in tests/turn.test.mjs).
 */

/** degrees the view may tip down and up from where it rests */
const LOW = -9;
const HIGH = 40;
/** how quickly a spin dies down (1/s) */
const DRAG = 1.55;
/** rad/s a flick can reach */
const FASTEST = 11;
/** seconds it stays where the visitor left it */
export const REST = 2.4;
/** the way home: Hz, critically damped */
const HOME = 0.46;

const TAU = Math.PI * 2;

/** past its limits the view follows the hand less and less, and never more than `GIVE` degrees */
const GIVE = 9;
const band = (x: number) => {
  const lim = Math.max(LOW, Math.min(HIGH, x));
  const over = x - lim;
  return lim + Math.sign(over) * GIVE * (1 - Math.exp(-Math.abs(over) / 24));
};

export class Turn {
  /** rad, unbounded; and its speed */
  yaw = 0;
  v = 0;
  /** degrees added to the camera's elevation, and their speed */
  tip = 0;
  tipV = 0;
  held = false;
  /** 0..1, eased: a hand is on it (for the dial) */
  touch = 0;
  private idle = 0;
  private home: number | null = null;
  /** where the hand has pulled the view to, limits aside */
  private pull = 0;

  hold() {
    this.held = true;
    this.pull = this.tip;
    this.home = null;
    this.v = this.tipV = 0;
    this.idle = 0;
  }

  /** the hand moved: rad and degrees */
  move(dYaw: number, dTip: number) {
    this.yaw += dYaw;
    this.pull += dTip;
    this.tip = band(this.pull);
  }

  /** let go at these speeds (rad/s, deg/s) */
  release(v: number, tipV = 0) {
    this.held = false;
    this.idle = 0;
    this.v = Math.max(-FASTEST, Math.min(FASTEST, v));
    this.tipV = Math.max(-120, Math.min(120, tipV));
  }

  /** a push without holding it (keys, a click on the dial) */
  push(v: number) {
    this.home = null;
    this.idle = 0;
    this.v = Math.max(-FASTEST, Math.min(FASTEST, this.v + v));
  }

  /** a little way out and straight back, as if somebody had brushed against it */
  nudge(v: number) {
    if (!this.resting) return;
    this.push(v);
    // nobody has set it down there: it doesn't stay
    this.idle = REST - 0.25;
  }

  /** go to the front now, from wherever it is */
  recall() {
    if (this.held) return;
    this.goHome();
  }

  snap() {
    this.yaw = this.v = this.tip = this.tipV = this.idle = this.touch = 0;
    this.held = false;
    this.home = null;
  }

  private goHome() {
    // the nearest front in the direction it is already going
    this.home = Math.round((this.yaw + this.v * 0.35) / TAU) * TAU;
  }

  get resting() {
    return !this.held && this.yaw === 0 && this.v === 0 && this.tip === 0;
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.touch += ((this.held ? 1 : 0) - this.touch) * Math.min(1, dt * 10);
    if (this.held) return;
    if (this.home !== null) {
      // exact critically damped springs: the same at any frame rate
      const w = TAU * HOME;
      const e = Math.exp(-w * dt);
      const y = this.yaw - this.home;
      const c = this.v + w * y;
      this.yaw = this.home + (y + c * dt) * e;
      this.v = (this.v - w * c * dt) * e;
      const ct = this.tipV + w * this.tip;
      const tip = (this.tip + ct * dt) * e;
      this.tipV = (this.tipV - w * ct * dt) * e;
      this.tip = tip;
      if (Math.abs(this.yaw - this.home) < 5e-4 && Math.abs(this.v) < 2e-3 && Math.abs(this.tip) < 0.02) {
        this.yaw = this.v = this.tip = this.tipV = 0;
        this.home = null;
        this.idle = 0;
      }
      return;
    }
    if (this.resting) return;
    const k = Math.exp(-DRAG * dt);
    this.yaw += (this.v * (1 - k)) / DRAG;
    this.v *= k;
    const kt = Math.exp(-5 * dt);
    this.tip += (this.tipV * (1 - kt)) / 5;
    this.tipV *= kt;
    // back inside its limits
    const lim = Math.max(LOW, Math.min(HIGH, this.tip));
    if (lim !== this.tip) this.tip += (lim - this.tip) * Math.min(1, dt * 9);
    if (Math.abs(this.v) < 0.22) this.idle += dt;
    if (this.idle > REST) this.goHome();
  }
}
