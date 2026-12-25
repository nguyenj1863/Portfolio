/**
 * What the chalk writes on the board, and the way its tip takes.
 *
 * Every letter is a few strokes, as a hand would draw them: points in units of
 * the height of an x, the line it stands on at y = 0. A stroke runs smoothly
 * through its points; with '|' in front it goes straight from one to the next.
 *
 * Pure and framework-free (tested in tests/classroom.test.mjs).
 */

export type Lang = 'python' | 'javascript' | 'java' | 'c';

/** one loop, in the four languages it was taught in */
export const LOOPS: { id: Lang; name: string; lines: [string, string] }[] = [
  { id: 'python', name: 'Python', lines: ['for toy in toys:', '  toy.move()'] },
  { id: 'javascript', name: 'JavaScript', lines: ['for (let t of toys)', '  t.move();'] },
  { id: 'java', name: 'Java', lines: ['for (Toy t : toys)', '  t.move();'] },
  { id: 'c', name: 'C', lines: ['for (i = 0; i < 3; i++)', '  move(toys[i]);'] },
];

const HAND: Record<string, [width: number, ...strokes: string[]]> = {
  ' ': [0.52],
  f: [0.6, '.66,1.56 .5,1.74 .33,1.6 .28,1.2 .27,.6 .27,0', '|.02,.98 .58,1.02'],
  o: [0.86, '.6,.95 .38,1.01 .13,.82 .06,.45 .2,.08 .47,0 .74,.2 .8,.58 .66,.9 .44,1'],
  r: [0.58, '|.1,1.02 .1,0', '.1,.6 .22,.86 .4,1.01 .58,.95'],
  t: [0.6, '.3,1.5 .28,.9 .28,.34 .36,.06 .6,.06', '|.03,1 .58,1.03'],
  y: [0.76, '|.04,1.01 .4,.08', '.74,1.02 .46,.24 .24,-.38 .06,-.62 -.1,-.6'],
  i: [0.24, '|.12,1 .12,0', '|.12,1.42 .125,1.45'],
  n: [0.8, '|.1,1.02 .1,0', '.1,.58 .24,.86 .46,1.02 .66,.9 .72,.6 .72,0'],
  s: [0.7, '.6,.86 .42,1.01 .19,.95 .11,.74 .27,.58 .5,.46 .63,.26 .5,.05 .27,0 .06,.14'],
  m: [1.2, '|.1,1.02 .1,0', '.1,.58 .22,.88 .4,1.02 .56,.9 .6,.6 .6,0', '.6,.58 .72,.88 .9,1.02 1.06,.9 1.1,.6 1.1,0'],
  v: [0.74, '|.04,1.02 .37,.02 .72,1.03'],
  e: [0.78, '.08,.52 .42,.54 .71,.6 .66,.87 .43,1.01 .18,.87 .06,.5 .2,.13 .45,0 .73,.14'],
  l: [0.34, '.13,1.7 .12,1 .12,.32 .19,.05 .36,.05'],
  T: [1.0, '|.02,1.58 .98,1.61', '|.5,1.6 .49,0'],
  '(': [0.48, '.44,1.78 .2,1.36 .1,.76 .18,.12 .42,-.36'],
  ')': [0.48, '.06,1.78 .3,1.36 .4,.76 .32,.12 .08,-.36'],
  '[': [0.46, '|.42,1.72 .1,1.71 .1,-.26 .42,-.25'],
  ']': [0.46, '|.04,1.72 .36,1.71 .36,-.26 .04,-.25'],
  ':': [0.26, '|.12,.84 .125,.87', '|.12,.12 .125,.15'],
  ';': [0.28, '|.15,.84 .155,.87', '.16,.14 .15,-.06 .02,-.3'],
  '.': [0.26, '|.12,.03 .125,.06'],
  '=': [0.82, '|.06,.74 .76,.77', '|.06,.36 .76,.39'],
  '<': [0.8, '|.74,1.02 .08,.57 .74,.12'],
  '+': [0.8, '|.4,.92 .4,.22', '|.06,.57 .74,.58'],
  0: [0.84, '.5,1.58 .24,1.46 .08,.96 .1,.38 .32,.02 .62,.12 .77,.62 .72,1.24 .5,1.58 .4,1.58'],
  3: [0.8, '.1,1.4 .34,1.6 .62,1.48 .6,1.08 .3,.88', '.3,.88 .64,.76 .74,.42 .54,.06 .28,-.01 .05,.16'],
};

/** between two letters (x-heights) */
const GAP = 0.27;
/** from line to line */
const LEAD = 3.0;

/** where it writes, from the middle of the slate (m), and the height of an x when there is room for it */
export const FIELD = { w: 1.2, x: 0.074, left: -0.61 };
/** how fast the tip moves with the chalk down, and lifted (m/s) */
const SPEED = 3.4;
const LIFTED = 5.2;
/** how long a dot takes (s) */
const DOT = 0.02;

export interface Stroke {
  /** its points (m, from the middle of the slate) */
  at: [number, number][];
  /** when it begins and ends (s) */
  t0: number;
  t1: number;
}

export interface Writing {
  strokes: Stroke[];
  /** all of it takes this long (s) */
  time: number;
  /** the height of an x (m) */
  x: number;
}

const read = (s: string): [number, number][] =>
  s
    .replace('|', '')
    .split(' ')
    .map((p) => p.split(',').map(Number) as [number, number]);

/** a smooth line through points (Catmull-Rom), eight pieces from one to the next */
function curve(p: [number, number][]): [number, number][] {
  const out: [number, number][] = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}

const wide = (line: string) => [...line].reduce((w, c) => w + HAND[c][0] + GAP, -GAP);

/** a hand isn't a machine: the same for the same place, always small */
const slip = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

export const write = (lines: readonly string[]): Writing => {
  const x = Math.min(FIELD.x, FIELD.w / Math.max(...lines.map(wide)));
  const strokes: Stroke[] = [];
  // the first line's x stand a little over the middle, whatever its size
  const top = (((lines.length - 1) * LEAD - 1) / 2) * x;
  let t = 0;
  let last: [number, number] | null = null;
  lines.forEach((line, row) => {
    let pen = 0;
    [...line].forEach((c, k) => {
      const [w, ...parts] = HAND[c];
      const n = row * 40 + k;
      const lift = slip(n) * 0.045;
      const tilt = slip(n + 0.5) * 0.025;
      for (const s of parts) {
        const pts = s[0] === '|' ? read(s) : curve(read(s));
        const at = pts.map(([px, py]): [number, number] => [FIELD.left + (pen + px + py * (0.07 + tilt)) * x, top - row * LEAD * x + (py + lift) * x]);
        if (last) t += Math.hypot(at[0][0] - last[0], at[0][1] - last[1]) / LIFTED;
        let l = 0;
        for (let i = 1; i < at.length; i++) l += Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]);
        const t0 = t;
        t += Math.max(DOT, l / SPEED);
        strokes.push({ at, t0, t1: t });
        last = at[at.length - 1];
      }
      pen += w + GAP;
    });
  });
  return { strokes, time: t, x };
};

export interface Tip {
  x: number;
  y: number;
  /** the chalk is on the board */
  down: boolean;
}

/** where the chalk is at a time of the writing */
export function tip(w: Writing, t: number, out: Tip): Tip {
  const { strokes } = w;
  let i = 0;
  while (i < strokes.length - 1 && t >= strokes[i + 1].t0) i++;
  const s = strokes[i];
  const [first, end] = [s.at[0], s.at[s.at.length - 1]];
  if (t <= s.t0) return Object.assign(out, { x: first[0], y: first[1], down: false });
  if (t >= s.t1) {
    const next = strokes[i + 1];
    if (!next) return Object.assign(out, { x: end[0], y: end[1], down: false });
    const k = (t - s.t1) / Math.max(1e-6, next.t0 - s.t1);
    return Object.assign(out, { x: end[0] + (next.at[0][0] - end[0]) * k, y: end[1] + (next.at[0][1] - end[1]) * k, down: false });
  }
  // along the stroke, by its points (they lie close together)
  const k = ((t - s.t0) / (s.t1 - s.t0)) * (s.at.length - 1);
  const j = Math.min(s.at.length - 2, Math.floor(k));
  const f = k - j;
  return Object.assign(out, { x: s.at[j][0] + (s.at[j + 1][0] - s.at[j][0]) * f, y: s.at[j][1] + (s.at[j + 1][1] - s.at[j][1]) * f, down: true });
}

type G = Pick<CanvasRenderingContext2D, 'clearRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'stroke' | 'lineCap' | 'lineJoin' | 'lineWidth' | 'strokeStyle'>;

/**
 * Draws all of it at once, each place with the time at which the chalk gets
 * there (0..1, as a grey); the slate shows what is older than now.
 */
export function drawWriting(g: G, w: number, h: number, writing: Writing, slate: { w: number; h: number }, thick: number) {
  const k = w / slate.w;
  g.clearRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  for (const s of writing.strokes) {
    const n = s.at.length - 1;
    // the chalk wears down, and it isn't pressed as hard everywhere
    for (let i = 0; i < n; i++) {
      const t = s.t0 + ((s.t1 - s.t0) * (i + 0.5)) / n;
      const v = Math.round((t / writing.time) * 255);
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.lineWidth = thick * k * (0.94 + 0.12 * Math.sin(i * 0.9 + s.t0 * 40));
      g.beginPath();
      g.moveTo(w / 2 + s.at[i][0] * k, h / 2 - s.at[i][1] * k);
      g.lineTo(w / 2 + s.at[i + 1][0] * k, h / 2 - s.at[i + 1][1] * k);
      g.stroke();
    }
  }
}
