/**
 * How sharply to draw: a scale on the resolution, judged on about a second of
 * frames at a time.
 *
 * Fewer pixels only help when the graphics chip is what's slow. Frames are
 * also long when the browser holds them back (a phone saving power runs at 30
 * a second) or when the main thread is busy, and then a lower resolution would
 * only make the dots coarse. So a step has to earn its place:
 * - `best` is the shortest frames have been: the display's own rate, or the
 *   browser's cap. Frames close to it are left alone.
 * - Slower than that, it steps down. If two steps don't shorten the frames,
 *   the limit is elsewhere and the sharpness comes back.
 * - When frames keep up again it tries a step up, and undoes it if they
 *   lengthen.
 * Each try that fails doubles the wait before the next.
 *
 * Pure and framework-free (tested in tests/pace.test.mjs).
 */
const SCALES = [1, 0.85, 0.7, 0.55];
/** frames up to this long are fine whatever the display could do, ms (45 a second) */
const SLOW = 22;
/** the longest wait between two tries, in judgements (about seconds) */
const PATIENCE = 120;
/** callbacks it takes to know the browser's own pace */
export const BEATS = 6;

/**
 * How often the browser calls back while there is nothing to draw, ms, from
 * the times it did (0: too few to say). A page that is loading is busy, so the
 * shorter ones are the ones that tell.
 */
export function restingPace(times: readonly number[]): number {
  const d = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  return d.length < BEATS - 1 ? 0 : d[Math.floor(d.length / 4)];
}

export class Pace {
  private at = 0;
  private frames: number[] = [];
  private span = 0;
  private best: number;
  /** judgements in a row that were slow, and that kept up while below full sharpness */
  private slow = 0;
  private steady = 0;
  private trial: { from: number; ms: number } | null = null;
  private wait = { down: 0, up: 0 };
  private next = { down: 8, up: 8 };

  /** `rest` is restingPace(); without it, a 60 Hz display with nothing holding it back is assumed */
  constructor(rest = 0) {
    this.best = rest || 1000 / 60;
  }

  /** the time between two frames when nothing holds them up, ms */
  get beat() {
    return this.best;
  }

  /** what the resolution is multiplied by */
  get scale() {
    return SCALES[this.at];
  }

  /** the length of one frame, ms; true when the scale has changed */
  push(ms: number): boolean {
    this.frames.push(ms);
    this.span += ms;
    if (this.span < 1000 || this.frames.length < 15) return false;
    // the average without the longest few: a hitch isn't a slow machine
    const f = this.frames.sort((a, b) => a - b);
    const n = Math.ceil(f.length * 0.9);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += f[i];
    this.frames = [];
    this.span = 0;
    const was = this.at;
    this.judge(sum / n);
    return this.at !== was;
  }

  private judge(ms: number) {
    this.best = Math.min(this.best, ms);
    const t = this.trial;
    if (t) {
      if (this.at < t.from) {
        if (ms > t.ms * 1.08) this.undo(t.from, 'up');
        else this.trial = null;
      } else if (ms < t.ms * 0.92) {
        this.trial = null;
      } else if (this.at === t.from + 1 && this.at < SCALES.length - 1) {
        this.at++; // frames land on the display's beat, so one step can be too little to show
      } else {
        this.best = ms;
        this.undo(t.from, 'down');
      }
      return;
    }
    if (ms > Math.max(SLOW, this.best * 1.2)) {
      this.steady = 0;
      if (++this.slow > 1 && !this.wait.down && this.at < SCALES.length - 1) this.attempt(1, ms);
    } else {
      this.slow = 0;
      this.steady = ms < this.best * 1.1 ? this.steady + 1 : 0;
      if (this.steady > 5 && !this.wait.up && this.at > 0) this.attempt(-1, ms);
    }
    if (this.wait.down) this.wait.down--;
    if (this.wait.up) this.wait.up--;
  }

  private attempt(step: 1 | -1, ms: number) {
    this.trial = { from: this.at, ms };
    this.at += step;
    this.slow = this.steady = 0;
  }

  private undo(to: number, way: 'down' | 'up') {
    this.at = to;
    this.trial = null;
    this.wait[way] = this.next[way];
    this.next[way] = Math.min(PATIENCE, this.next[way] * 2);
  }
}
