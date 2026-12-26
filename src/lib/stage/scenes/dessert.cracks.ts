/**
 * Where burnt sugar breaks: every tap leaves a small star with branches. They
 * are kept as a picture of the sugar seen from above, four bytes a point: how
 * near a crack is, how far along it that is from where the spoon hit (0: it
 * was there before), and how far this piece is tilted.
 *
 * Only numbers; the caramel's material reads them (dessert.sugar.ts).
 */

/** how far the sugar reaches (build_dessert.py) */
export const SUGAR_R = 0.592;

interface Line {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  l2: number;
  from: number;
  to: number;
}

const ARMS = [0.2, 1.15, 2.25, 3.3, 4.2, 5.25];
const LONG = [0.2, 0.22, 0.34, 0.3, 0.14, 0.2];
const TILT = [0.5, -0.35, 0.2, -0.6, 0.35, -0.15];

/** a plate that breaks into pieces: how far they reach from where it was hit, and how far their middles are apart, there and further out */
const REACH = 0.46;
const APART = [0.052, 0.3];

export class Cracks {
  readonly data: Uint8Array<ArrayBuffer>;
  /** points to a side */
  readonly size: number;
  private lines: Line[] = [];
  private at = { x: 0, y: 0, turn: 0, from: 0 };
  /** the pieces of a plate that was hit hard: their middles, and how each of them lies now (-1..1) */
  private pieces: { x: number; y: number; lies: number }[] = [];
  /** the next row to be worked out */
  private row: number;

  constructor(size = 224) {
    this.size = size;
    this.data = new Uint8Array(size * size * 4);
    this.row = size;
    this.clear();
  }

  /** whole again */
  clear() {
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = 0;
      this.data[i + 1] = 255;
      this.data[i + 2] = 128;
      this.data[i + 3] = 255;
    }
    this.row = this.size;
  }

  /** a tap at this place; `turn` how its star lies, `from` where the new cracks begin on the scale of how far along they are */
  star(x: number, y: number, { seed = 7, turn = 0, from = 0 } = {}) {
    this.work();
    this.lines = [];
    this.pieces = [];
    this.at = { x, y, turn, from };
    this.row = 0;
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const run = (px: number, py: number, dir: number, long: number, gone: number, branch: boolean) => {
      const steps = Math.max(2, Math.round(long / 0.034));
      for (let i = 0; i < steps; i++) {
        dir += (rnd() - 0.5) * 0.85;
        const bx = px + (Math.cos(dir) * long) / steps;
        const by = py + (Math.sin(dir) * long) / steps;
        const to = gone + 0.034 / 0.36;
        this.lines.push({ ax: px, ay: py, dx: bx - px, dy: by - py, l2: (bx - px) ** 2 + (by - py) ** 2, from: gone, to });
        if (branch && i > 0 && rnd() < 0.4) run(bx, by, dir + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.5), long * 0.38, to, false);
        px = bx;
        py = by;
        gone = to;
      }
    };
    ARMS.forEach((a, i) => run(x, y, a + turn, LONG[i], 0, true));
  }

  /**
   * The same for a thin plate that is hit hard: it breaks into pieces, small ones under the spoon and larger ones
   * further out. Near the blow they lie apart; the last cracks are hairlines.
   */
  shatter(x: number, y: number, seed: number, from = 0) {
    this.work();
    this.lines = [];
    this.pieces = [];
    this.at = { x, y, turn: 0, from };
    this.row = 0;
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 3; i++) rnd();
    for (let i = 0; i < 700; i++) {
      const r = REACH * 1.5 * rnd() ** 0.8;
      const a = rnd() * Math.PI * 2;
      const p = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, lies: 2 * rnd() - 1 };
      const apart = APART[0] + APART[1] * r * r + 0.12 * r;
      if (this.pieces.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > apart)) this.pieces.push(p);
    }
  }

  /** the star is being worked out: this many more rows of it; true when it is done */
  work(rows = Infinity) {
    const { size, data, lines, at, pieces } = this;
    const end = Math.min(size, this.row + rows);
    for (let j = this.row; j < end; j++)
      for (let i = 0; i < size; i++) {
        const x = ((i + 0.5) / size - 0.5) * SUGAR_R * 2;
        const y = ((j + 0.5) / size - 0.5) * SUGAR_R * 2;
        const away = Math.hypot(x - at.x, y - at.y);
        if (pieces.length) {
          if (away < REACH * 1.15) this.broken((j * size + i) * 4, x, y, away);
          else data[(j * size + i) * 4 + 1] = 0;
          continue;
        }
        let best = 1;
        let along = 1;
        if (away < 0.42)
          for (const l of lines) {
            const px = x - l.ax;
            const py = y - l.ay;
            const u = Math.max(0, Math.min(1, (px * l.dx + py * l.dy) / l.l2));
            const ex = px - l.dx * u;
            const ey = py - l.dy * u;
            // they are finer toward their ends
            const gone = l.from + (l.to - l.from) * u;
            const d = Math.sqrt(ex * ex + ey * ey) + 0.0028 * gone;
            if (d < best) {
              best = d;
              along = gone;
            }
          }
        const o = (j * size + i) * 4;
        const near = Math.round(255 * Math.max(0, 1 - best / 0.0155));
        // (a crack that was there before stays where it is, and is there from the beginning)
        if (near > data[o] || data[o] === 0) {
          data[o] = near;
          data[o + 1] = Math.round(255 * Math.min(1, at.from + (1 - at.from) * along));
        } else data[o + 1] = 0;
        const close = Math.max(0, 1 - away / 0.2);
        if (close > 0) {
          const a = (Math.atan2(y - at.y, x - at.x) - at.turn + Math.PI * 4 + 0.05) % (Math.PI * 2);
          let piece = 0;
          while (piece < ARMS.length && a > ARMS[piece]) piece++;
          data[o + 2] = Math.round(127.5 + 127.5 * TILT[piece % ARMS.length] * Math.min(1, close * 2.2));
        }
      }
    this.row = end;
    return end === size;
  }

  /** one point of a plate in pieces */
  private broken(o: number, x: number, y: number, away: number) {
    const { data, pieces, at } = this;
    // (sugar doesn't break along a ruler)
    const px = x + 0.007 * Math.sin(y * 41 + at.x * 9) + 0.004 * Math.sin(y * 97 + x * 31);
    const py = y + 0.007 * Math.sin(x * 37 + at.y * 7) + 0.004 * Math.sin(x * 89 - y * 29);
    let d1 = 9;
    let d2 = 9;
    let a = pieces[0];
    let b = pieces[0];
    for (const p of pieces) {
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d < d1) {
        d2 = d1;
        b = a;
        d1 = d;
        a = p;
      } else if (d < d2) {
        d2 = d;
        b = p;
      }
    }
    // how far it is to the crack between the two nearest
    const edge = (d2 - d1) / (2 * Math.hypot(a.x - b.x, a.y - b.y) || 1);
    const k = away / REACH;
    const wide = 0.0135 - 0.0045 * Math.min(1, k * 1.6);
    // a gap where it was hit, a hairline further out, and then nothing
    const strong = Math.min(1, Math.max(0, 1.12 - k * 1.55)) * 0.52 + 0.46;
    const near = Math.round(255 * Math.max(0, 1 - edge / wide) * strong * Math.min(1, Math.max(0, (1.08 - k) * 4)));
    if (near > data[o] || data[o] === 0) {
      data[o] = near;
      data[o + 1] = Math.round(255 * Math.min(1, at.from + (1 - at.from) * k));
    } else data[o + 1] = 0;
    const lies = a.lies * Math.min(1, Math.max(0, 1.05 - k));
    data[o + 2] = Math.round(Math.min(255, Math.max(0, 127.5 + 127.5 * lies * 0.8 + (data[o + 2] - 127.5) * 0.4)));
  }
}
