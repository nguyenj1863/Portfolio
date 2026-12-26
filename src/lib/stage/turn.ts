/**
 * The visitor's hand on the turntable. A sideways drag turns the sculpture as
 * far as they like, an up-and-down one tips the view within limits; let go
 * and it runs on, slows down and stays: the side somebody has chosen to look
 * at is theirs until they leave the entry. Taking hold of it again at any
 * moment stops whatever it was doing.
 *
 * Pure and framework-free (tested in tests/turn.test.mjs).
 */

/** degrees the view may tip down and up from where it rests */
const LOW = -9;
const HIGH = 40;
/** how quickly a spin dies down, and a tipping (1/s) */
const DRAG = 1.55;
const TIP_DRAG = 5;
/** rad/s a flick can reach, and degrees/s */
const FASTEST = 11;
const TIP_FASTEST = 120;
/** slower than this it stands (rad/s, degrees/s) */
const STILL = 2e-3;

/** past its limits the view follows the hand less and less, and never more than `GIVE` degrees */
const GIVE = 9;
const within = (x: number, most: number) => Math.max(-most, Math.min(most, x));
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
  /** where the hand has pulled the view to, limits aside */
  private pull = 0;

  hold() {
    this.held = true;
    this.pull = this.tip;
    this.v = this.tipV = 0;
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
    this.v = within(v, FASTEST);
    this.tipV = within(tipV, TIP_FASTEST);
  }

  /** a push without holding it (the plain controls) */
  push(v: number) {
    this.v = within(this.v + v, FASTEST);
  }

  /** its front to the viewer, at once (nobody sees it) */
  snap() {
    this.yaw = this.v = this.tip = this.tipV = this.pull = 0;
    this.held = false;
  }

  update(dt: number) {
    if (dt <= 0 || this.held) return;
    const k = Math.exp(-DRAG * dt);
    this.yaw += (this.v * (1 - k)) / DRAG;
    this.v = Math.abs(this.v * k) < STILL ? 0 : this.v * k;
    const kt = Math.exp(-TIP_DRAG * dt);
    this.tip += (this.tipV * (1 - kt)) / TIP_DRAG;
    this.tipV = Math.abs(this.tipV * kt) < STILL ? 0 : this.tipV * kt;
    // back inside its limits
    const lim = Math.max(LOW, Math.min(HIGH, this.tip));
    if (lim !== this.tip) this.tip += (lim - this.tip) * Math.min(1, dt * 9);
  }
}
