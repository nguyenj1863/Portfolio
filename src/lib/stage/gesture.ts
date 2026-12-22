/**
 * What the visitor's hand means: a nudge or a step.
 *
 * Wheel events add up to a pull. A little of it only leans the row of stops
 * (see travel.ts), and lets it go again when the hand stops; enough of it, or
 * enough of it quickly, is a deliberate step to the next stop. One notch of an
 * ordinary mouse wheel leans, two take the step; one swipe of a trackpad
 * takes exactly one step, however long its momentum keeps sending events.
 *
 * After a step the gesture is "locked" until one of these happens:
 * - quiet: no wheel event for `quiet` ms (the hand has lifted, momentum ended);
 * - reversal: the direction changes, so a visitor can turn round at once;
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
  /** pixels of travel that make a step */
  threshold?: number;
  /** ms of silence that ends a gesture */
  quiet?: number;
  /** ms that must pass between two steps */
  minGap?: number;
  /** ms after which a pull that stopped growing starts to be forgotten, and how fast it then fades */
  linger?: number;
  fade?: number;
  /** ms without a wheel event after which the row is let go */
  release?: number;
}

export class WheelGesture {
  private readonly threshold: number;
  private readonly quiet: number;
  private readonly minGap: number;
  private readonly linger: number;
  private readonly fade: number;
  private readonly release: number;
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
    this.threshold = o.threshold ?? 116;
    this.quiet = o.quiet ?? 180;
    this.minGap = o.minGap ?? 120;
    this.linger = o.linger ?? 140;
    this.fade = o.fade ?? 260;
    this.release = o.release ?? 110;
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
    if (Math.sign(this.acc) !== dir) this.acc = 0;
    // a pause between two notches forgets some of the first
    else if (gap > this.linger) this.acc *= Math.exp(-(gap - this.linger) / this.fade);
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

  /** how far the hand has pulled toward a step at time t: -1..1, 0 once it has let go */
  pull(t: number): number {
    if (this.locked || t - this.lastT > this.release) return 0;
    return Math.max(-1, Math.min(1, this.acc / this.threshold));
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
  return e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * pageHeight : e.deltaY;
}

/** what a touch has turned out to be, from how far (px) and how long (ms) the finger has moved */
export type TouchKind = 'undecided' | 'vertical' | 'horizontal';
export function touchKind(dx: number, dy: number, slop = 9): TouchKind {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < slop) return 'undecided';
  return ay >= ax * 0.9 ? 'vertical' : 'horizontal';
}

/**
 * A finger that lifts after a vertical drag: +1 (up, the next stop), -1 (down,
 * the previous one) or 0 (let it spring back). `v` is its speed at the end in
 * px/ms; a quick flick needs less distance than a slow drag.
 */
export function swipeStep(dy: number, v: number, height: number) {
  const far = Math.abs(dy) > height * 0.13;
  const flick = Math.abs(v) > 0.32 && Math.sign(v) === Math.sign(dy) && Math.abs(dy) > 22;
  if (!far && !flick) return 0;
  // a finger that came back before it lifted has changed its mind
  if (Math.abs(v) > 0.25 && Math.sign(v) !== Math.sign(dy)) return 0;
  return dy < 0 ? 1 : -1;
}
