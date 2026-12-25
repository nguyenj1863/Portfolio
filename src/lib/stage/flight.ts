/**
 * How something flies that is handed from one stop to the next (handoffs.ts).
 *
 * All of it is a function of `f`, how far along the way between the two stops
 * the visitor is (0..1). So it can stop half way, turn round or be let go of
 * like everything else on the row, and it is back in its place whenever the
 * row is.
 *
 * Pure and framework-free (tested in tests/flight.test.mjs).
 */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => x * x * (3 - 2 * x);
const win = (x: number, a: number, b: number) => smooth(clamp01((x - a) / (b - a)));

export interface Flight {
  /** from the place it leaves to the place it goes to. The platforms pass by at an even pace, so it stays in the middle of the picture */
  along: number;
  /** how far it is lifted toward the viewer */
  up: number;
  /** how much it faces the viewer, instead of lying the way it does at either end */
  open: number;
  /** how far it has turned over: 0 what it was, 1 what it becomes */
  turn: number;
  /** how much of it there is, for something that isn't there before it leaves or after it has arrived */
  out: number;
  into: number;
}

export function flight(f: number, to: Flight): Flight {
  f = clamp01(f);
  to.along = smooth(f);
  to.up = Math.sin(Math.PI * f);
  to.open = win(f, 0, 0.32) * (1 - win(f, 0.68, 1));
  to.turn = win(f, 0.3, 0.7);
  to.out = win(f, 0.02, 0.2);
  to.into = 1 - win(f, 0.88, 0.995);
  return to;
}
