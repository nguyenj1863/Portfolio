/**
 * What the sorting line does, without drawing it.
 *
 * One record, `now`, says which piece is being looked at and how far that has
 * come. The camera, the display, the arm and the count all read it, and the
 * next piece isn't looked at before it is done with, so they can't ever speak
 * of two different things:
 *
 *   a piece drops out of the hopper, the belt stops it under the camera (scan),
 *   the display says what it is (known), the arm takes it off or lets it by,
 *   it lands and is counted (sorted), and only then the camera looks at the next.
 *
 * Places are metres along the belt, times are seconds.
 */

export interface Kind {
  id: string;
  name: string;
  plastic: boolean;
  /** height, half its length and half its depth, lying down */
  h: number;
  l: number;
  d: number;
}

/** they are made a little small for the belt */
export const LARGER = 1.15;
const kind = (id: string, name: string, plastic: boolean, h: number, l: number, d: number): Kind => ({ id, name, plastic, h: h * LARGER, l: l * LARGER, d: d * LARGER });

export const KINDS: Record<string, Kind> = Object.fromEntries(
  [
    kind('bottle', 'Water bottle', true, 0.062, 0.085, 0.036),
    kind('cap', 'Bottle cap', true, 0.026, 0.038, 0.038),
    kind('jug', 'Detergent jug', true, 0.05, 0.066, 0.09),
    kind('tub', 'Yogurt tub', true, 0.092, 0.044, 0.046),
    kind('brick', 'Toy brick', true, 0.054, 0.047, 0.032),
    kind('duck', 'Rubber duck', true, 0.113, 0.06, 0.043),
    kind('can', 'Drink can', false, 0.072, 0.06, 0.038),
    kind('nut', 'Steel nut', false, 0.036, 0.052, 0.045),
    kind('battery', 'Battery', false, 0.047, 0.06, 0.0235),
  ].map((k) => [k.id, k]),
);
export const verdict = (k: Kind) => (k.plastic ? 'Plastic' : 'Not plastic');

/** what comes down the line, over and over */
export const ORDER = ['can', 'bottle', 'jug', 'nut', 'duck', 'tub', 'battery', 'cap', 'brick'];

/** the hopper, the camera, and where the rollers end */
export const HX = -0.8;
export const CAM = -0.5;
export const END = 0.665;
/** a piece that stays on is out of the way here: it will have left the belt when the next one reaches the camera */
const CLEAR = 0.4;
/** where the arm sets out for one that has to go */
const REACH = -0.45;
/** and as far as the belt will bring it if the arm has its hands full */
const LATE = 0.02;
/** belt speed with the lever all the way over (m/s), and where the lever usually is */
export const FAST = 0.88;
export const USUAL = 0.5;
const PULL = 2.4;
const BRAKE = 1.5;

/** falling out of the hopper, lying under the light, and a moment to read what it was */
export const DROP = 0.3;
export const SCAN = 0.8;
export const READ = 0.45;
/** from the end of the rollers into the crate */
export const FLY = 0.32;
/** what the arm does, from setting out: it is over the piece, on it, has it, has lifted it, is over the bin, lets go; then it has landed; and the arm is home */
export const ARM = { over: 0.4, on: 0.6, shut: 0.72, up: 0.96, there: 1.46, open: 1.56, landed: 1.76, home: 2.2 };
/** a visitor may look at a piece this long */
export const LOOK = 6;
const BACK = 0.45;

/** how many pieces fill a bar of the chart */
export const FULL = 24;
/** the graph: a value for each of these many steps of time (s) */
export const GRAPH = { n: 48, step: 0.5 };

export type Mode = 'wait' | 'drop' | 'ride' | 'arm' | 'fly' | 'show' | 'rest';

export interface Piece {
  n: number;
  kind: Kind;
  mode: Mode;
  /** where on the belt, and seconds in this mode */
  x: number;
  t: number;
  /** it is known what it is, and it has been counted */
  seen: boolean;
  counted: boolean;
}

/** the one thing everything else is about */
export interface Now {
  piece: Piece;
  stage: 'scan' | 'known' | 'sorted';
  t: number;
}

/** who wants to know: what a piece is, that it was counted, that it has come to rest, that the chart is full */
interface Told {
  known?(p: Piece): void;
  counted?(p: Piece): void;
  gone?(p: Piece): void;
  full?(): void;
}

export class Line {
  now: Now | null = null;
  /** the one that will be looked at next: in the hopper's mouth, or on its way to the camera */
  next: Piece;
  /** pieces that are still moving, `next` and `now` among them */
  readonly pieces: Piece[] = [];
  arm: { piece: Piece; t: number } | null = null;
  shown: Piece | null = null;

  level = USUAL;
  speed = 0;
  /** how far the belt has gone altogether */
  gone = 0;
  hurry = false;

  /** the nine production lines: pieces counted; the machine shows one of them */
  readonly counts = [13, 18, 9, 14, 20, 8, 16, 17, 11];
  line = 3;
  /** pieces a minute, over time: what the display draws */
  readonly graph: number[] = [];
  rate = 0;

  private n = 0;
  private hold = 0;
  private tock = 0;
  private readonly wait: number[];
  private readonly on: Told;
  private readonly random: () => number;

  constructor(on: Told = {}, random: () => number = Math.random) {
    this.on = on;
    this.random = random;
    this.wait = this.counts.map(() => 1 + this.random() * 5);
    // the first one lies under the camera, and it is known what it is: so it can be read before anybody has come
    const first = this.make();
    this.see(first);
    this.next = this.make();
    for (let i = 0; i < GRAPH.n; i++) this.graph.push(14 + 2.4 * Math.sin(i * 0.55) + 1.2 * Math.sin(i * 1.7));
    this.rate = this.graph[GRAPH.n - 1];
  }

  private make(): Piece {
    const p: Piece = { n: this.n, kind: KINDS[ORDER[this.n % ORDER.length]], mode: 'wait', x: HX, t: 0, seen: false, counted: false };
    this.n++;
    this.pieces.push(p);
    return p;
  }

  private set(p: Piece, mode: Mode) {
    p.mode = mode;
    p.t = 0;
  }

  private see(p: Piece) {
    p.x = CAM;
    this.set(p, 'ride');
    p.seen = true;
    this.now = { piece: p, stage: 'known', t: 0 };
  }

  /** without motion: the next one lies under the camera, and is known */
  skip() {
    if (this.now && this.now.stage !== 'sorted') {
      this.count(this.now.piece);
      this.rest(this.now.piece);
    }
    this.arm = null;
    this.shown = null;
    const p = this.next;
    this.see(p);
    this.next = this.make();
    this.on.known?.(p);
  }

  /** the visitor takes one off the belt to look at it: then that is what everything is about */
  show(p: Piece) {
    if (this.shown === p) return this.back();
    if (p.mode !== 'ride' && p.mode !== 'drop') return;
    if (this.shown) this.back();
    if (this.now?.piece !== p) {
      // the one before is off the belt by now, and as good as counted
      if (this.now && this.now.stage !== 'sorted') this.count(this.now.piece);
      p.x = Math.max(p.x, HX);
    } else if (this.arm?.piece === p) this.arm.t = ARM.landed;
    this.now = { piece: p, stage: 'known', t: 0 };
    p.seen = true;
    this.set(p, 'show');
    this.shown = p;
    if (this.next === p) this.next = this.make();
    this.on.known?.(p);
  }

  /** and puts it back where it was */
  back() {
    const p = this.shown;
    if (!p) return;
    this.shown = null;
    this.set(p, 'ride');
    this.hold = BACK;
  }

  private count(p: Piece) {
    if (p.counted) return;
    p.counted = true;
    if (this.now?.piece === p) {
      this.now.stage = 'sorted';
      this.now.t = 0;
    }
    this.counts[this.line]++;
    this.rate += 4.2;
    this.on.counted?.(p);
    if (this.counts[this.line] >= FULL) this.on.full?.();
  }

  private rest(p: Piece) {
    this.set(p, 'rest');
    const i = this.pieces.indexOf(p);
    if (i >= 0) this.pieces.splice(i, 1);
    this.on.gone?.(p);
  }

  /** a new shift: every line starts from little */
  shift() {
    for (let i = 0; i < 9; i++) this.counts[i] = 2 + Math.floor(this.random() * 4);
  }

  step(dt: number) {
    if (dt <= 0) return;
    const { now, next } = this;
    this.hold = Math.max(0, this.hold - dt);
    for (const p of this.pieces) p.t += dt;
    if (now) now.t += dt;
    if (this.shown && this.shown.t > LOOK) this.back();

    // the belt stands still while the camera looks, while somebody has a piece in their hands, and for an arm that is late
    const late = now?.stage === 'known' && !now.piece.kind.plastic && now.piece.mode === 'ride' && now.piece.x > LATE;
    const still = this.shown || this.hold > 0 || late || now?.stage === 'scan' || (now?.stage === 'known' && now.t < READ && now.piece.x < CAM + 0.01);
    const want = still ? 0 : this.level * FAST * (this.hurry ? 1.6 : 1);
    this.speed += Math.max(-PULL * 2 * dt, Math.min(PULL * dt, want - this.speed));
    let go = Math.max(0, this.speed) * dt;
    if (next.mode === 'ride') {
      const left = Math.max(0, CAM - next.x);
      this.speed = Math.min(this.speed, Math.sqrt(2 * BRAKE * left) + 0.02);
      go = Math.min(go, this.speed * dt, left);
    }
    this.gone += go;
    for (const p of [...this.pieces]) {
      if (p.mode === 'ride') {
        p.x += go;
        if (p.x > END) this.set(p, 'fly');
      } else if (p.mode === 'drop' && p.t >= DROP) this.set(p, 'ride');
      else if (p.mode === 'fly' && p.kind.plastic && p.t >= FLY) {
        this.count(p);
        this.rest(p);
      }
    }

    if (now) {
      const p = now.piece;
      if (now.stage === 'scan' && now.t >= SCAN) {
        now.stage = 'known';
        now.t = 0;
        p.seen = true;
        this.hurry = false;
        this.on.known?.(p);
      }
      if (now.stage === 'known' && !p.kind.plastic && p.mode === 'ride' && p.x > REACH && !this.arm && !this.shown && !this.hold) this.arm = { piece: p, t: 0 };
    }
    this.runArm(dt);

    // the next one comes as soon as this one is out of the way
    const free = !now || now.stage === 'sorted' || now.piece.mode === 'arm' || now.piece.mode === 'fly' || (now.stage === 'known' && now.piece.kind.plastic && now.piece.mode === 'ride' && now.piece.x > CLEAR);
    if (next.mode === 'wait' && next.t > 0.5 && free && want > 0) this.set(next, 'drop');
    // it is under the camera; and is looked at when the one before has been counted
    if (next.mode === 'ride' && next.x >= CAM - 1e-4 && (!this.now || this.now.stage === 'sorted')) {
      this.now = { piece: next, stage: 'scan', t: 0 };
      this.next = this.make();
    }

    this.elsewhere(dt);
  }

  private runArm(dt: number) {
    const a = this.arm;
    if (!a) return;
    const was = a.t;
    a.t += dt;
    const passed = (at: number) => was < at && a.t >= at;
    if (passed(ARM.shut)) this.set(a.piece, 'arm');
    if (passed(ARM.open)) this.set(a.piece, 'fly');
    if (passed(ARM.landed)) {
      this.count(a.piece);
      this.rest(a.piece);
    }
    if (a.t >= ARM.home) this.arm = null;
  }

  /** the other lines go on as well; and what the graph remembers */
  private elsewhere(dt: number) {
    const share = this.level / USUAL;
    for (let i = 0; i < 9; i++) {
      if (i === this.line) continue;
      this.wait[i] -= dt * share;
      if (this.wait[i] > 0) continue;
      this.wait[i] = 3 + this.random() * 5;
      if (this.counts[i] < FULL - 1) this.counts[i]++;
    }
    this.rate *= Math.exp(-dt / 14);
    this.tock += dt;
    if (this.tock < GRAPH.step) return;
    this.tock %= GRAPH.step;
    this.graph.push(this.rate);
    this.graph.shift();
  }
}
