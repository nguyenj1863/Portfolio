import type { Fonts } from '../stipple/picture';
import { ems, setLine, setWords } from '../type.ts';

/** The tickets of the help desk. The requests are made up. */

type G = CanvasRenderingContext2D;

export interface Issue {
  text: string;
  fix: string;
}

export const ISSUES: Issue[] = [
  { text: 'My mouse is broken.', fix: 'New battery.' },
  { text: 'Excel stopped responding.', fix: '1,048,576 empty rows.' },
  { text: 'My account is locked.', fix: 'Caps Lock was on.' },
  { text: 'I got a new phone and lost my sign-in codes.', fix: 'Moved to the new phone.' },
  { text: 'The Wi-Fi is down.', fix: 'Airplane mode.' },
  { text: 'I deleted the internet.', fix: 'It was a shortcut.' },
];

/** the picture they share: a column for each, open above, resolved below */
export const SHEET = { w: 400, h: 378, cols: ISSUES.length, rows: 2 };
/** where on a ticket the stamp comes down (from the bottom, 0..1), and how large its print is */
export const STAMP = { at: 0.29, w: 222, h: 82 };

const INK = '#191713';
const GREY = '#6F6A5E';
const GREEN = '#12703F';

function dashes(g: G, y: number) {
  g.strokeStyle = GREY;
  g.lineWidth = 3;
  g.setLineDash([9, 8]);
  g.beginPath();
  g.moveTo(24, y);
  g.lineTo(SHEET.w - 24, y);
  g.stroke();
  g.setLineDash([]);
}

export function drawTickets(g: G, f: Fonts) {
  ISSUES.forEach((issue, i) => {
    for (const done of [false, true]) {
      g.save();
      g.translate(i * SHEET.w, done ? SHEET.h : 0);
      ticket(g, f, issue, 214 + i, done);
      g.restore();
    }
  });
}

function ticket(g: G, f: Fonts, issue: Issue, no: number, done: boolean) {
  const { w, h } = SHEET;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = f.sans(700, 25);
  g.fillText('Help Desk', 25, 46);
  g.textAlign = 'right';
  g.fillText(`No. ${no}`, w - 25, 46);
  dashes(g, 64);
  g.textAlign = 'left';
  const { px, lines } = setWords(issue.text, ems(g, (s) => f.sans(780, s)), w - 48, [60, 34], (n, s) => n * s * 1.02 < 142);
  g.font = f.sans(780, px);
  lines.forEach((l, k) => g.fillText(l, 24, 72 + px * (0.98 + k * 1.02)));
  dashes(g, 322);
  g.fillStyle = done ? GREEN : GREY;
  const line = done ? issue.fix : 'Open';
  g.font = f.sans(680, setLine(line, ems(g, (s) => f.sans(680, s)), w - 50, 31, 20));
  g.fillText(line, 25, 358);
  if (done) stamp(g, w / 2 + 6, h * (1 - STAMP.at), -0.05 - 0.035 * Math.sin(no * 2.3), no, f);
}

function stamp(g: G, x: number, y: number, a: number, no: number, f: Fonts) {
  const { w, h } = STAMP;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.strokeStyle = g.fillStyle = GREEN;
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 11);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(800, 37);
  g.fillText('RESOLVED', 0, 3);
  // where the rubber didn't take the ink
  g.fillStyle = '#fff';
  let s = no * 131;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    g.beginPath();
    g.arc((rnd() - 0.5) * w, (rnd() - 0.5) * h, 0.6 + rnd() * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
