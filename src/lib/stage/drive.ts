import { Travel } from './travel.ts';

/**
 * Where everything on the page and on the stage stands at this moment.
 *
 * One number says where the visitor is along the row of stops, one per stop
 * says which of its entries is up, and from those follow the colours: each
 * stop has its own theme, and between two stops a halftone front crosses the
 * window from right to left (or back). The page's words, the bars at its
 * edges and the 3D stage all read the same drive, with or without WebGL.
 *
 * Pure and framework-free (tested in tests/drive.test.mjs).
 */

export interface DriveStop {
  theme: 'dark' | 'light';
  /** how many entries the stop has */
  entries: number;
}

/**
 * How much of the way between two stops the front needs. It starts after the
 * words of the stop behind have begun to go and is done before the next ones
 * are there, in both directions, so nobody reads across it.
 */
const FRONT_FROM = 0.08;
const FRONT_TO = 0.78;
/** where the words are: gone at this distance (in stops), all there at this one */
const WORDS_GONE = 0.21;
const WORDS_THERE = 0.045;

/** which way the front runs over the window (x right, y up): from the right edge, leaning a little */
export const FRONT_X = -0.985;
export const FRONT_Y = 0.174;
/** the width of its band of growing dots, as a share of its way */
const BAND = 0.3;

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
  /** along the stops */
  readonly row: Travel;
  /** through each stop's entries */
  readonly picks: Travel[];
  /** the theme on either side of the front (0 dark, 1 light), and how far the front has come */
  a: number;
  b: number;
  k = 0;
  /** goes up whenever this moves without travelling */
  cuts = 0;
  /** the stop whose words could be read when the journey under way began (-1: none) */
  private left = -1;
  private readonly real: number[];
  private readonly tone: number[];
  private readonly want: number[];

  constructor(stops: DriveStop[], stop = 0, entry = 0) {
    this.row = new Travel(stops.length - 1, stop);
    this.picks = stops.map((s, i) => new Travel(s.entries - 1, i === stop ? entry : 0));
    this.real = stops.map((s) => (s.theme === 'light' ? 1 : 0));
    this.tone = [...this.real];
    this.want = [...this.real];
    this.a = this.b = this.real[stop];
  }

  /** go there from wherever this is */
  go(stop: number, entry: number) {
    const pick = this.picks[stop];
    // a stop that is out of sight has its entry ready before it comes into view
    if (Math.abs(stop - this.row.x) > 0.98) pick.jump(entry);
    else pick.to(entry);
    this.left = [this.row.at, this.left].find((s) => this.words(s) > 0) ?? -1;
    this.row.to(stop);
    this.plan();
  }

  /** be there now */
  cut(stop: number, entry: number) {
    this.cuts++;
    this.row.jump(stop);
    this.picks[stop].jump(entry);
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
    return this.row.still && this.picks.every((p) => p.still);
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
    return f >= 0 ? f < FRONT_TO : f > FRONT_FROM - 1;
  }

  update(dt: number) {
    const was = this.row.travelling;
    this.row.update(dt);
    for (const p of this.picks) p.update(dt);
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
    this.k = smooth(clamp01((f - FRONT_FROM) / (FRONT_TO - FRONT_FROM)));
    if (this.k >= 1) this.a = this.b;
    else if (this.k <= 0) this.b = this.a;
  }

  /** the front in the pixels of a window `w` by `h`: how far it has run, and how wide its band is */
  frontIn(w: number, h: number) {
    const span = -FRONT_X * w + FRONT_Y * h;
    const band = span * BAND;
    return { at: this.k * (span + band), band };
  }

  /** the theme at a point of the window (pixels from its top left): 0 dark, 1 light */
  toneAt(x: number, y: number, w: number, h: number) {
    if (this.a === this.b) return this.a;
    const { at, band } = this.frontIn(w, h);
    const along = (x - w) * FRONT_X + (h - y) * FRONT_Y;
    return this.a + (this.b - this.a) * smooth(clamp01(((at - along) / band - 0.3) / 0.4));
  }
}
