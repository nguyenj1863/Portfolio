import type { Fonts } from '../stipple/picture';
import { mulberry32 } from '../stipple/sample';
import { BARS, LINES, MARGIN, RULES, SPOTS, WHEN, printed } from '@/content/receipt';

/** What is printed in the contact scene: the receipt's two sides, the stamp, the printer's panel, and what the drink left on the glass. */

type Pen = CanvasRenderingContext2D;

const PAPER = '#FCFBF7';
const BACK = '#F4F3EC';
const INK = '#1C1E20';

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
  const rnd = mulberry32(seed);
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
  for (const l of LINES) say(l.text, l.y, l.px, l.at, l.bold, l.ink);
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
  const rnd = mulberry32(19);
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

/** the other side: the print shows through a little, and somebody has written on it */
export function drawBack(g: Pen, w: number, h: number, front: HTMLCanvasElement, note: HTMLImageElement | null) {
  g.fillStyle = BACK;
  g.fillRect(0, 0, w, h);
  grain(g, w, h, 8);
  g.save();
  g.globalAlpha = 0.055;
  g.translate(w, 0);
  g.scale(-1, 1);
  g.drawImage(front, 0, 0, w, h);
  g.restore();
  if (!note) return;
  g.save();
  g.translate(w / 2 + 2, h * 0.45);
  g.rotate(-0.045);
  const k = (w - 58) / note.naturalWidth;
  g.drawImage(note, (-note.naturalWidth * k) / 2, (-note.naturalHeight * k) / 2, note.naturalWidth * k, note.naturalHeight * k);
  g.restore();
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
  const rnd = mulberry32(3);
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

/** what is printed round the button and the two lights: 1 mm a unit, from the panel's left edge */
export function drawPanel(g: Pen, w: number, h: number, fonts: Fonts) {
  g.fillStyle = '#2B302D';
  g.beginPath();
  g.roundRect(0, 0, w, h, 12);
  g.fill();
  g.fillStyle = '#E9E8E1';
  g.textAlign = 'center';
  g.font = fonts.mono(600, 15);
  g.fillText('ON', 37, 84);
  g.fillText('PAPER', 109, 84);
  g.fillText('FEED', 238, 17);
  for (const x of [37, 109]) {
    g.beginPath();
    g.arc(x, 50, 14, 0, 7);
    g.fillStyle = '#171A18';
    g.fill();
  }
  // up and out
  g.strokeStyle = '#E9E8E1';
  g.lineWidth = 3;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(168, 62);
  g.lineTo(168, 34);
  g.moveTo(158, 44);
  g.lineTo(168, 33);
  g.lineTo(178, 44);
  g.stroke();
}

/** the plate on the printer's front */
export function drawPlate(g: Pen, w: number, h: number, fonts: Fonts) {
  g.fillStyle = '#2B302D';
  g.beginPath();
  g.roundRect(0, 0, w, h, 9);
  g.fill();
  g.fillStyle = '#E9E8E1';
  g.textBaseline = 'alphabetic';
  g.font = fonts.sans(800, 34);
  g.fillText('JN-80', 15, 42);
  g.font = fonts.mono(400, 12.6);
  g.fillText('receipt printer', 16, 61);
  // a leaf, as on the tin the matcha came from
  g.save();
  g.translate(w - 27, 30);
  g.rotate(0.45);
  g.fillStyle = '#91C96A';
  g.beginPath();
  g.moveTo(0, -17);
  g.quadraticCurveTo(13, -3, 0, 17);
  g.quadraticCurveTo(-13, -3, 0, -17);
  g.fill();
  g.strokeStyle = '#2B302D';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(0, -9);
  g.lineTo(0, 20);
  g.stroke();
  g.restore();
}

/** what stays on the inside of a glass that was full: where the drink stood each time it was put down, and what ran back from there */
export function drawFilm(g: Pen, w: number, h: number) {
  const rnd = mulberry32(27);
  const wave = (x: number, seed: number) => Math.sin((x / w) * Math.PI * 2 * 2 + seed) * 5 + Math.sin((x / w) * Math.PI * 2 * 5 + seed * 2.3) * 2.6 + Math.sin((x / w) * Math.PI * 2 * 11 + seed * 1.7) * 1.2;
  const tides: [number, number, number][] = [
    [0.1, 1.1, 0.5],
    [0.33, 2.9, 0.62],
    [0.62, 4.4, 0.8],
    [0.84, 0.4, 0.9],
  ];
  for (const [at, seed, k] of tides) {
    const y0 = at * h;
    // drips, each a little different
    for (let x = 0; x < w; x += 3 + rnd() * 7) {
      const l = (12 + rnd() * rnd() * 70) * k;
      const y = y0 + wave(x, seed);
      const fall = g.createLinearGradient(0, y, 0, y + l);
      fall.addColorStop(0, `rgba(178, 204, 138, ${0.34 * k})`);
      fall.addColorStop(0.8, `rgba(178, 204, 138, ${0.16 * k})`);
      fall.addColorStop(1, 'rgba(178, 204, 138, 0)');
      g.fillStyle = fall;
      const t = 1 + rnd() * 3;
      g.beginPath();
      g.roundRect(x, y, t, l, t / 2);
      g.fill();
    }
    // the line itself, and bubbles that dried on it
    g.strokeStyle = `rgba(196, 218, 158, ${0.62 * k})`;
    g.lineWidth = 2.4;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 + wave(x, seed));
    g.stroke();
    g.lineWidth = 0.9;
    for (let i = 0; i < 46 * k; i++) {
      const x = rnd() * w;
      g.strokeStyle = `rgba(214, 230, 184, ${0.3 + rnd() * 0.4})`;
      g.beginPath();
      g.arc(x, y0 + wave(x, seed) + 2 + rnd() * rnd() * 16, 1 + rnd() * 2.6, 0, 7);
      g.stroke();
    }
  }
}
