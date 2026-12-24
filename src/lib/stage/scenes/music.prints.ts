import type { Fonts } from '../stipple/picture';
import type { Album } from '@/content/albums';

/** What is printed on the things in the music scene: the back of a sleeve, a record's label, the card on the crate and the stencil under it. */

type Pen = CanvasRenderingContext2D;

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

/** words over as few lines as fit, at the largest size that does */
function setLines(g: Pen, words: string, font: (px: number) => string, wide: number, most: number, from: number, to: number) {
  for (let px = from; ; px -= 2) {
    g.font = font(px);
    const lines: string[] = [];
    let line = '';
    let long = false;
    for (const w of words.split(' ')) {
      const next = line ? `${line} ${w}` : w;
      if (g.measureText(next).width <= wide) line = next;
      else {
        if (line) lines.push(line);
        line = w;
        long ||= g.measureText(w).width > wide;
      }
    }
    lines.push(line);
    if ((lines.length <= most && !long) || px <= to) return { px, lines: lines.slice(0, most) };
  }
}

/** one line, smaller if it has to be, cut off if even that is too long */
function setLine(g: Pen, words: string, font: (px: number) => string, wide: number, from: number, to: number) {
  let px = from;
  for (g.font = font(px); px > to && g.measureText(words).width > wide; px--) g.font = font(px - 1);
  let s = words;
  while (g.measureText(s).width > wide && s.length > 4) s = `${s.slice(0, -2).trimEnd()}…`;
  return s;
}

/** the back of a sleeve: its title, who made it, and the colours of its cover; 640 square */
export function drawBack(g: Pen, a: Album, fonts: Fonts) {
  const m = 46;
  g.fillStyle = a.back;
  g.fillRect(0, 0, 640, 640);
  g.fillStyle = a.ink;
  g.textBaseline = 'alphabetic';
  const { px, lines } = setLines(g, a.title, (s) => fonts.sans(800, s), 640 - m * 2, 4, 92, 40);
  g.font = fonts.sans(800, px);
  lines.forEach((l, i) => g.fillText(l, m - px * 0.05, m + px * 0.74 + i * px * 0.98));
  const y = m + px * 0.74 + (lines.length - 1) * px * 0.98;
  g.font = fonts.sans(600, 34);
  g.fillText(setLine(g, a.artist, (s) => fonts.sans(600, s), 640 - m * 2, 34, 22), m, y + 54);
  // the colours of the cover, as a printer checks them
  const s = 52;
  a.swatches.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(m + i * s, 640 - m - s, s, s);
  });
  g.strokeStyle = a.ink;
  g.globalAlpha = 0.4;
  g.lineWidth = 2;
  g.strokeRect(m, 640 - m - s, s * a.swatches.length, s);
  g.globalAlpha = 1;
  g.fillStyle = a.ink;
  g.font = fonts.sans(700, 40);
  g.textAlign = 'right';
  g.fillText(String(a.year), 640 - m, 640 - m - 6);
}

/** the paper in the middle of a record; 512 across */
export function drawLabel(g: Pen, a: Album, side: 'A' | 'B', fonts: Fonts) {
  const bg = a.tint ?? a.edge;
  const ink = light(bg) > 0.5 ? '#14110F' : '#FBFAF6';
  g.translate(256, 256);
  g.fillStyle = bg;
  g.beginPath();
  g.arc(0, 0, 256, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 3;
  g.globalAlpha = 0.55;
  for (const r of [238, 92]) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const { px, lines } = setLines(g, a.title, (s) => fonts.sans(800, s), 330, 2, 52, 26);
  g.font = fonts.sans(800, px);
  lines.forEach((l, i) => g.fillText(l, 0, -150 + (i - (lines.length - 1) / 2) * px));
  g.font = fonts.sans(600, 34);
  g.fillText(setLine(g, a.artist, (s) => fonts.sans(600, s), 320, 34, 20), 0, 146);
  g.font = fonts.sans(700, 38);
  g.fillText(side, -164, 0);
  g.fillText(String(a.year), 164, 0);
  g.fillStyle = '#0B0D0C';
  g.beginPath();
  g.arc(0, 0, 15, 0, Math.PI * 2);
  g.fill();
}

/** the card in the holder on the crate says which record stands up; 564 × 132 */
export function drawCard(g: Pen, a: Album | null, fonts: Fonts) {
  g.fillStyle = '#F1F0EA';
  g.fillRect(0, 0, 564, 132);
  g.fillStyle = '#A9ADA6';
  g.fillRect(0, 92, 564, 2);
  if (!a) return;
  g.fillStyle = '#151816';
  g.textBaseline = 'alphabetic';
  g.fillText(setLine(g, a.title, (s) => fonts.sans(700, s), 520, 58, 34), 22, 72);
  g.fillStyle = '#4C534E';
  g.fillText(setLine(g, a.artist, (s) => fonts.sans(600, s), 520, 27, 22), 22, 119);
}

/** whose crate it is, sprayed through a stencil; 680 × 136 */
export function drawMark(g: Pen, fonts: Fonts) {
  g.fillStyle = '#E9EAE4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = fonts.sans(900, 118);
  const word = 'J. NGUYEN';
  const wide = g.measureText(word).width;
  g.save();
  g.translate(340, 74);
  g.scale(Math.min(1.15, 650 / wide), 1);
  g.fillText(word, 0, 0);
  g.restore();
  // the bridges that hold a stencil together, and paint that has worn off
  g.globalCompositeOperation = 'destination-out';
  g.fillRect(0, 66, 680, 7);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {
    const r = 0.8 + rnd() * rnd() * 5;
    g.globalAlpha = 0.35 + rnd() * 0.65;
    g.beginPath();
    g.ellipse(rnd() * 680, rnd() * 136, r * (1 + rnd() * 3), r, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
