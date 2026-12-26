import { ROOM, roundAt, type Eye } from './space.ts';
import { Travel } from './travel.ts';

/**
 * Where everything on the page and on the stage stands at this moment.
 *
 * One number says where the visitor is along the line of entries, and from it
 * follow the colours: each entry has its own theme, and between two of them the
 * room turns over with the plate, as if the plate were a theatre's revolve with
 * a set on either half. The next entry's half opens like a fan round the
 * plate's axis, out of its right-hand side, runs through the gap between the
 * two titles as they go round, and closes at the left (or all of that the other
 * way about). So nothing covers the plate or its letters at any time, and a
 * title is read on its own ground. The page's words, the bars at its edges and
 * the 3D stage all read the same drive, with or without WebGL.
 *
 * Pure and framework-free (tested in tests/drive.test.mjs).
 */

export type Tone = 'dark' | 'light';

/**
 * How much of the way between two stops the fan needs. It starts when the words
 * of the stop behind have all but gone and is done before the next ones can be
 * read, in both directions, so nobody reads across its edge.
 */
const FAN_FROM = 0.135;
const FAN_TO = 1 - FAN_FROM;
/** its edge is as soft as that of a shadow, to either side (rad) */
export const FAN_SOFT = 0.045;
/** where the words are: gone at this distance (in stops), all there at this one */
const WORDS_GONE = 0.18;
const WORDS_THERE = 0.045;

/**
 * Beyond this many stops a journey keeps the colours it left with until its
 * last stretch. Letting every stop it passes flip the whole window between
 * black and white would flash several times a second (WCAG 2.3.1).
 */
const CALM = 3;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => x * x * (3 - 2 * x);

/** 1 while an entry's words can be read, 0 once they are gone; `d` is how far away its stop is */
export function wordsAt(d: number) {
  return 1 - smooth(clamp01((Math.abs(d) - WORDS_THERE) / (WORDS_GONE - WORDS_THERE)));
}

export class Drive {
  /** along the line */
  readonly row: Travel;
  /** the theme of the two entries this is between (0 dark, 1 light), and how far the room has turned over */
  a: number;
  b: number;
  k = 0;
  /** goes up whenever this moves without travelling */
  cuts = 0;
  /** where the room is seen from (the stage says so: stage.ts) */
  readonly eye: Eye = { distance: 5.35, height: 1.04, wide: 0.466, tall: 0.291, x: 0, y: -0.12, ceil: ROOM.ceil };
  /** the stop whose words could be read when the journey under way began (-1: none) */
  private left = -1;
  private readonly real: number[];
  private readonly tone: number[];
  private readonly want: number[];

  constructor(themes: readonly Tone[], at = 0) {
    this.row = new Travel(themes.length - 1, at);
    this.real = themes.map((t) => (t === 'light' ? 1 : 0));
    this.tone = [...this.real];
    this.want = [...this.real];
    this.a = this.b = this.real[at];
  }

  /** go there from wherever this is */
  go(to: number) {
    this.left = [this.row.at, this.left].find((s) => this.words(s) > 0) ?? -1;
    this.row.to(to);
    this.plan();
  }

  /** be there now */
  cut(to: number) {
    this.cuts++;
    this.row.jump(to);
    for (let i = 0; i < this.real.length; i++) this.tone[i] = this.want[i] = this.real[i];
    this.front();
  }

  /**
   * How well a stop's words can be read now. On a journey that is only for the
   * stop it left and the one it goes to: the words of those between would
   * flash by, a frame or two each.
   */
  words(stop: number) {
    const { row } = this;
    return row.travelling && stop !== row.at && stop !== this.left ? 0 : wordsAt(stop - row.x);
  }

  /** nothing moves */
  get still() {
    return this.row.still;
  }

  /** the colours of the stops along the way */
  private plan() {
    const { x, at } = this.row;
    this.want.splice(0, this.want.length, ...this.real);
    if (Math.abs(at - x) > CALM) {
      const dir = Math.sign(at - x);
      // the stop whose colours are up, or on their way across the window
      const i = Math.floor(x);
      const next = !this.shows(i + 1) ? i : !this.shows(i) || dir > 0 ? i + 1 : i;
      for (let s = next + dir; s !== at; s += dir) this.want[s] = this.want[next];
    }
    for (let i = 0; i < this.tone.length; i++) if (!this.shows(i)) this.tone[i] = this.want[i];
  }

  /** a stop's colours are somewhere in the window */
  private shows(i: number) {
    const f = this.row.x - i;
    return f >= 0 ? f < FAN_TO : f > FAN_FROM - 1;
  }

  update(dt: number) {
    const was = this.row.travelling;
    this.row.update(dt);
    if (was && !this.row.travelling) this.want.splice(0, this.want.length, ...this.real);
    for (let i = 0; i < this.tone.length; i++) {
      if (this.tone[i] === this.want[i]) continue;
      // out of sight it changes at once; what can be seen turns quickly but without a jump
      const d = this.want[i] - this.tone[i];
      if (!this.shows(i) || Math.abs(d) < 0.01) this.tone[i] = this.want[i];
      else this.tone[i] += d * (1 - Math.exp(-dt / 0.09));
    }
    this.front();
  }

  private front() {
    const last = this.tone.length - 1;
    const i = Math.max(0, Math.min(last, Math.floor(this.row.x + 1e-9)));
    const f = this.row.x - i;
    this.a = this.tone[i];
    this.b = this.tone[Math.min(last, i + 1)];
    this.k = clamp01((f - FAN_FROM) / (FAN_TO - FAN_FROM));
    if (this.k >= 1) this.a = this.b;
    else if (this.k <= 0) this.b = this.a;
  }

  /** how far the fan is open: 0 not at all, half a turn when it has closed on the other side (rad) */
  get fan() {
    return this.k * (Math.PI + 2 * FAN_SOFT) - FAN_SOFT;
  }

  /** the theme of the room behind a point of the window (pixels from its top left): 0 dark, 1 light */
  toneAt(x: number, y: number, w: number, h: number) {
    if (this.a === this.b) return this.a;
    const at = roundAt(this.eye, (x / w) * 2 - 1, 1 - (y / h) * 2);
    return this.b + (this.a - this.b) * smooth(clamp01((at - this.fan) / (2 * FAN_SOFT) + 0.5));
  }
}
