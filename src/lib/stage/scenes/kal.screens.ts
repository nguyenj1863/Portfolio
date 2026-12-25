import type { Fonts } from '../stipple/picture';
import type { PieceId, Reading } from './kal.line';

/** What the inspection line shows: its dashboard, and the names on its bins. */

type G = CanvasRenderingContext2D;

export const SCREEN = { w: 1300, h: 720 };
export const TAG = { w: 270, h: 85 };

const BLACK = '#0C0F0D';
const WHITE = '#F5F4EF';
const DIM = '#98A19B';
const LINE = '#262C28';
const GREEN = '#65D994';

export interface Board {
  /** pieces today */
  count: number;
  /** the last hours, oldest first, 0..1; the current one is still growing */
  hours: number[];
  reading: Reading;
}

/** the pieces as the camera draws them, in a square from -1 to 1 */
const OUTLINE: Record<PieceId, (g: G) => void> = {
  cap(g) {
    for (let i = 0; i < 48; i++) {
      const a = (Math.PI * i) / 24;
      const r = i % 2 ? 0.68 : 0.74;
      if (i) g.lineTo(r * Math.cos(a), r * Math.sin(a));
      else g.moveTo(r, 0);
    }
    g.closePath();
    g.moveTo(0.5, 0);
    g.arc(0, 0, 0.5, 0, Math.PI * 2);
  },
  battery(g) {
    g.roundRect(-0.36, -0.62, 0.72, 1.42, 0.07);
    g.moveTo(-0.36, -0.2);
    g.lineTo(0.36, -0.2);
    g.roundRect(-0.13, -0.8, 0.26, 0.18, 0.04);
  },
  flake(g) {
    [[-0.85, 0.2], [-0.52, 0.58], [0.04, 0.44], [0.5, 0.68], [0.88, 0.12], [0.55, -0.2], [0.66, -0.56], [0.06, -0.44], [-0.3, -0.68], [-0.5, -0.22]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  },
  screw(g) {
    g.roundRect(-0.42, 0.62, 0.84, 0.18, 0.06);
    g.moveTo(-0.14, 0.62);
    g.lineTo(-0.14, -0.56);
    g.lineTo(0, -0.84);
    g.lineTo(0.14, -0.56);
    g.lineTo(0.14, 0.62);
    for (let i = 0; i < 6; i++) {
      g.moveTo(-0.22, 0.42 - i * 0.18);
      g.lineTo(0.22, 0.34 - i * 0.18);
    }
  },
};

export function drawBoard(g: G, w: number, h: number, b: Board, f: Fonts) {
  g.fillStyle = BLACK;
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  // the nine lines, and which one this is
  for (let i = 1; i <= 9; i++) {
    const x = 48 + (i - 1) * 84;
    if (i === 3) {
      g.fillStyle = WHITE;
      g.beginPath();
      g.roundRect(x, 40, 64, 64, 12);
      g.fill();
    }
    g.fillStyle = i === 3 ? BLACK : DIM;
    g.textAlign = 'center';
    g.font = f.sans(i === 3 ? 750 : 550, 44);
    g.fillText(String(i), x + 32, 88);
  }
  g.textAlign = 'left';
  g.fillStyle = WHITE;
  g.font = f.sans(750, 66);
  g.fillText('Line 3', 46, 196);
  g.textAlign = 'right';
  g.font = f.sans(550, 46);
  g.fillStyle = DIM;
  g.fillText('Running', 784, 194);
  g.fillStyle = GREEN;
  g.beginPath();
  g.arc(784 - g.measureText('Running').width - 30, 179, 12, 0, Math.PI * 2);
  g.fill();
  g.textAlign = 'left';
  g.fillStyle = WHITE;
  g.font = f.sans(800, 178);
  const count = b.count.toLocaleString('en-CA');
  g.fillText(count, 38, 366);
  const wide = g.measureText(count).width;
  g.fillStyle = DIM;
  g.font = f.sans(550, 46);
  g.fillText('pieces today', 62 + wide, 362);
  // a bar for every hour; the current one is green
  const n = b.hours.length;
  const step = (736 + 14) / n;
  g.fillStyle = LINE;
  g.fillRect(48, 672, 736, 3);
  b.hours.forEach((v, i) => {
    const tall = 18 + v * 226;
    g.fillStyle = i === n - 1 ? GREEN : '#D9DBD4';
    g.beginPath();
    g.roundRect(48 + i * step, 672 - tall, step - 14, tall, [6, 6, 0, 0]);
    g.fill();
  });

  // the camera
  g.fillStyle = LINE;
  g.fillRect(836, 40, 3, h - 88);
  g.fillStyle = DIM;
  g.font = f.sans(550, 44);
  g.fillText('Camera prototype', 886, 88);
  const { kind, state } = b.reading;
  const known = state === 'known';
  const fx = 886;
  const fy = 124;
  const fw = 366;
  const fh = 312;
  g.fillStyle = '#151A17';
  g.fillRect(fx, fy, fw, fh);
  g.strokeStyle = known && kind?.plastic ? GREEN : state === 'waiting' ? '#4A534D' : WHITE;
  g.lineWidth = 7;
  g.lineJoin = 'round';
  for (const [x, y, sx, sy] of [[fx, fy, 1, 1], [fx + fw, fy, -1, 1], [fx, fy + fh, 1, -1], [fx + fw, fy + fh, -1, -1]]) {
    g.beginPath();
    g.moveTo(x + sx * 58, y + sy * 3);
    g.lineTo(x + sx * 3, y + sy * 3);
    g.lineTo(x + sx * 3, y + sy * 58);
    g.stroke();
  }
  if (kind) {
    g.save();
    g.translate(fx + fw / 2, fy + fh / 2);
    g.scale(112, 112);
    g.lineWidth = 0.062;
    g.strokeStyle = WHITE;
    g.beginPath();
    OUTLINE[kind.id](g);
    g.stroke();
    g.restore();
  }
  g.fillStyle = state === 'known' ? WHITE : DIM;
  g.font = f.sans(750, 60);
  g.fillText(known && kind ? kind.name : state === 'looking' ? 'Looking' : 'Waiting', 884, 520);
  if (known && kind) {
    const word = kind.plastic ? 'Plastic' : 'Not plastic';
    g.font = f.sans(700, 48);
    const ww = g.measureText(word).width + 48;
    g.beginPath();
    g.roundRect(887, 552, ww, 74, 12);
    if (kind.plastic) {
      g.fillStyle = GREEN;
      g.fill();
      g.fillStyle = BLACK;
    } else {
      g.strokeStyle = WHITE;
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = WHITE;
    }
    g.fillText(word, 911, 606);
  }
  g.textAlign = 'right';
  g.fillStyle = DIM;
  g.font = f.sans(500, 36);
  g.fillText('Sample data', w - 46, 684);
}

/** a bin's name; green while something is on its way to it */
export function drawTag(g: G, w: number, h: number, name: string, lit: boolean, f: Fonts) {
  g.fillStyle = lit ? '#16834C' : '#161917';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#FBFBF8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(750, 45);
  g.fillText(name, w / 2, h * 0.54);
}
