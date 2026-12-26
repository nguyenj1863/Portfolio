import type { SceneKey } from '@/content/stops';

/**
 * What a sculpture does when somebody clicks on a part of it that has nothing
 * of its own to do: it is knocked down a little where it was touched, hops,
 * lands and settles, all of it within half a second and about its base on the
 * plate. Then it stands exactly as before.
 *
 * What a thing is made of decides how: a machine keeps its shape and hops and
 * rocks, a dessert gives way (`Bounce`). Another click while it is still
 * moving begins again from where it is, so many clicks never add up to more
 * than one.
 *
 * Pure and framework-free (tested in tests/knock.test.mjs).
 */

export interface Bounce {
  /** the share of its height it is pressed down by */
  press: number;
  /** how high it hops (m) */
  hop: number;
  /** how far it rocks (degrees) */
  rock: number;
  /** what floats goes down a little first (m) */
  dip?: number;
}

/** metal, wood, stone, plastic */
export const RIGID: Bounce = { press: 0.006, hop: 0.034, rock: 0.9 };
/** cream, cake, paper */
export const SOFT: Bounce = { press: 0.034, hop: 0.03, rock: 0.5 };
/** what hangs in the air keeps its shape and stays level */
export const AFLOAT: Bounce = { press: 0, hop: 0.032, rock: 0, dip: 0.02 };
/** those that aren't rigid, where that never changes (a scene's own `bounce`: where it does) */
export const BOUNCES: Partial<Record<SceneKey | 'empty', Bounce>> = { home: SOFT, contact: SOFT, roblox: AFLOAT };

/** seconds: pressed down, at the highest point, down again, at rest */
const DOWN = 0.07;
const TOP = 0.19;
const LANDS = 0.31;
export const DONE = 0.43;
/** a new click takes over from the last one within this long */
const TAKES = 0.08;

/** [seconds, value], and in between it goes smoothly */
type Keys = readonly (readonly [number, number])[];
const PRESS: Keys = [[0, 0], [DOWN, 1], [0.128, -0.32], [TOP, 0], [LANDS, 0], [0.35, 0.42], [DONE, 0]];
const ROCK: Keys = [[0, 0], [DOWN, 1], [TOP, 0.12], [LANDS, -0.42], [DONE, 0]];

function along(keys: Keys, t: number) {
  for (let i = 1; i < keys.length; i++) {
    const [b, to] = keys[i];
    if (t > b) continue;
    const [a, from] = keys[i - 1];
    const u = (t - a) / (b - a);
    return from + (to - from) * u * u * (3 - 2 * u);
  }
  return 0;
}

/** the way of something thrown */
const thrown = (t: number) => {
  const u = (t - DOWN) / (LANDS - DOWN);
  return u <= 0 || u >= 1 ? 0 : 4 * u * (1 - u);
};

export class Knock {
  /** 1: pressed as far as it goes; a little below 0 it is drawn out */
  press = 0;
  /** 0..1: how high it is */
  height = 0;
  /** how far it is tipped (-1..1) forward and to the right */
  forward = 0;
  aside = 0;
  private t = DONE;
  private way = { forward: 0, aside: 0 };
  private readonly from = { press: 0, height: 0, forward: 0, aside: 0 };

  get still() {
    return this.t >= DONE;
  }

  /** it was touched here: to the side (-1..1 across it) and how far up (0..1) */
  hit(x: number, up: number) {
    // it is on its way down already
    if (this.t < DOWN) return;
    const { from } = this;
    from.press = this.press;
    from.height = this.height;
    from.forward = this.forward;
    from.aside = this.aside;
    this.t = 0;
    // the side that was touched goes down, and a push high up sends it back a little
    this.way = { forward: -0.55 * Math.min(1, Math.max(0, up)), aside: Math.max(-1, Math.min(1, x)) };
  }

  stop() {
    this.t = DONE;
    this.press = this.height = this.forward = this.aside = 0;
  }

  update(dt: number) {
    if (this.still || dt <= 0) return;
    this.t += dt;
    if (this.still) return this.stop();
    const { t, from, way } = this;
    const left = t >= TAKES ? 0 : (1 - t / TAKES) ** 2;
    const rock = along(ROCK, t);
    this.press = along(PRESS, t) + from.press * left;
    this.height = thrown(t) + from.height * left;
    this.forward = way.forward * rock + from.forward * left;
    this.aside = way.aside * rock + from.aside * left;
  }
}
