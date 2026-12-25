/**
 * Kal's inspection line: which piece is being inspected, how far that has got,
 * and what follows from it.
 *
 * There is one record, `active`. The camera, the scan, the dashboard, the flap,
 * the bin that lights up and the count all read it, and nothing else says what
 * a piece is. So what is under the camera and what the dashboard calls it
 * can't differ, however fast the pieces come.
 *
 * Pure and framework-free (tested in tests/line.test.mjs).
 */

export type PieceId = 'cap' | 'flake' | 'screw' | 'battery';

export interface Kind {
  id: PieceId;
  name: string;
  plastic: boolean;
}

export const KINDS: readonly Kind[] = [
  { id: 'cap', name: 'Bottle cap', plastic: true },
  { id: 'battery', name: 'Battery', plastic: false },
  { id: 'flake', name: 'Plastic flake', plastic: true },
  { id: 'screw', name: 'Screw', plastic: false },
];

/** on the tray, in the visitor's hand, next in line, on the line, in a bin, on its way back to the tray */
export type Place = 'tray' | 'hand' | 'next' | 'line' | 'bin' | 'back';

export interface Piece {
  readonly kind: Kind;
  place: Place;
  /** seconds in this place */
  t: number;
}

/** what happens to a piece, in this order, and how long each takes (s) */
export const STEPS = { hop: 0.42, in: 0.62, focus: 0.34, scan: 0.56, verdict: 0.36, out: 0.6, fall: 0.44 } as const;
export type Step = keyof typeof STEPS;
const ORDER = Object.keys(STEPS) as Step[];
const at = (s: Step) => ORDER.indexOf(s);

export interface Inspection {
  readonly piece: Piece;
  step: Step;
  /** seconds in this step */
  t: number;
  /** it was put on the belt by hand: no hop from the tray */
  readonly byHand: boolean;
}

/** what the camera makes of what is under it */
export interface Reading {
  kind: Kind | null;
  state: 'waiting' | 'looking' | 'known';
}

/** how long a piece lies in its bin, and how long it takes to be back on the tray */
const STAY = 0.8;
const BACK = 0.36;

export class Line {
  readonly pieces: Piece[] = KINDS.map((kind) => ({ kind, place: 'tray' as Place, t: 9 }));
  active: Inspection | null = null;
  readonly queue: Piece[] = [];
  readonly count = { plastic: 0, other: 0 };
  /** the last one that was sorted */
  last: Kind | null = null;
  /** something happened (for whoever draws it) */
  onStep?: (a: Inspection) => void;
  onSorted?: (kind: Kind) => void;

  piece(id: PieceId): Piece {
    return this.pieces.find((p) => p.kind.id === id)!;
  }

  private put(p: Piece, place: Place) {
    p.place = place;
    p.t = 0;
  }

  /** this one, please: it goes as soon as the line is free */
  send(id: PieceId): boolean {
    const p = this.piece(id);
    if (p.place !== 'tray') return false;
    this.put(p, 'next');
    this.queue.push(p);
    this.start();
    return true;
  }

  /** the visitor picks one up */
  take(id: PieceId): boolean {
    const p = this.piece(id);
    if (p.place !== 'tray' && p.place !== 'next') return false;
    const i = this.queue.indexOf(p);
    if (i >= 0) this.queue.splice(i, 1);
    this.put(p, 'hand');
    return true;
  }

  /** and lets go of it, over the belt or anywhere else */
  drop(id: PieceId, onBelt: boolean) {
    const p = this.piece(id);
    if (p.place !== 'hand') return;
    if (!onBelt) {
      this.put(p, 'tray');
      return;
    }
    if (this.active) {
      // the belt is taken: it waits its turn, before the others
      this.put(p, 'next');
      this.queue.unshift(p);
    } else this.begin(p, true);
  }

  private begin(p: Piece, byHand: boolean) {
    this.put(p, 'line');
    this.active = { piece: p, step: byHand ? 'in' : 'hop', t: 0, byHand };
    this.onStep?.(this.active);
  }

  private start() {
    if (this.active || !this.queue.length) return;
    this.begin(this.queue.shift()!, false);
  }

  /** what the camera sees: nothing until a piece has stopped under it, and what it is once it has been scanned */
  get reading(): Reading {
    const a = this.active;
    if (!a) return this.last ? { kind: this.last, state: 'known' } : { kind: null, state: 'waiting' };
    if (at(a.step) < at('focus')) return { kind: null, state: 'waiting' };
    return { kind: a.piece.kind, state: at(a.step) < at('verdict') ? 'looking' : 'known' };
  }

  /** where the piece on the line is going, as soon as that is known */
  get goal(): 'plastic' | 'other' | null {
    const a = this.active;
    if (!a || at(a.step) < at('verdict')) return null;
    return a.piece.kind.plastic ? 'plastic' : 'other';
  }

  /** the belt runs while a piece rides in or out */
  get running() {
    const s = this.active?.step;
    return s === 'in' || s === 'out';
  }

  step(dt: number) {
    for (const p of this.pieces) {
      p.t += dt;
      if (p.place === 'bin' && p.t >= STAY) this.put(p, 'back');
      else if (p.place === 'back' && p.t >= BACK) this.put(p, 'tray');
    }
    // with others waiting it works faster
    let left = dt * (1 + 0.4 * Math.min(2, this.queue.length));
    while (this.active && left > 0) {
      const a = this.active;
      const rest = STEPS[a.step] - a.t;
      if (left < rest) {
        a.t += left;
        break;
      }
      left -= rest;
      const i = at(a.step);
      if (i < ORDER.length - 1) {
        a.step = ORDER[i + 1];
        a.t = 0;
        this.onStep?.(a);
        continue;
      }
      // it is in its bin
      const { kind } = a.piece;
      this.count[kind.plastic ? 'plastic' : 'other']++;
      this.last = kind;
      this.put(a.piece, 'bin');
      this.active = null;
      this.onSorted?.(kind);
      this.start();
    }
  }

  /** nothing on the line, everything on the tray */
  clear(last: Kind | null = null) {
    for (const p of this.pieces) this.put(p, 'tray');
    this.queue.length = 0;
    this.active = null;
    this.last = last;
  }
}
