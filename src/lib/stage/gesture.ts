/**
 * Turns a stream of wheel events into deliberate steps: one swipe of a
 * trackpad or one spin of a wheel moves exactly one stop, however long its
 * momentum keeps sending events, while a new swipe is recognised at once.
 *
 * After a step fires, the gesture is "locked" until one of these happens:
 * - quiet: no wheel event for `quiet` ms (the hand has lifted, momentum ended);
 * - reversal: the direction changes;
 * - a fresh push: inertial scrolling only ever decays, so once the deltas
 *   have fallen well below their peak, a clear rise out of that trough must
 *   be a new swipe. (The rising start of the same swipe sets new peaks
 *   instead, so it never looks fresh.)
 * There is no fixed lockout beyond `minGap`, a few frames that only stop a
 * single physical notch from counting twice.
 *
 * Pure and framework-free (tested in tests/gesture.test.mjs).
 */

export interface GestureOptions {
  /** pixels of travel before a step fires */
  threshold?: number;
  /** ms of silence that ends a gesture */
  quiet?: number;
  /** ms that must pass between two steps */
  minGap?: number;
}

export class WheelGesture {
  private readonly threshold: number;
  private readonly quiet: number;
  private readonly minGap: number;
  private locked = false;
  /** direction of the step that locked; 0 = held, only quiet unlocks */
  private lockDir = 0;
  private lastT = -Infinity;
  private peak = 0;
  /** smallest delta since the peak */
  private trough = 0;
  private acc = 0;
  private firedAt = -Infinity;

  constructor(o: GestureOptions = {}) {
    this.threshold = o.threshold ?? 26;
    this.quiet = o.quiet ?? 180;
    this.minGap = o.minGap ?? 120;
  }

  /** feed one wheel event (dy in pixels, positive = down; t in ms). Returns +1 or -1 when a step fires, else 0. */
  push(dy: number, t: number): number {
    const abs = Math.abs(dy);
    const dir = Math.sign(dy);
    const gap = t - this.lastT;
    this.lastT = t;
    if (dir === 0) return 0;
    if (this.locked) {
      let fresh = gap > this.quiet;
      if (!fresh && this.lockDir !== 0) {
        if (dir !== this.lockDir) fresh = true;
        else {
          if (abs >= this.peak) {
            this.peak = abs;
            this.trough = abs;
          } else if (abs < this.trough) this.trough = abs;
          fresh = this.trough <= this.peak * 0.4 && abs >= Math.max(this.trough * 2.5, this.trough + 12);
        }
      }
      if (!fresh) return 0;
      this.locked = false;
      this.acc = 0;
    }
    if (gap > this.quiet || Math.sign(this.acc) !== dir) this.acc = 0;
    this.acc += dy;
    if (Math.abs(this.acc) >= this.threshold && t - this.firedAt >= this.minGap) {
      this.locked = true;
      this.lockDir = dir;
      this.peak = abs;
      this.trough = abs;
      this.acc = 0;
      this.firedAt = t;
      return dir;
    }
    return 0;
  }

  /**
   * Swallow whatever is still arriving (momentum from earlier) until the wheel
   * goes quiet. `t` is now, on the same clock as the events.
   */
  hold(t: number) {
    this.locked = true;
    this.lockDir = 0;
    this.lastT = t;
    this.acc = 0;
  }

  reset() {
    this.locked = false;
    this.acc = 0;
  }
}

/** wheel delta in pixels, whatever unit the browser reports */
export function wheelPixels(e: { deltaY: number; deltaMode: number }, pageHeight: number) {
  return e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * pageHeight : e.deltaY;
}

/** a vertical swipe on a touch screen: +1 (up, i.e. next), -1 (down, previous) or 0 */
export function swipeDirection(dx: number, dy: number, ms: number, minDistance = 48) {
  if (ms > 900) return 0;
  if (Math.abs(dy) < minDistance || Math.abs(dy) < Math.abs(dx) * 1.2) return 0;
  return dy < 0 ? 1 : -1;
}
