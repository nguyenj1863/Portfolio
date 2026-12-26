import type { Fonts } from '../stipple/picture';
import type { Album } from '@/content/albums';
import { ems, setLine, setWords } from '../type.ts';

/** What is printed on the things in the music scene: the back of a sleeve and a record's label. */

type Pen = CanvasRenderingContext2D;

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

/** one line, smaller if it has to be, cut off if even that is too long */
function oneLine(g: Pen, words: string, font: (px: number) => string, wide: number, from: number, to: number) {
  const em = ems(g, font);
  const px = setLine(words, em, wide, from, to);
  let s = words;
  while (em(s) * px > wide && s.length > 4) s = `${s.slice(0, -2).trimEnd()}…`;
  g.font = font(px);
  return s;
}

/** the back of a sleeve: its title, who made it, and the colours of its cover; 640 square */
export function drawBack(g: Pen, a: Album, fonts: Fonts) {
  const m = 46;
  g.fillStyle = a.back;
  g.fillRect(0, 0, 640, 640);
  g.fillStyle = a.ink;
  g.textBaseline = 'alphabetic';
  const { px, lines } = setWords(a.title, ems(g, (s) => fonts.sans(800, s)), 640 - m * 2, [92, 40], (n) => n <= 4);
  g.font = fonts.sans(800, px);
  lines.slice(0, 4).forEach((l, i) => g.fillText(l, m - px * 0.05, m + px * 0.74 + i * px * 0.98));
  const y = m + px * 0.74 + (Math.min(4, lines.length) - 1) * px * 0.98;
  g.font = fonts.sans(600, 34);
  g.fillText(oneLine(g, a.artist, (s) => fonts.sans(600, s), 640 - m * 2, 34, 22), m, y + 54);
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
  const { px, lines } = setWords(a.title, ems(g, (s) => fonts.sans(800, s)), 330, [52, 26], (n) => n <= 2);
  g.font = fonts.sans(800, px);
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, 0, -150 + (i - (lines.length - 1) / 2) * px));
  g.font = fonts.sans(600, 34);
  g.fillText(oneLine(g, a.artist, (s) => fonts.sans(600, s), 320, 34, 20), 0, 146);
  g.font = fonts.sans(700, 38);
  g.fillText(side, -164, 0);
  g.fillText(String(a.year), 164, 0);
  g.fillStyle = '#0B0D0C';
  g.beginPath();
  g.arc(0, 0, 15, 0, Math.PI * 2);
  g.fill();
}
