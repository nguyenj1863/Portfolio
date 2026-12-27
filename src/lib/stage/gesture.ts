/**
 * What the visitor's hand means: a nudge or a step.
 *
 * Wheel events add up to a pull. A little of it only leans the row of stops
 * (see travel.ts), and lets it go again when the hand stops; enough of it is a
 * deliberate step to the next stop. One notch of an ordinary mouse wheel is
 * enough, and so is one swipe of a trackpad, however long its momentum keeps
 * sending events. A roll of several notches is still one step.
 *
 * After a step the gesture is "locked" until one of these happens:
 * - quiet: no wheel event for `quiet` ms (the hand has lifted, momentum ended);
 * - reversal: the direction changes, so a visitor can turn round at once;
 * - a fresh push: inertial scrolling only ever decays, so once the flow of
 *   events has fallen well below its peak, a clear rise out of that trough
 *   must be a new swipe. (The rising start of the same swipe sets new peaks
 *   instead, so it never looks fresh.)
 * There is no fixed lockout beyond `minGap`, a few frames that only stop a
 * single physical notch from counting twice.
 *
 * The flow is pixels per ms over the last few events, never a single event's
 * size: a browser that misses a frame hands over two or three events as one
 * big one, and in the tail of a swipe that would look like a new push.
 *
 * Pure and framework-free (tested in tests/gesture.test.mjs).
 */

/** what one notch of a wheel counts for (px), and what a step takes */
const NOTCH = 100;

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

/** how a new swipe is told from the momentum of the last one */
const FLOW = {
  /** ms over which the flow is averaged */
  smooth: 48,
  /** it must have fallen to this share of its peak ... */
  fallen: 0.6,
  /** ... and then climb by this factor: little if it had nearly died away, a lot if it had only dipped (fingers don't move evenly) */
  rise: [1.3, 3],
  /** the share of the peak at which the first factor is enough */
  deep: 0.2,
  /** the least it must climb, in px/ms */
  least: 0.085,
  /** an event must also be bigger than the smallest one of the tail */
  over: 1.2,
  /** events that never get smaller than this come from the notches of a wheel, which has no momentum */
  notch: 45,
};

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
  /** px per ms, averaged over the last few events; its highest since the step, and its lowest since that */
  private flow = 0;
  private peak = 0;
  private trough = 0;
  /** the smallest event since the peak */
  private small = 0;
  /** what has come in since the flow began to climb out of its trough */
  private climb = 0;
  private acc = 0;
  private firedAt = -Infinity;

  constructor(o: GestureOptions = {}) {
    this.threshold = o.threshold ?? NOTCH;
    this.quiet = o.quiet ?? 240;
    this.minGap = o.minGap ?? 120;
    this.linger = o.linger ?? 140;
    this.fade = o.fade ?? 260;
    this.release = o.release ?? 90;
  }

  /**
   * Feed one wheel event (dy in pixels, positive = down; t in ms). Returns +1
   * or -1 when a step fires, else 0. `blocked`: how long the page itself was
   * too busy to listen before this event; silence then means nothing.
   */
  push(dy: number, t: number, blocked = 0): number {
    const abs = Math.abs(dy);
    const dir = Math.sign(dy);
    const gap = t - this.lastT;
    const silence = gap - blocked;
    this.lastT = t;
    if (dir === 0) return 0;
    // the event stands for everything since the last one: spread over that time, it doesn't matter how many were merged into it
    const span = Math.min(2000, Math.max(1, gap));
    const keep = Math.exp(-span / FLOW.smooth);
    this.flow = this.flow * keep + (abs / span) * (1 - keep);
    if (this.locked) {
      const again = silence <= this.quiet && this.lockDir === dir;
      if (again && !this.fresh(abs)) return 0;
      if (!again && silence <= this.quiet && this.lockDir === 0) return 0;
      this.locked = false;
      // the first events of a new swipe still looked like the old one's tail: they count
      this.acc = again ? dir * this.climb : 0;
    }
    if (Math.sign(this.acc) !== dir) this.acc = 0;
    // a pause between two notches forgets some of the first
    else if (silence > this.linger) this.acc *= Math.exp(-(silence - this.linger) / this.fade);
    this.acc += dy;
    if (Math.abs(this.acc) >= this.threshold && t - this.firedAt >= this.minGap) {
      this.locked = true;
      this.lockDir = dir;
      this.peak = this.trough = this.flow;
      this.small = abs;
      this.climb = 0;
      this.acc = 0;
      this.firedAt = t;
      return dir;
    }
    return 0;
  }

  /** more of the same direction after a step: the rest of that swipe (false) or a new one (true)? */
  private fresh(abs: number) {
    if (this.flow >= this.peak) {
      this.peak = this.trough = this.flow;
      this.small = abs;
      this.climb = 0;
      return false;
    }
    this.small = Math.min(this.small, abs);
    if (this.flow <= this.trough * 1.12 + 0.02) {
      this.trough = Math.min(this.trough, this.flow);
      this.climb = 0;
      return false;
    }
    const left = this.trough / this.peak;
    const dip = Math.min(1, Math.max(0, (left - FLOW.deep) / (FLOW.fallen - FLOW.deep)));
    const rise = FLOW.rise[0] + (FLOW.rise[1] - FLOW.rise[0]) * dip;
    if (left <= FLOW.fallen && this.small < FLOW.notch && abs >= this.small * FLOW.over && this.flow >= Math.max(this.trough * rise, this.trough + FLOW.least)) return true;
    this.climb += abs;
    return false;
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
}

/**
 * Wheel delta in pixels, whatever unit the browser reports. How many pixels a
 * notch is depends on the browser, its zoom and the system's display scale, so
 * a whole notch is told by the old `wheelDeltaY`, 120 a notch wherever it is,
 * and never counts for less than one. (Some drivers say 120 for the lightest
 * touch as well: that is no notch.)
 */
export function wheelPixels(e: { deltaY: number; deltaMode: number; wheelDeltaY?: number }, pageHeight: number) {
  const px = e.deltaMode === 1 ? e.deltaY * 34 : e.deltaMode === 2 ? e.deltaY * pageHeight : e.deltaY;
  const notches = Math.abs(e.wheelDeltaY ?? 0) / 120;
  return notches >= 1 && Number.isInteger(notches) && Math.abs(px) >= 30 * notches ? Math.sign(px) * Math.max(Math.abs(px), NOTCH * notches) : px;
}

/** less than this left to scroll is nothing to a finger (px) */
const SPARE = { end: 8, top: 8 };

/** words whose box they fit in have nothing to scroll, whatever else sticks out of it */
const canScroll = (el: HTMLElement, d: number, finger: boolean) =>
  el.dataset.fits === undefined &&
  (d > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - (finger ? SPARE.end : 1) : el.scrollTop > (finger ? SPARE.top : 0));

/**
 * Whether the words under the hand can still scroll that way (+1 on, -1 back):
 * the list it is on, or the column that list stands in. Only when neither can
 * does a wheel, a key or a finger move the row.
 */
export const wordsScroll = (on: EventTarget | null, d: number, finger = false) => !!scroller(on, d, finger);

/** the box of those words that scrolls */
export function scroller(on: EventTarget | null, d: number, finger = false) {
  let el = (on as Element | null)?.closest?.<HTMLElement>('[data-scroll]') ?? null;
  while (el && !canScroll(el, d, finger)) el = el.parentElement?.closest<HTMLElement>('[data-scroll]') ?? null;
  return el;
}

/**
 * What a touch has turned out to be, from how far the finger has moved (px).
 *
 * Up and down turns the page, so it is recognised at once. A thumb moves in an
 * arc: many a swipe upward sets off sideways, and only shows after a while
 * where it is going. So sideways takes a longer and a clearer movement.
 */
const SIDEWAYS = { least: 18, ratio: 1.4, sure: 36 };
export type TouchKind = 'undecided' | 'vertical' | 'horizontal';
export function touchKind(dx: number, dy: number, slop = 9): TouchKind {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ay >= slop && ay >= ax * 0.9) return 'vertical';
  return ax >= SIDEWAYS.least && (ax >= ay * SIDEWAYS.ratio || ax >= SIDEWAYS.sure) ? 'horizontal' : 'undecided';
}

/** where a finger was, and when (ms) */
export interface Trace {
  t: number;
  x: number;
  y: number;
}
/** ms the speed of a release is measured over */
export const WINDOW = 80;

/** add a place to a finger's trail, and forget those that no longer count */
export function trace(trail: Trace[], t: number, x: number, y: number) {
  trail.push({ t, x, y });
  while (trail.length > 2 && t - trail[0].t > WINDOW) trail.shift();
}

/** its speed when it lifts at time t, px/ms: a hand that stopped before letting go throws nothing */
export function releaseSpeed(trail: readonly Trace[], t: number) {
  const from = trail.find((s) => t - s.t <= WINDOW);
  const last = trail[trail.length - 1];
  const ms = from ? last.t - from.t : 0;
  return ms > 4 ? { x: (last.x - from!.x) / ms, y: (last.y - from!.y) / ms } : { x: 0, y: 0 };
}

/** how far a slow swipe has to go: this share of the window's height, within limits (px) */
const REACH = { share: 0.08, least: 32, most: 64 };
/** a flick: this fast (px/ms) and at least this far (px) */
const FLICK = { v: 0.25, least: 24 };

/**
 * A finger that lifts after a vertical drag: +1 (up, the next stop), -1 (down,
 * the previous one) or 0 (let it spring back). `v` is its speed at the end in
 * px/ms; a quick flick needs less distance than a slow drag. `dx`: one that
 * ended up going across rather than along was not meant for the page.
 */
export function swipeStep(dy: number, v: number, height: number, dx = 0) {
  if (Math.abs(dy) < Math.abs(dx) * 0.8) return 0;
  const far = Math.abs(dy) > Math.min(REACH.most, Math.max(REACH.least, height * REACH.share));
  const flick = Math.abs(v) > FLICK.v && Math.sign(v) === Math.sign(dy) && Math.abs(dy) > FLICK.least;
  if (!far && !flick) return 0;
  // a finger that came back before it lifted has changed its mind
  if (Math.abs(v) > 0.25 && Math.sign(v) !== Math.sign(dy)) return 0;
  return dy < 0 ? 1 : -1;
}
