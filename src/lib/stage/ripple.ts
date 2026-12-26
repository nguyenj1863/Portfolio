/**
 * What a sculpture does when somebody clicks on a part of it that has nothing
 * of its own to do: a ring starts where it was touched and runs through all of
 * it, like the one round a stone in water. What the ring reaches is pushed
 * away from that place, and is back where it was once the ring has gone by.
 * Then the sculpture stands exactly as before.
 *
 * Another click sends another ring after the first. There are never more than
 * a few, and each fades on its way, so many clicks never add up to a storm.
 *
 * Pure and framework-free (tested in tests/ripple.test.mjs). The drawing of it
 * is in swell.ts.
 */

/** how many can be on their way at once */
export const RINGS = 3;
/** how fast one runs (m/s), how wide it is from its crest to where it is a third as high, and how far its crest pushes (m) */
export const SPEED = 1.75;
export const WIDE = 0.085;
export const PUSH = 0.066;
/** it needs this long to rise (s) */
const RISES = 0.1;
/** how much of it is left where it leaves the sculpture */
const LEFT = 0.45;
/** clicks that follow each other faster than this count as one (s) */
const APART = 0.12;

export interface Ring {
  /** where it began, on the sculpture itself */
  x: number;
  y: number;
  z: number;
  /** how far its crest has got (m) */
  r: number;
  /** how far that pushes (m); 0: there is none */
  push: number;
}

interface Way extends Ring {
  t: number;
  /** how far away the last corner of the sculpture is (m) */
  far: number;
}

const smooth = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

export class Ripple {
  private readonly ways: Way[] = Array.from({ length: RINGS }, () => ({ x: 0, y: 0, z: 0, r: 0, push: 0, t: -1, far: 0 }));
  private since = APART;

  get rings(): readonly Ring[] {
    return this.ways;
  }

  get still() {
    return this.ways.every((w) => w.t < 0);
  }

  /** it was touched here; `far`: how far the last corner of it is from there */
  hit(x: number, y: number, z: number, far: number) {
    if (this.since < APART) return;
    this.since = 0;
    // one that is free, or the one that is nearly gone
    const w = this.ways.reduce((a, b) => (b.t < 0 ? (a.t < 0 ? a : b) : a.t >= 0 && b.t / b.far > a.t / a.far ? b : a));
    Object.assign(w, { x, y, z, far, r: 0, push: 0, t: 0 });
  }

  stop() {
    for (const w of this.ways) Object.assign(w, { t: -1, r: 0, push: 0 });
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.since += dt;
    for (const w of this.ways) {
      if (w.t < 0) continue;
      w.t += dt;
      w.r = w.t * SPEED;
      const gone = w.r / (w.far + WIDE * 2.4);
      if (gone >= 1) Object.assign(w, { t: -1, r: 0, push: 0 });
      else w.push = PUSH * smooth(w.t / RISES) * (1 - (1 - LEFT) * gone) * (1 - smooth((gone - 0.86) / 0.14));
    }
  }
}
