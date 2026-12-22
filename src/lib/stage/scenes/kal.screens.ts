import type { Fonts } from '../stipple/picture';

/** What is printed and shown on the recycling line: the dashboard, stickers, the belt's rubber. */

type G = CanvasRenderingContext2D;

export const SCREEN = { w: 758, h: 558 };
export const TAG = { w: 460, h: 160 };

const BLACK = '#0B0E0C';
const WHITE = '#F5F4EF';
const DIM = '#97A09A';
const GREEN = '#26D980';

export interface Board {
  /** 1..9 */
  line: number;
  count: number;
  running: boolean;
  /** 0..1, oldest first */
  trend: number[];
  /** something just happened */
  note: { title: string; text: string } | null;
}

function round(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** the largest size at which a text fits */
function fit(g: G, text: string, font: (px: number) => string, px: number, width: number) {
  g.font = font(px);
  const w = g.measureText(text).width;
  if (w > width) g.font = font(Math.floor((px * width) / w));
}

export function drawBoard(g: G, w: number, h: number, b: Board, f: Fonts) {
  g.fillStyle = BLACK;
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  if (b.note) {
    g.fillStyle = GREEN;
    g.fillRect(0, 0, w, 178);
    g.fillStyle = BLACK;
    g.textAlign = 'left';
    fit(g, b.note.title, (px) => f.sans(800, px), 82, w - 72);
    g.fillText(b.note.title, 36, 90);
    fit(g, b.note.text, (px) => f.mono(600, px), 44, w - 72);
    g.fillText(b.note.text, 38, 146);
  } else {
    g.textAlign = 'left';
    g.fillStyle = WHITE;
    g.font = f.sans(800, 72);
    g.fillText(`Line ${b.line}`, 34, 88);
    g.fillStyle = b.running ? GREEN : DIM;
    g.beginPath();
    g.arc(50, 134, 12, 0, Math.PI * 2);
    g.fill();
    g.font = f.mono(500, 38);
    g.fillText(b.running ? 'Running' : 'Stopped', 76, 147);
    g.textAlign = 'right';
    g.fillStyle = WHITE;
    g.font = f.sans(800, 122);
    g.fillText(b.count.toLocaleString('en-CA'), w - 34, 108);
    g.fillStyle = DIM;
    g.font = f.mono(500, 38);
    g.fillText('pieces', w - 36, 155);
  }
  // the chart: the bars stand in front of it
  g.strokeStyle = 'rgba(245, 244, 239, 0.13)';
  g.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const y = 212 + i * 80;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  const n = b.trend.length;
  if (n > 1) {
    const X = (i: number) => 20 + ((w - 48) * i) / (n - 1);
    const Y = (v: number) => 470 - v * 262;
    g.strokeStyle = GREEN;
    g.lineWidth = 7;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    b.trend.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
    g.stroke();
    g.fillStyle = WHITE;
    g.beginPath();
    g.arc(X(n - 1), Y(b.trend[n - 1]), 11, 0, Math.PI * 2);
    g.fill();
  }
}

/** what a piece is, shown under it while somebody looks at it */
export function drawTag(g: G, w: number, h: number, name: string, verdict: string, plastic: boolean, f: Fonts) {
  round(g, 2, 2, w - 4, h - 4, 14);
  g.fillStyle = '#FBFBF8';
  g.fill();
  g.fillStyle = plastic ? '#1DB56A' : BLACK;
  round(g, 2, 2, 16, h - 4, [14, 0, 0, 14] as unknown as number);
  g.fill();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = BLACK;
  fit(g, name, (px) => f.sans(750, px), 62, w - 76);
  g.fillText(name, 44, 76);
  g.fillStyle = plastic ? '#0C7D45' : '#3A403C';
  fit(g, verdict, (px) => f.mono(500, px), 40, w - 76);
  g.fillText(verdict, 45, 128);
}

/** one stretch of the belt: ribs across it, and an arrow so that it can be seen to move */
export function drawBelt(g: G, w: number, h: number) {
  g.fillStyle = '#1C201D';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) {
    const x = (i * w) / 4;
    g.fillStyle = '#0E110F';
    g.fillRect(x + 13, 0, 5, h);
    g.fillStyle = '#3B423D';
    g.fillRect(x + 4, 0, 9, h);
    g.fillStyle = '#5A635C';
    g.fillRect(x + 4, 0, 3, h);
  }
  g.strokeStyle = '#6E7971';
  g.lineWidth = 9;
  g.lineJoin = 'miter';
  for (const y of [h * 0.1, h * 0.9]) {
    g.beginPath();
    g.moveTo(w * 0.34, y - 13);
    g.lineTo(w * 0.42, y);
    g.lineTo(w * 0.34, y + 13);
    g.stroke();
  }
}

/** the coated glass of a lens */
export function drawLens(g: G, w: number, h: number) {
  const c = w / 2;
  g.fillStyle = '#050706';
  g.fillRect(0, 0, w, h);
  const ring = (r: number, inner: string, outer: string) => {
    const grad = g.createRadialGradient(c - r * 0.18, c - r * 0.22, r * 0.1, c, c, r);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.fill();
  };
  ring(c * 0.98, '#16201B', '#070A08');
  ring(c * 0.8, '#1E4B39', '#0B1712');
  ring(c * 0.62, '#0D2A20', '#122E3A');
  ring(c * 0.44, '#050807', '#0D1D18');
  g.globalCompositeOperation = 'lighter';
  const spot = (x: number, y: number, r: number, rgb: string, a: number) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb}, ${a})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  spot(c * 0.62, c * 0.56, c * 0.36, '210, 255, 232', 0.75);
  spot(c * 0.6, c * 0.52, c * 0.14, '255, 255, 255', 0.95);
  spot(c * 1.34, c * 1.4, c * 0.4, '38, 217, 128', 0.5);
  spot(c * 1.42, c * 1.46, c * 0.12, '190, 255, 220', 0.8);
  g.globalCompositeOperation = 'source-over';
}

/** a strip of tape with a word on it */
export function drawTape(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#EFE8D2';
  g.beginPath();
  // torn ends
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  for (let i = 1; i <= 6; i++) g.lineTo(w - (i % 2 ? 7 : 0), (h * i) / 6);
  g.lineTo(0, h);
  for (let i = 5; i >= 0; i--) g.lineTo(i % 2 ? 7 : 0, (h * i) / 6);
  g.fill();
  g.fillStyle = '#1A1E1B';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.mono(600, h * 0.62);
  g.fillText('PROTOTYPE', w / 2, h * 0.54);
}

export function drawPlate(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#F2F1EB';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#121513';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.mono(600, h * 0.4);
  g.fillText('DISPLAY 14 OF 20', w / 2, h * 0.54);
}
