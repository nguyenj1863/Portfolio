import type { Fonts } from '../stipple/picture';
import { TECH_ACTIVE } from '../palette';
import { BARS, LINES, MARGIN, RULES, SPOTS, WHEN, printed } from '@/content/receipt';

/** What is printed in the contact scene: the receipt, and the stamp. */

type Pen = CanvasRenderingContext2D;

const PAPER = '#FCFBF7';
const BACK = '#F4F3EC';
const INK = '#1C1E20';
const GREEN = TECH_ACTIVE;

/** the same specks every time (mulberry32) */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const layer = (g: Pen) => {
  const c = document.createElement('canvas');
  c.width = g.canvas.width;
  c.height = g.canvas.height;
  const l = c.getContext('2d')!;
  l.setTransform(g.getTransform());
  return l;
};

/** paper is never quite one colour */
function grain(g: Pen, w: number, h: number, seed: number) {
  const rnd = random(seed);
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI;
    const l = 3 + rnd() * 9;
    const x = rnd() * w;
    const y = rnd() * h;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(96, 92, 78, 0.05)' : 'rgba(255, 255, 255, 0.5)';
    g.lineWidth = 0.5 + rnd() * 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rnd() * 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}

/** a heart as wide as this, its tip on the line the letters stand on */
function heart(g: Pen, x: number, y: number, w: number) {
  const h = w * 0.92;
  g.beginPath();
  g.moveTo(x + w / 2, y);
  g.bezierCurveTo(x - w * 0.3, y - h * 0.52, x + w * 0.06, y - h * 1.22, x + w / 2, y - h * 0.7);
  g.bezierCurveTo(x + w * 0.94, y - h * 1.22, x + w * 1.3, y - h * 0.52, x + w / 2, y);
  g.closePath();
  g.stroke();
}

/** the printed side */
export function drawReceipt(g: Pen, w: number, h: number, fonts: Fonts, when: Date) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  grain(g, w, h, 5);

  const p = layer(g);
  p.fillStyle = INK;
  p.strokeStyle = INK;
  p.textBaseline = 'alphabetic';
  const say = (text: string, y: number, px: number, at: 'left' | 'right' | 'centre' = 'left', bold = false, ink = 1) => {
    p.globalAlpha = ink;
    p.font = fonts.mono(bold ? 600 : 400, px);
    p.textAlign = at === 'centre' ? 'center' : at;
    p.fillText(text, at === 'centre' ? w / 2 : at === 'right' ? w - MARGIN : MARGIN, y);
    p.globalAlpha = 1;
  };
  for (const l of LINES) {
    p.fillStyle = p.strokeStyle = l.green ? GREEN : INK;
    say(l.text, l.y, l.px, l.at, l.bold, l.ink);
    p.lineWidth = l.px * 0.105;
    p.lineJoin = 'round';
    if (l.heart) heart(p, MARGIN + p.measureText(`${l.text} `).width, l.y, l.px * 0.74);
  }
  p.fillStyle = p.strokeStyle = INK;
  const { day, time } = printed(when);
  say(day, WHEN.y, WHEN.px);
  say(time, WHEN.y, WHEN.px, 'right');
  p.lineWidth = 1.5;
  p.setLineDash([6.2, 4.2]);
  for (const y of RULES) {
    p.beginPath();
    p.moveTo(MARGIN, y);
    p.lineTo(w - MARGIN, y);
    p.stroke();
  }
  p.setLineDash([]);
  const [x, y, bw, bh] = SPOTS[0].box;
  p.lineWidth = 1.6;
  p.strokeRect(x, y, bw, bh);
  p.font = fonts.mono(600, 14);
  p.textAlign = 'center';
  p.fillText('COPY', x + bw / 2, y + bh / 2 + 5);
  const unit = (w - MARGIN * 2) / [...BARS.widths].reduce((n, c) => n + Number(c), 0);
  let at = MARGIN;
  [...BARS.widths].forEach((c, i) => {
    if (!(i % 2)) p.fillRect(at, BARS.y, unit * Number(c), BARS.h);
    at += unit * Number(c);
  });

  // a print head with a few thousand hours on it: some rows a little faint, dust, and one element that hardly heats any more
  const rnd = random(19);
  p.globalCompositeOperation = 'destination-out';
  for (let r = 0; r < h; r += 1.6) {
    p.globalAlpha = rnd() < 0.12 ? 0.1 + rnd() * 0.12 : rnd() * 0.05;
    p.fillRect(0, r, w, 1.6);
  }
  for (let i = 0; i < 420; i++) {
    p.globalAlpha = 0.25 + rnd() * 0.5;
    p.beginPath();
    p.arc(rnd() * w, rnd() * h, 0.3 + rnd() * 0.55, 0, 7);
    p.fill();
  }
  p.globalAlpha = 0.45;
  p.fillRect(w * 0.644, 0, 0.9, h);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(p.canvas, 0, 0);
  g.restore();
}

/** the other side: only the print shows through a little */
export function drawBack(g: Pen, w: number, h: number, front: HTMLCanvasElement) {
  g.fillStyle = BACK;
  g.fillRect(0, 0, w, h);
  grain(g, w, h, 8);
  g.globalAlpha = 0.055;
  g.translate(w, 0);
  g.scale(-1, 1);
  g.drawImage(front, 0, 0, w, h);
}

/** a rubber stamp's print; only how much ink there is (alpha) is used */
export const STAMP = { w: 212, h: 84 } as const;
export function drawStamp(g: Pen, w: number, h: number, fonts: Fonts) {
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(6, 6, w - 12, h - 12, 9);
  g.stroke();
  g.lineWidth = 1.6;
  g.beginPath();
  g.roundRect(13.5, 13.5, w - 27, h - 27, 4);
  g.stroke();
  g.font = fonts.sans(800, 45);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText('COPIED', w / 2, h / 2 + 16);
  // rubber never takes ink evenly
  const rnd = random(3);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 340; i++) {
    g.globalAlpha = 0.15 + rnd() * 0.6;
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * h, 0.4 + rnd() * 1.4, 0.3 + rnd() * 0.9, rnd() * 3, 0, 7);
    g.fill();
  }
  const fade = g.createLinearGradient(0, 0, w, h * 0.7);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.72, 'rgba(0,0,0,0.05)');
  fade.addColorStop(1, 'rgba(0,0,0,0.42)');
  g.globalAlpha = 1;
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
}
