import { backOut, clamp01, inOut, smooth, win } from './motion.ts';

/**
 * The one thing that happens on Aasha's landscape: a woman beside the houses
 * writes a message, it goes over the hills and the river as a thread, a light
 * goes on in the clinic, and an answer comes back along the same thread. When
 * she has read it, she lets go a little.
 *
 * All of it is a function of the time since it began, so that any moment can
 * be shown directly.
 */

/** when (s) */
export const T = {
  /** the message comes up over the house */
  written: 0.35,
  /** it leaves, and reaches the clinic */
  sent: 1.05,
  there: 3.95,
  /** the light is on */
  lit: 4.75,
  /** the answer leaves, and is home */
  answered: 5.15,
  home: 7.35,
  /** it has been read */
  read: 11.2,
  /** the thread is drawn in after the last of it, and all is quiet */
  over: 14.6,
  quiet: 15.9,
} as const;

/** how long nothing happens before somebody writes again (s) */
export const REST = 1.6;

/** a small thing that comes up, stays and goes */
const shown = (t: number, from: number, to: number) => {
  const up = win(t, from, from + 0.46);
  return up < 1 ? Math.max(0, backOut(up, 1.5)) : 1 - smooth(win(t, to, to + 0.3));
};

/** how large the message is (0 nothing, 1 all of it) */
export const message = (t: number) => shown(t, T.written, T.home - 0.24);

/** and the answer */
export const answer = (t: number) => shown(t, T.home, T.read);

/** how far the front of the thread has come from the house (0) to the clinic (1) */
export const front = (t: number) => {
  const u = win(t, T.sent, T.there);
  // it is thrown from one post to the next, never quite evenly
  return 0.55 * inOut(u) + 0.45 * u;
};

/** and from where on it is still there: it is drawn in at the clinic */
export const back = (t: number) => inOut(win(t, T.over, T.quiet));

/** where the answer is on the thread (1 at the clinic, 0 at home); null: not on its way */
export const reply = (t: number) => (t > T.answered && t < T.home ? 1 - (0.6 * inOut(win(t, T.answered, T.home)) + 0.4 * win(t, T.answered, T.home)) : null);

/** the light in the clinic, 0..1 */
export const light = (t: number) => smooth(win(t, T.there, T.lit)) * (1 - 0.999 * smooth(win(t, T.over - 0.4, T.quiet)));

/** how much the woman who wrote has let go: she stands over her phone (0) until she has read the answer (1) */
export const ease = (t: number) => smooth(win(t, T.home + 0.45, T.home + 2.25)) * (1 - smooth(win(t, T.over, T.quiet)));

/** how bright the phone in her hand is, 0..1: brighter as she writes, and when the answer is there */
export const glow = (t: number) => {
  const lit = (from: number, to: number) => smooth(win(t, from, from + 0.3)) * (1 - smooth(win(t, to, to + 0.9)));
  return 0.35 + 0.65 * Math.max(lit(T.written - 0.3, T.sent + 0.35), lit(T.home - 0.1, T.read - 1));
};

/** the moment that says it all, for whoever wants nothing to move */
export const STILL = (T.lit + T.answered) / 2;

/** a point on a line of points [x, y, z, x, y, z, ...], `u` of the way along it; `lengths` from `measure` */
export function along(way: readonly number[], lengths: readonly number[], u: number, out: { x: number; y: number; z: number }) {
  const want = clamp01(u) * lengths[lengths.length - 1];
  let i = 1;
  while (i < lengths.length - 1 && lengths[i] < want) i++;
  const k = (want - lengths[i - 1]) / Math.max(1e-9, lengths[i] - lengths[i - 1]);
  const a = (i - 1) * 3;
  out.x = way[a] + (way[a + 3] - way[a]) * k;
  out.y = way[a + 1] + (way[a + 4] - way[a + 1]) * k;
  out.z = way[a + 2] + (way[a + 5] - way[a + 2]) * k;
  return out;
}

/** how far along the line each of its points is (m) */
export function measure(way: readonly number[]) {
  const out = [0];
  for (let i = 3; i < way.length; i += 3) out.push(out[out.length - 1] + Math.hypot(way[i] - way[i - 3], way[i + 1] - way[i - 2], way[i + 2] - way[i - 1]));
  return out;
}
