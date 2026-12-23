import type { Fonts } from '../stipple/picture';
import { CRYSTAL } from './chromaticity.world';

/** what is printed on the gallery, shown by the controller, and drawn on the plate at the back */

type G = CanvasRenderingContext2D;
const INK = '#141815';
const GREEN = '#26D980';

export const SIGN = { w: 1310, h: 126 };
/** a cinema's sign: two groups of words with a small stone between them */
export function drawSign(g: G, w: number, h: number, [a, b]: string[], f: Fonts) {
  g.fillStyle = '#F5F4EF';
  g.fillRect(0, 0, w, h);
  // the rails the letters stand on
  g.fillStyle = '#D3D6D0';
  g.fillRect(0, 12, w, 4);
  g.fillRect(0, h - 16, w, 4);
  g.fillStyle = INK;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  let px = 90;
  const gap = 90;
  const wide = () => {
    g.font = f.sans(860, px);
    return g.measureText(a).width + g.measureText(b).width + gap;
  };
  while (wide() > w - 70) px -= 1;
  let x = (w - wide()) / 2;
  g.fillText(a, x, h / 2 + 3);
  x += g.measureText(a).width + gap / 2;
  g.save();
  g.translate(x, h / 2);
  g.rotate(Math.PI / 4);
  g.fillStyle = '#12A364';
  g.fillRect(-12, -12, 24, 24);
  g.restore();
  g.fillText(b, x + gap / 2, h / 2 + 3);
}

export interface Tally {
  found: boolean[];
  hits: number;
}
export const LCD = { w: 226, h: 94 };
export function drawLcd(g: G, w: number, h: number, s: Tally, f: Fonts) {
  g.fillStyle = '#04120B';
  g.fillRect(0, 0, w, h);
  g.fillStyle = GREEN;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = f.mono(600, 17);
  g.fillText('CRYSTALS', 13, 22);
  g.fillText('HITS', 148, 22);
  CRYSTAL.forEach((c, i) => {
    g.save();
    g.translate(30 + i * 36, 60);
    g.rotate(Math.PI / 4);
    g.strokeStyle = g.fillStyle = s.found[i] ? c : '#2C6B4C';
    g.lineWidth = 3;
    if (s.found[i]) g.fillRect(-11, -11, 22, 22);
    else g.strokeRect(-10, -10, 20, 20);
    g.restore();
  });
  g.font = f.mono(600, 42);
  g.fillText(String(s.hits % 100).padStart(2, '0'), 146, 62);
}

/** how the game was put together, and by whom */
export const PLAN = { w: 950, h: 390 };
export function drawPlan(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#F5F4EF';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.lineJoin = g.lineCap = 'round';
  const tag = (text: string, x: number, y: number, mine: boolean) => {
    g.font = f.sans(760, 27);
    const t = g.measureText(text).width;
    g.fillStyle = mine ? GREEN : '#F5F4EF';
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x, y - 23, t + 30, 46, 8);
    g.fill();
    if (!mine) g.stroke();
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.fillText(text, x + 15, y + 2);
  };
  const name = (text: string, x: number, y: number) => {
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.font = f.sans(640, 28);
    g.fillText(text, x, y);
  };
  const arrow = (x0: number, y0: number, x1: number, y1: number) => {
    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    const a = Math.atan2(y1 - y0, x1 - x0);
    g.beginPath();
    g.moveTo(x1 + Math.cos(a) * 14, y1 + Math.sin(a) * 14);
    g.lineTo(x1 + Math.cos(a + 2.4) * 15, y1 + Math.sin(a + 2.4) * 15);
    g.lineTo(x1 + Math.cos(a - 2.4) * 15, y1 + Math.sin(a - 2.4) * 15);
    g.fill();
  };
  tag('Built by me', 30, 38, true);
  tag('Built by my teammate', 30, 222, false);
  g.strokeStyle = g.fillStyle = INK;
  g.lineWidth = 5;
  // a webcam
  g.beginPath();
  g.roundRect(80, 82, 96, 48, 22);
  g.stroke();
  g.beginPath();
  g.arc(128, 106, 14, 0, Math.PI * 2);
  g.fill();
  name('Webcam', 128, 164);
  arrow(212, 106, 300, 106);
  // a pose
  const j = [[400, 74], [366, 82], [340, 60], [434, 82], [462, 62], [386, 118], [414, 118], [372, 142], [430, 142]];
  g.lineWidth = 5;
  g.strokeStyle = '#12A364';
  g.beginPath();
  for (const [a, b] of [[1, 3], [1, 2], [3, 4], [1, 5], [3, 6], [5, 6], [5, 7], [6, 8]]) {
    g.moveTo(j[a][0], j[a][1]);
    g.lineTo(j[b][0], j[b][1]);
  }
  g.stroke();
  g.fillStyle = INK;
  j.slice(1).forEach(([x, y]) => {
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
  });
  g.beginPath();
  g.arc(400, 56, 13, 0, Math.PI * 2);
  g.fill();
  name('Jump tracking', 400, 172);
  arrow(500, 118, 604, 152);
  // the controller
  g.strokeStyle = INK;
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(82, 270, 92, 40, 9);
  g.stroke();
  g.fillStyle = INK;
  g.fillRect(112, 310, 26, 34);
  name('Controller', 128, 366);
  arrow(212, 296, 300, 296);
  g.strokeStyle = INK;
  g.lineWidth = 5;
  g.beginPath();
  for (let i = 0; i <= 60; i++) {
    const x = 338 + i * 2.1;
    const y = 292 - Math.sin(i * 0.42) * 24 * Math.exp(-(((i - 30) / 17) ** 2));
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  name('Motion, button', 400, 348);
  arrow(500, 280, 604, 240);
  // and the game they come together in
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(640, 92, 270, 190, 16);
  g.fill();
  const [x, y, u] = [656, 108, 14];
  const row = (r: number, from: number, n: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x + from * u, y + r * u, n * u, u);
  };
  for (let r = 0; r < 7; r++) row(r, 0, 17, r < 3 ? '#3F6FD6' : r < 5 ? '#57A2EE' : '#8CD0F5');
  row(1, 13, 2, '#FFD23F');
  row(2, 13, 2, '#FFD23F');
  row(6, 3, 5, '#6457C4');
  row(5, 4, 3, '#6457C4');
  for (let r = 7; r < 11; r++) row(r, 0, 17, r < 9 ? '#2FA76E' : '#55BE4E');
  row(5, 9, 4, '#C8703F');
  row(3, 10, 1, '#FF5D5D');
  row(3, 11, 1, '#FF5D5D');
  name('Browser game', 775, 318);
}
