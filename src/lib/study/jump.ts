/**
 * Two rules for telling a jump from everything else, both from the history of
 * Chromaticity: the first one written on Saturday afternoon and the one that
 * was handed in on Sunday. They look at the height of the hips, thirty times a
 * second. Here they watch a drawn player whose moves are worked out below, and
 * heights are in metres over how the player stands; the game measures against
 * the part of the body the webcam sees.
 */
export type Move = 'jump' | 'squat' | 'toes';
export interface Body {
  /** hips and feet over where they are when standing (m) */
  hips: number;
  feet: number;
  /** 0 hanging, 1 up */
  arms: number;
}
export const FPS = 30;
/** every move is over by then (s) */
export const LASTS = 3;

const smooth = (t: number, a: number, b: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

const G = 9.81;
// the jump: down, push off, fly, land, straighten up
const DOWN = 0.4;
const PUSH = 0.7;
const OFF = 0.9;
const LOW = -0.16;
const V0 = 2.43;
/** on tiptoe when leaving the ground, nearly so when it comes back */
const TOES = LOW + (V0 * (OFF - PUSH)) / 2;
const TOUCH = 0.04;
const LAND = OFF + (V0 + Math.sqrt(V0 * V0 + 2 * G * (TOES - TOUCH))) / G;
const SINK = 0.14;

function hips(move: Move, t: number): number {
  if (move === 'toes') return 0.07 * (smooth(t, 0.4, 1.1) - smooth(t, 1.9, 2.5));
  if (move === 'squat') return -0.38 * (smooth(t, 0.4, 1.0) - smooth(t, 1.3, 1.8));
  if (t < PUSH) return LOW * smooth(t, DOWN, PUSH);
  if (t < OFF) return LOW + ((V0 / (OFF - PUSH)) * (t - PUSH) ** 2) / 2;
  if (t < LAND) return TOES + V0 * (t - OFF) - (G * (t - OFF) ** 2) / 2;
  if (t < LAND + SINK) {
    // the knees take the speed out
    const u = (t - LAND) / SINK;
    const v = (V0 - G * (LAND - OFF)) * SINK;
    return TOUCH * (2 * u ** 3 - 3 * u * u + 1) + v * (u ** 3 - 2 * u * u + u) + LOW * (3 * u * u - 2 * u ** 3);
  }
  return LOW * (1 - smooth(t, LAND + SINK, LAND + SINK + 0.42));
}

export function body(move: Move, t: number): Body {
  const h = hips(move, t);
  if (move !== 'jump') return { hips: h, feet: 0, arms: move === 'squat' ? 0.4 * (smooth(t, 0.4, 1.0) - smooth(t, 1.3, 1.8)) : 0 };
  const up = smooth(t, PUSH, OFF + 0.04) - 0.45 * smooth(t, OFF + 0.2, LAND) - 0.55 * smooth(t, LAND, LAND + 0.5);
  return { hips: h, feet: t > OFF && t < LAND ? Math.max(0, h - TOES * (1 - (t - OFF) / (LAND - OFF)) - TOUCH * ((t - OFF) / (LAND - OFF))) : 0, arms: up };
}

/** Saturday, 14:19. Going up by more than three pixels a picture: a jump. */
const PX = 250;
function first() {
  let last: number | null = null;
  let v = 0;
  return (h: number) => {
    const y = -h * PX;
    if (last !== null) {
      v = (y - last) * 0.8 + v * 0.2;
      // it compares with the last picture that was not part of a jump, as the game did
      if (v < -3 && y < last) return true;
    }
    last = y;
    return false;
  };
}

/** Sunday, 11:17. Higher than standing, fast, and it only ends when the player stands again. */
const NOSE_TO_HIPS = 0.65;
const SEEN = 1.5;
export const RISE = 0.06 * NOSE_TO_HIPS;
function final() {
  let stand = 0;
  let last = 0;
  let v = 0;
  let state: 'none' | 'up' | 'down' = 'none';
  let peak = 0;
  let frames = 0;
  return (h: number) => {
    const rise = (h - stand) / NOSE_TO_HIPS;
    v = v * 0.6 + ((h - last) / SEEN) * 0.4;
    last = h;
    if (state === 'none') {
      if (Math.abs(rise) < 0.04) stand = stand * 0.9 + h * 0.1;
      if (rise > 0.06 && v > 0.012) {
        state = 'up';
        peak = h;
        return true;
      }
      return false;
    }
    if (state === 'up') {
      peak = Math.max(peak, h);
      if ((peak - h) / NOSE_TO_HIPS > 0.02 || v < -0.008) {
        state = 'down';
        frames = 0;
      }
      return true;
    }
    if ((Math.abs(rise) < 0.02 && Math.abs(v) < 0.006) || ++frames > 35) {
      state = 'none';
      return false;
    }
    return true;
  };
}

export type Span = [from: number, to: number];
/** when each rule sees a jump during a move (s) */
export function judge(move: Move): { first: Span[]; final: Span[] } {
  const watch = (rule: (h: number) => boolean) => {
    const seen: Span[] = [];
    let on = false;
    for (let f = -FPS; f <= LASTS * FPS; f++) {
      const t = f / FPS;
      const now = rule(hips(move, Math.max(0, t)));
      if (now && !on) seen.push([t, LASTS]);
      if (!now && on) seen[seen.length - 1][1] = t;
      on = now;
    }
    return seen;
  };
  return { first: watch(first()), final: watch(final()) };
}
