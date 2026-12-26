import { TECH_ACTIVE } from '../palette';
import type { Fonts } from '../stipple/picture';

/** What is printed and shown on the sorting line: the dashboard, stickers, the belt's rubber. */

type G = CanvasRenderingContext2D;

/** the dashboard: a millimetre of it is a unit, so what is drawn can stand right behind the bars in front of it */
export const SCREEN = { w: 758, h: 558 };
export const TAG = { w: 460, h: 150 };
/** how high a full bar reaches on it */
export const FULL_BAR = 320;

const BLACK = '#0B0C0B';
const WHITE = '#F6F6F2';
const DIM = '#A4A9A5';
const INK = '#16181A';

export interface Board {
  /** 1..9 */
  line: number;
  count: number;
  state: 'running' | 'stopped' | 'scan';
  /** the piece that is being looked at, once it is known what it is */
  piece: { name: string; plastic: boolean; verdict: string } | null;
  /** pieces a minute, oldest first */
  graph: readonly number[];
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

/** a filled mark with a tick for plastic, an empty one with a cross for everything else */
function mark(g: G, x: number, y: number, s: number, plastic: boolean, ink: string) {
  round(g, x, y, s, s, s * 0.22);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (plastic) {
    g.fillStyle = TECH_ACTIVE;
    g.fill();
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = s * 0.13;
    g.beginPath();
    g.moveTo(x + s * 0.27, y + s * 0.53);
    g.lineTo(x + s * 0.44, y + s * 0.69);
    g.lineTo(x + s * 0.74, y + s * 0.33);
    g.stroke();
    return;
  }
  g.strokeStyle = ink;
  g.lineWidth = s * 0.09;
  g.stroke();
  g.lineWidth = s * 0.11;
  g.beginPath();
  g.moveTo(x + s * 0.32, y + s * 0.32);
  g.lineTo(x + s * 0.68, y + s * 0.68);
  g.moveTo(x + s * 0.68, y + s * 0.32);
  g.lineTo(x + s * 0.32, y + s * 0.68);
  g.stroke();
}

export function drawBoard(g: G, w: number, h: number, b: Board, f: Fonts) {
  g.fillStyle = BLACK;
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  // what lies under the camera
  const wide = w - 262;
  g.fillStyle = WHITE;
  if (b.piece) {
    fit(g, b.piece.name, (px) => f.sans(700, px), 82, wide);
    g.fillText(b.piece.name, 36, 96);
    mark(g, 38, 122, 44, b.piece.plastic, WHITE);
    g.fillStyle = WHITE;
    g.font = f.mono(500, 46);
    g.fillText(b.piece.verdict, 98, 160);
  } else {
    g.fillStyle = DIM;
    g.font = f.sans(600, 82);
    g.fillText(b.state === 'scan' ? 'Inspecting' : b.state === 'stopped' ? 'Stopped' : 'Ready', 36, 96);
  }
  // the line it is about, and how much went over it
  g.textAlign = 'right';
  g.fillStyle = DIM;
  g.font = f.mono(500, 42);
  g.fillText(`Line ${b.line}`, w - 36, 68);
  g.fillStyle = WHITE;
  g.font = f.sans(700, 104);
  g.fillText(String(b.count), w - 34, 166);
  // the chart: the bars stand in front of it
  const base = h - 4;
  g.strokeStyle = 'rgba(246, 246, 242, 0.14)';
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const y = base - (FULL_BAR * i) / 4;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  const n = b.graph.length;
  const X = (i: number) => (w * i) / (n - 1);
  const Y = (v: number) => base - 26 - Math.min(1, v / 26) * (FULL_BAR - 34);
  g.strokeStyle = TECH_ACTIVE;
  g.lineWidth = 7;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  b.graph.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
  g.stroke();
}

/** what a piece is, under it while somebody has it in their hands */
export function drawTag(g: G, w: number, h: number, name: string, verdict: string, plastic: boolean, f: Fonts) {
  round(g, 2, 2, w - 4, h - 4, 10);
  g.fillStyle = WHITE;
  g.fill();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = INK;
  fit(g, name, (px) => f.sans(700, px), 56, w - 64);
  g.fillText(name, 32, 68);
  mark(g, 33, 88, 32, plastic, INK);
  g.fillStyle = '#4A4F4B';
  g.font = f.mono(500, 34);
  g.fillText(verdict, 78, 116);
}

/** one stretch of the belt: ribs across it, and an arrow so that it can be seen to move */
export function drawBelt(g: G, w: number, h: number) {
  g.fillStyle = '#1B1E1C';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) {
    const x = (i * w) / 4;
    g.fillStyle = '#0E100F';
    g.fillRect(x + 13, 0, 5, h);
    g.fillStyle = '#373C39';
    g.fillRect(x + 4, 0, 9, h);
    g.fillStyle = '#565C58';
    g.fillRect(x + 4, 0, 3, h);
  }
  g.strokeStyle = '#7B827D';
  g.lineWidth = 7;
  g.lineJoin = 'miter';
  for (const y of [h * 0.1, h * 0.9]) {
    g.beginPath();
    g.moveTo(w * 0.34, y - 12);
    g.lineTo(w * 0.42, y);
    g.lineTo(w * 0.34, y + 12);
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
  ring(c * 0.98, '#181C1A', '#070908');
  ring(c * 0.8, '#1C332A', '#0B110E');
  ring(c * 0.62, '#0F211A', '#131C1E');
  ring(c * 0.44, '#050706', '#0C1412');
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
  spot(c * 0.62, c * 0.56, c * 0.36, '226, 240, 232', 0.7);
  spot(c * 0.6, c * 0.52, c * 0.14, '255, 255, 255', 0.95);
  spot(c * 1.34, c * 1.4, c * 0.4, '30, 120, 78', 0.4);
  spot(c * 1.42, c * 1.46, c * 0.12, '210, 236, 222', 0.6);
  g.globalCompositeOperation = 'source-over';
}

/** a strip of tape with a word on it: the sorting never was more than that */
export function drawTape(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#ECEBE4';
  g.beginPath();
  // torn ends
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  for (let i = 1; i <= 6; i++) g.lineTo(w - (i % 2 ? 7 : 0), (h * i) / 6);
  g.lineTo(0, h);
  for (let i = 5; i >= 0; i--) g.lineTo(i % 2 ? 7 : 0, (h * i) / 6);
  g.fill();
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.mono(600, h * 0.62);
  g.fillText('PROTOTYPE', w / 2, h * 0.54);
}

export function drawPlate(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#F1F0EB';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.mono(600, h * 0.4);
  g.fillText('DISPLAY 14 OF 20', w / 2, h * 0.54);
}
