/**
 * One request at the help desk, from the moment it comes up on the small
 * screen until it has its green mark: everything the workstation and the
 * headset do is a function of the time since then, so any moment of it can be
 * shown directly, and nothing can get out of step.
 */
import { clamp01, easeOut, smooth, win } from './motion.ts';

/** the kinds of things people called about, and what is typed to put them right */
export const REQUESTS = [
  { says: 'Account locked', types: 'unlock' },
  { says: 'MFA reset', types: 'reset' },
  { says: 'Wi-Fi connection', types: 'connect' },
  { says: 'Excel support', types: 'sumif' },
] as const;

/** seconds: the request comes up, the microphone is on, somebody speaks, something is typed, it is done, the microphone is off, and it has all been still for a while */
export const T = { comes: 0, lamp: 0.55, voice: 0.95, hush: 3.55, types: 3.0, stroke: 0.2, done: 5.05, off: 6.1, end: 11.5 };

/** 0..1: how far the new request has taken the place of the last one */
export const came = (t: number) => easeOut(win(t, T.comes, T.comes + 0.6));

/** 0..1: the green light on the microphone */
export const lamp = (t: number) => smooth(win(t, T.lamp, T.lamp + 0.18)) * (1 - smooth(win(t, T.off, T.off + 0.5)));

/** 0..1: how much of the tick is drawn */
export const tick = (t: number) => smooth(win(t, T.done, T.done + 0.42));

/** how many bars the voice is drawn with */
export const BARS = 44;

const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** 0..1: how loud the voice is at bar `i` of request `n`: words with breath between them, and syllables in the words */
export function loud(n: number, i: number) {
  const u = i / (BARS - 1);
  const words = 0.5 + 0.5 * Math.sin(u * (17 + 3 * chance(n)) + chance(n + 9) * 6.3);
  const beat = 0.45 + 0.55 * Math.abs(Math.sin(i * (0.78 + 0.2 * chance(n + 3)) + n));
  const ends = smooth(clamp01(u / 0.08)) * smooth(clamp01((1 - u) / 0.14));
  return clamp01((0.12 + 0.95 * smooth(words)) * beat * (0.62 + 0.38 * chance(i * 3.7 + n * 17)) * ends);
}

/** 0..1: how high bar `i` stands: a dot until the voice comes to it, and then it stays */
export function bar(n: number, i: number, t: number) {
  const at = T.voice + ((T.hush - T.voice) * i) / BARS;
  return loud(n, i) * easeOut(win(t, at, at + 0.22));
}

/** 0..1: how loud it is right now */
export function speaks(n: number, t: number) {
  const x = ((t - T.voice) / (T.hush - T.voice)) * BARS;
  if (x <= 0 || x >= BARS - 1) return 0;
  const i = Math.floor(x);
  return loud(n, i) + (loud(n, i + 1) - loud(n, i)) * (x - i);
}

// ---------------------------------------------------------------------------
// the keyboard
// ---------------------------------------------------------------------------
export interface Key {
  /** its middle, from the middle of the keyboard, in keys; how many keys wide */
  x: number;
  z: number;
  w: number;
  /** the letter on it, if it has one */
  ch: string;
}

const ROWS: [string, number[]][] = [
  ['`1234567890-= ', [...Array(13).fill(1), 2]],
  [' qwertyuiop[]\\', [1.5, ...Array(12).fill(1), 1.5]],
  [" asdfghjkl;'\n", [1.75, ...Array(11).fill(1), 2.25]],
  [' zxcvbnm,./ ', [2.25, ...Array(10).fill(1), 2.75]],
  ['        ', [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]],
];
export const WIDE = 15;
export const DEEP = ROWS.length;

export const KEYS: Key[] = ROWS.flatMap(([letters, widths], r) => {
  let x = -WIDE / 2;
  return widths.map((w, i) => {
    x += w;
    return { x: x - w / 2, z: r - (DEEP - 1) / 2, w, ch: letters[i].trim() || (letters[i] === '\n' ? '\n' : '') };
  });
});

const keyOf = (ch: string) => KEYS.findIndex((k) => k.ch === ch);

/** which keys go down for a request, and when: a hand isn't a metronome */
export const STROKES = REQUESTS.map(({ types }, n) => {
  let t = T.types;
  return [...types, '\n'].map((ch, i) => {
    const at = t;
    t += 0.2 + 0.1 * chance(n * 11 + i) + (ch === '\n' ? 0 : 0);
    return { key: keyOf(ch), at };
  });
});

/** 0..1: how far a stroke has a key down */
export function stroke(at: number, t: number) {
  const s = t - at;
  if (s <= 0 || s >= T.stroke) return 0;
  return s < 0.06 ? easeOut(s / 0.06) : 1 - smooth((s - 0.06) / (T.stroke - 0.06));
}
