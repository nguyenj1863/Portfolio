import type { Fonts } from '../stipple/picture';

/**
 * What the factory's twenty displays show: the one dashboard, and the small
 * ones, side by side on one picture. A line looks the same wherever it is
 * shown: its number over a bar, green while it runs, amber when somebody has
 * stopped it. The curve is made up, so it has no numbers on it.
 */

type G = CanvasRenderingContext2D;

const BLACK = '#0B0E0C';
const TILE = '#19201C';
const WHITE = '#F6F5F0';
const DIM = '#7C857F';
const RULE = '#212824';
const GREEN = '#3ECF7F';
const AMBER = '#F0A63A';
const RED = '#EF6A50';

const rounded = (g: G, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};

/** what a day in a factory looks like, 0..1: it starts up, there is a break at noon */
const DAY = Array.from({ length: 41 }, (_, i) => {
  const u = i / 40;
  const up = 1 - Math.exp(-u * 11);
  const noon = 0.2 * Math.exp(-(((u - 0.52) / 0.05) ** 2));
  return up * (0.7 + 0.1 * Math.sin(u * 9 + 0.4) + 0.045 * Math.sin(u * 31) + 0.14 * u) - noon;
});

/** a curve through the first `k` (0..1) of these, over a wash of its colour */
function curve(g: G, x: number, y: number, w: number, h: number, k: number, data: readonly number[], line: number, dot = 0) {
  if (k <= 0) return;
  const last = (data.length - 1) * k;
  const at = (i: number) => {
    const j = Math.min(data.length - 2, Math.floor(i));
    return [x + (w * i) / (data.length - 1), y + h * (1 - (data[j] + (data[j + 1] - data[j]) * (i - j)))] as const;
  };
  const trace = () => {
    g.beginPath();
    g.moveTo(...at(0));
    for (let i = 1; i < last; i++) g.lineTo(...at(i));
    g.lineTo(...at(last));
  };
  const [ex, ey] = at(last);
  trace();
  g.lineTo(ex, y + h);
  g.lineTo(x, y + h);
  g.closePath();
  const wash = g.createLinearGradient(0, y, 0, y + h);
  wash.addColorStop(0, 'rgba(62, 207, 127, 0.42)');
  wash.addColorStop(1, 'rgba(62, 207, 127, 0.05)');
  g.fillStyle = wash;
  g.fill();
  trace();
  g.strokeStyle = GREEN;
  g.lineWidth = line;
  g.lineJoin = g.lineCap = 'round';
  g.stroke();
  if (!dot) return;
  g.beginPath();
  g.arc(ex, ey, dot, 0, 7);
  g.fillStyle = WHITE;
  g.fill();
  g.lineWidth = dot * 0.55;
  g.strokeStyle = BLACK;
  g.stroke();
}

export const BOARD = { w: 1000, h: 560 };

export interface Board {
  /** 0 dark .. 1 awake */
  awake: number;
  /** of each line: 0 nothing heard from it yet .. 1 there; and whether it stands still */
  lines: readonly { seen: number; stopped: boolean }[];
  /** 0..1: how far the day's curve is drawn, and what is made right now (0..1) */
  drawn: number;
  now: number;
}

export function drawBoard(g: G, b: Board, f: Fonts) {
  const { w, h } = BOARD;
  g.fillStyle = BLACK;
  g.fillRect(0, 0, w, h);
  if (b.awake <= 0) return;
  g.globalAlpha = b.awake;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = WHITE;
  g.font = f.sans(750, 62);
  g.fillText('Production', 44, 92);
  const heard = b.lines.filter((l) => l.seen > 0.5);
  const running = heard.filter((l) => !l.stopped).length;
  g.textAlign = 'right';
  g.font = f.sans(600, 46);
  const says = `${running} of 9 running`;
  g.fillText(says, w - 44, 90);
  g.beginPath();
  g.arc(w - 44 - g.measureText(says).width - 30, 74, 14, 0, 7);
  g.fillStyle = running < heard.length ? AMBER : running ? GREEN : DIM;
  g.fill();
  // the day
  const [x, y, cw, ch] = [44, 138, w - 88, 250];
  g.fillStyle = RULE;
  for (let i = 0; i < 4; i++) g.fillRect(x, y + (ch * i) / 3 - 1.5, cw, 3);
  const data = DAY.slice();
  // (its last bit is what the lines do right now)
  for (let i = 0; i < 4; i++) data[data.length - 1 - i] = data[data.length - 1 - i] * (1 - (1 - b.now) * [1, 0.92, 0.6, 0.2][i]);
  curve(g, x, y, cw, ch, b.drawn, data, 9, 15);
  // the nine lines
  const [cell, gap] = [88, 15];
  b.lines.forEach((l, i) => {
    const cx = 44 + i * (cell + gap);
    g.fillStyle = TILE;
    rounded(g, cx, 422, cell, 98, 12);
    g.fill();
    tile(g, f, i, cx, 422, cell, 98, l.seen, l.stopped);
  });
  g.globalAlpha = 1;
}

/** a line's number over its bar */
function tile(g: G, f: Fonts, i: number, x: number, y: number, w: number, h: number, seen: number, stopped: boolean) {
  g.textAlign = 'center';
  g.font = f.sans(750, h * 0.56);
  g.fillStyle = seen > 0.5 && !stopped ? WHITE : DIM;
  g.fillText(String(i + 1), x + w / 2, y + h * 0.6);
  g.fillStyle = RULE;
  rounded(g, x + w * 0.16, y + h * 0.75, w * 0.68, h * 0.11, h * 0.055);
  g.fill();
  if (seen <= 0) return;
  g.fillStyle = stopped ? AMBER : GREEN;
  rounded(g, x + w * 0.16, y + h * 0.75, w * 0.68 * (stopped ? 0.3 : seen), h * 0.11, h * 0.055);
  g.fill();
}

// ---------------------------------------------------------------------------
// the small ones
// ---------------------------------------------------------------------------
/** the picture they share: columns, rows, and how large one of its fields is */
export const SHEET = { cols: 8, rows: 4, w: 160, h: 120 };
/** which field shows what */
export const FIELD = { line: 0, stopped: 9, small: 18, yes: 28, no: 29, look: 30 } as const;
/** of the ten small displays: how much wider than tall each is (build_kal.py: SMALL) */
const WIDE = [1.7, 1, 1.47, 1.47, 1.48, 1.48, 1.32, 1.18, 1.43, 1.43];

export function drawSheet(g: G, f: Fonts, time: Date) {
  const field = (n: number, wide: number, draw: (w: number, h: number) => void) => {
    g.save();
    g.translate((n % SHEET.cols) * SHEET.w, Math.floor(n / SHEET.cols) * SHEET.h);
    g.beginPath();
    g.rect(0, 0, SHEET.w, SHEET.h);
    g.clip();
    g.fillStyle = BLACK;
    g.fillRect(0, 0, SHEET.w, SHEET.h);
    // drawn a hundred units high, whatever its shape
    g.scale(SHEET.w / (wide * 100), SHEET.h / 100);
    g.textBaseline = 'alphabetic';
    draw(wide * 100, 100);
    g.restore();
  };
  for (let i = 0; i < 9; i++) {
    field(FIELD.line + i, 1.38, (w, h) => tile(g, f, i, 0, 2, w, h, 1, false));
    field(FIELD.stopped + i, 1.38, (w, h) => tile(g, f, i, 0, 2, w, h, 1, true));
  }
  const bars = (w: number, n: number, x: number, y: number, h: number) => {
    const step = (w - 2 * x) / n;
    for (let i = 0; i < n; i++) {
      const k = 0.55 + 0.4 * Math.abs(Math.sin(i * 2.4 + 0.7));
      g.fillStyle = GREEN;
      rounded(g, x + i * step + step * 0.14, y + h * (1 - k), step * 0.72, h * k, 3);
      g.fill();
    }
  };
  const small: ((w: number, h: number) => void)[] = [
    (w) => bars(w, 9, 12, 14, 72),
    (w) => curve(g, 10, 16, w - 20, 68, 1, DAY, 6),
    (w) => bars(w, 5, 14, 18, 64),
    // a dial
    (w) => {
      g.lineCap = 'round';
      g.lineWidth = 14;
      g.strokeStyle = RULE;
      g.beginPath();
      g.arc(w / 2, 60, 36, Math.PI, 0);
      g.stroke();
      g.strokeStyle = GREEN;
      g.beginPath();
      g.arc(w / 2, 60, 36, Math.PI, Math.PI * 1.72);
      g.stroke();
    },
    // the time it is
    (w) => {
      g.textAlign = 'center';
      g.fillStyle = WHITE;
      g.font = f.sans(750, 52);
      g.fillText(`${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`, w / 2, 68);
    },
    (w) => curve(g, 12, 16, w - 24, 68, 1, DAY, 6),
    // how full the silo is
    (w) => {
      g.fillStyle = RULE;
      rounded(g, w / 2 - 24, 12, 48, 76, 8);
      g.fill();
      g.fillStyle = GREEN;
      rounded(g, w / 2 - 24, 34, 48, 54, 8);
      g.fill();
    },
    () => {},
    (w) => bars(w, 6, 14, 18, 64),
    (w) => curve(g, 12, 16, w - 24, 68, 1, DAY.map((v, i) => 0.25 + 0.6 * v * (0.8 + 0.2 * Math.sin(i))), 6),
  ];
  small.forEach((draw, i) => field(FIELD.small + i, WIDE[i], draw));
  // what the camera makes of a piece
  const sign = (n: number, color: string, points: [number, number][][]) =>
    field(n, WIDE[7], (w) => {
      g.strokeStyle = color;
      g.lineWidth = 17;
      g.lineCap = g.lineJoin = 'round';
      for (const line of points) {
        g.beginPath();
        line.forEach(([x, y], i) => (i ? g.lineTo(w / 2 + x, 50 + y) : g.moveTo(w / 2 + x, 50 + y)));
        g.stroke();
      }
    });
  sign(FIELD.yes, GREEN, [[[-29, 3], [-8, 24], [31, -21]]]);
  sign(FIELD.no, RED, [[[-23, -23], [23, 23]], [[23, -23], [-23, 23]]]);
  sign(FIELD.look, DIM, [[[-30, 0], [-30, 0]], [[0, 0], [0, 0]], [[30, 0], [30, 0]]]);
}

/** the yellow plate of the main switch: off is at the left, on is up */
export const PLATE = { w: 300, h: 300 };
export function drawPlate(g: G, f: Fonts) {
  g.fillStyle = '#F2BE2E';
  g.fillRect(0, 0, 300, 300);
  g.strokeStyle = 'rgba(40, 28, 0, 0.35)';
  g.lineWidth = 3;
  rounded(g, 8, 8, 284, 284, 10);
  g.stroke();
  g.fillStyle = '#1B1708';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.font = f.sans(800, 40);
  // (the handle turns about a point 12 mm under the plate's middle)
  g.fillText('ON', 150, 34);
  g.save();
  g.translate(30, 168);
  g.rotate(-Math.PI / 2);
  g.fillText('OFF', 0, 0);
  g.restore();
}
