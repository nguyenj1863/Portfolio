import { easeOut, smooth } from './motion.ts';

/**
 * Off the Clock: three things take turns on the plate, and there is only ever
 * one of them. The one that was there turns away and goes back into the dots
 * it is drawn with; the one that was asked for gathers out of its own and
 * comes round to the front.
 *
 * Only numbers (rad, s), so that a test can see that whatever is asked for,
 * and whenever, nothing jumps and the last wish counts.
 */

export const KINDS = ['music', 'food', 'making'] as const;
export type Kind = (typeof KINDS)[number];

/** how large each of them stands on the plate, where its own middle is (so that it can be turned), and how much further from above it is seen (degrees) */
export const STANDS: Record<Kind, { size: number; x: number; z: number; raised: number }> = {
  music: { size: 0.9, x: -0.127, z: 0, raised: 3 },
  food: { size: 1.1, x: 0, z: 0, raised: 10.5 },
  making: { size: 0.9, x: 0.03, z: -0.02, raised: 2 },
};

/** how long one takes to go and one to come (s), how little is left of the last one when the next one begins, and how far they turn */
export const GOES = 0.32;
export const COMES = 0.6;
export const LEFT = 0.45;
export const TURN = 0.34;

export class Turns {
  /** the one that is asked for */
  front: Kind;
  /** how much of each there is, in time (0..1), and which way it is turned while it isn't all there */
  private readonly at: Record<Kind, { k: number; side: 1 | -1 }>;

  constructor(front: Kind = 'music') {
    this.front = front;
    this.at = Object.fromEntries(KINDS.map((kind) => [kind, { k: kind === front ? 1 : 0, side: 1 }])) as typeof this.at;
  }

  /** the one that was asked for is there, and nobody else */
  get still() {
    return KINDS.every((kind) => this.at[kind].k === (kind === this.front ? 1 : 0));
  }

  show(kind: Kind) {
    this.front = kind;
  }

  /** the same, at once */
  set(kind: Kind) {
    this.front = kind;
    for (const other of KINDS) Object.assign(this.at[other], { k: other === kind ? 1 : 0, side: 1 });
  }

  step(dt: number) {
    const others = Math.max(...KINDS.map((kind) => (kind === this.front ? 0 : this.at[kind].k)));
    for (const kind of KINDS) {
      const a = this.at[kind];
      if (kind === this.front) {
        if (a.k > 0 || others <= LEFT) a.k = Math.min(1, a.k + dt / COMES);
      } else if (a.k > 0) {
        // it goes the way it was going to turn, not the way it came
        if (a.k === 1) a.side = -1;
        a.k = Math.max(0, a.k - dt / GOES);
        if (!a.k) a.side = 1;
      }
    }
  }

  /** how much of this one is to be seen (0..1), and how far it is turned away (rad) */
  shown = (kind: Kind) => smooth(this.at[kind].k);
  turned = (kind: Kind) => this.at[kind].side * TURN * (1 - easeOut(this.at[kind].k));
}
