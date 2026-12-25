import type { Fonts } from '../stipple/picture';
import { ems, setLine, setWords } from '../type.ts';

/** The tickets of the help desk. The requests are made up. */

type G = CanvasRenderingContext2D;

export const TICKET = { w: 400, h: 470 };

export interface Issue {
  text: string;
  fix: string;
}

export const ISSUES: Issue[] = [
  { text: 'My account is locked.', fix: 'Caps Lock was on.' },
  { text: 'Excel stopped responding.', fix: '1,048,576 empty rows.' },
  { text: 'I got a new phone and lost my sign-in codes.', fix: 'Moved to the new phone.' },
  { text: 'The Wi-Fi is down.', fix: 'Airplane mode.' },
  { text: 'My mouse is broken.', fix: 'New battery.' },
  { text: 'I deleted the internet.', fix: 'It was a shortcut.' },
];

const INK = '#121513';
const GREEN = '#16834C';

function dashes(g: G, y: number, w: number) {
  g.strokeStyle = '#7B827D';
  g.lineWidth = 3;
  g.setLineDash([9, 8]);
  g.beginPath();
  g.moveTo(26, y);
  g.lineTo(w - 26, y);
  g.stroke();
  g.setLineDash([]);
}

/** `done`: the stamp has come down on it, this crooked (rad) */
export function drawTicket(g: G, w: number, h: number, issue: Issue, no: number, done: number | null, f: Fonts) {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = f.sans(700, 27);
  g.fillText('Help Desk', 26, 50);
  g.textAlign = 'right';
  g.fillText(`No. ${no}`, w - 26, 50);
  dashes(g, 72, w);
  g.textAlign = 'left';
  const { px, lines } = setWords(issue.text, ems(g, (s) => f.sans(760, s)), w - 50, [62, 36], (n, s) => n * s * 1.04 < 176);
  g.font = f.sans(760, px);
  lines.forEach((l, i) => g.fillText(l, 25, 82 + px * (0.98 + i * 1.04)));
  dashes(g, 384, w);
  g.fillStyle = done === null ? '#5C635E' : '#147A46';
  const line = done === null ? 'Open' : issue.fix;
  g.font = f.sans(650, setLine(line, ems(g, (s) => f.sans(650, s)), w - 50, 32, 20));
  g.fillText(line, 26, 430);
  if (done !== null) stamp(g, 200, 311, done, f);
}

/** the face of the stamp: its raised parts white, the rest black (the scene colours it) */
export function drawFace(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 9;
  g.beginPath();
  g.roundRect(9, 9, w - 18, h - 18, 11);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(800, 44);
  g.fillText('RESOLVED', w / 2, h / 2 + 3);
}

function stamp(g: G, x: number, y: number, a: number, f: Fonts) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.strokeStyle = GREEN;
  g.fillStyle = GREEN;
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(-126, -41, 252, 82, 11);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(800, 40);
  g.fillText('RESOLVED', 0, 3);
  // where the rubber didn't take the ink
  g.fillStyle = '#fff';
  let s = Math.round(a * 1000) + 97;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return Math.abs(s) / 2147483647;
  };
  for (let i = 0; i < 60; i++) {
    g.beginPath();
    g.arc((rnd() - 0.5) * 270, (rnd() - 0.5) * 96, 0.6 + rnd() * 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
