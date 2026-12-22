import type { Fonts } from '../stipple/picture';

/** The tickets of the help desk, its display, its keys. The requests are made up. */

type G = CanvasRenderingContext2D;

/** a ticket in millimetres */
export const TICKET = { w: 400, h: 470 };
export const LCD = { w: 270, h: 85 };

export interface Issue {
  text: string;
  fix: string;
}

export const ISSUES: Issue[] = [
  { text: 'Forgot my password again.', fix: 'Reset it. Again.' },
  { text: 'My account is locked.', fix: 'Caps Lock was on.' },
  { text: 'Excel stopped responding.', fix: '1,048,576 empty rows.' },
  { text: 'I changed my phone and lost access to MFA.', fix: 'MFA moved in too.' },
  { text: 'The Wi-Fi is down.', fix: 'Airplane mode.' },
  { text: 'My mouse is broken.', fix: 'New battery.' },
  { text: 'I deleted the internet.', fix: 'It was a shortcut.' },
];

/** where the stamp came down: millimetres from the ticket's upper left, and how crooked */
export interface Mark {
  x: number;
  y: number;
  a: number;
}

const INK = '#121513';
const GREEN = '#0F9D57';

function wrap(g: G, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (line && g.measureText(t).width > width) {
      lines.push(line);
      line = word;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function dashes(g: G, y: number, w: number) {
  g.strokeStyle = 'rgba(18, 21, 19, 0.55)';
  g.lineWidth = 3;
  g.setLineDash([9, 8]);
  g.beginPath();
  g.moveTo(22, y);
  g.lineTo(w - 22, y);
  g.stroke();
  g.setLineDash([]);
}

export function drawTicket(g: G, w: number, h: number, issue: Issue, no: number, marks: Mark[], f: Fonts) {
  g.fillStyle = '#FCFBF7';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = f.mono(600, 27);
  g.fillText('HELP DESK', 24, 46);
  g.textAlign = 'right';
  g.fillText(`No. ${no}`, w - 24, 46);
  dashes(g, 66, w);
  g.textAlign = 'left';
  let px = 66;
  let lines: string[] = [];
  for (; px > 30; px -= 2) {
    g.font = f.sans(760, px);
    lines = wrap(g, issue.text, w - 46);
    if (lines.length * px * 1.02 < 176 && lines.every((l) => g.measureText(l).width <= w - 40)) break;
  }
  lines.forEach((l, i) => g.fillText(l, 23, 74 + px * (0.98 + i * 1.02)));
  dashes(g, 366, w);
  if (marks.length) {
    g.fillStyle = '#176B45';
    let p = 31;
    g.font = f.mono(600, p);
    while (g.measureText(issue.fix).width > w - 46 && p > 18) g.font = f.mono(600, --p);
    g.fillText(issue.fix, 24, 407);
  } else {
    g.fillStyle = 'rgba(18, 21, 19, 0.62)';
    g.font = f.mono(500, 30);
    g.fillText('Open', 24, 407);
  }
  // a bar code
  g.fillStyle = INK;
  let x = 24;
  for (let i = 0; x < w - 28; i++) {
    const b = 2 + ((i * 7 + no * 3) % 4) * 1.6;
    g.fillRect(x, 428, b, 22);
    x += b + 2.5 + ((i * 5 + no) % 3) * 1.7;
  }
  for (const m of marks) stamp(g, m, f);
  g.strokeStyle = '#1C201D';
  g.lineWidth = 5;
  g.strokeRect(2, 2, w - 4, h - 4);
}

function stamp(g: G, m: Mark, f: Fonts) {
  g.save();
  g.translate(m.x, m.y);
  g.rotate(m.a);
  g.globalAlpha = 0.9;
  g.strokeStyle = GREEN;
  g.fillStyle = GREEN;
  g.lineWidth = 9;
  g.beginPath();
  g.roundRect(-140, -46, 280, 92, 12);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(820, 47);
  g.fillText('RESOLVED', 0, 4);
  // where the rubber didn't take the ink
  g.globalAlpha = 1;
  g.fillStyle = '#FCFBF7';
  let s = Math.round(m.x * 31 + m.y * 17) + 7;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 90; i++) {
    const r = 0.6 + rnd() * 1.9;
    g.beginPath();
    g.arc((rnd() - 0.5) * 300, (rnd() - 0.5) * 104, r, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export interface Lcd {
  on: boolean;
  /** what it says; without it, how many tickets there were today */
  text: string | null;
  typing: boolean;
  count: number;
}

export function drawLcd(g: G, w: number, h: number, s: Lcd, f: Fonts) {
  g.fillStyle = s.on ? '#0B120E' : '#151816';
  g.fillRect(0, 0, w, h);
  if (!s.on) return;
  g.fillStyle = '#26D980';
  g.textBaseline = 'middle';
  if (s.text !== null) {
    g.textAlign = 'left';
    let px = 54;
    const t = s.typing ? `${s.text}_` : s.text;
    g.font = f.mono(600, px);
    while (g.measureText(t).width > w - 32 && px > 14) g.font = f.mono(600, --px);
    g.fillText(t, 16, h * 0.54);
    return;
  }
  g.textAlign = 'left';
  g.font = f.mono(600, 60);
  g.fillText(String(s.count), 16, h * 0.55);
  const x = 16 + g.measureText(String(s.count)).width + 14;
  g.font = f.mono(500, 32);
  g.fillText('today', x, h * 0.62);
}

export function drawSticker(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#F6F5EF';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.mono(600, h * 0.4);
  g.fillText('TRY OFF AND ON', w / 2, h * 0.54);
}

// ---------------------------------------------------------------------------
// the keyboard
// ---------------------------------------------------------------------------

export interface Key {
  /** what it types; '\b' and '\n' take back and send */
  c: string;
  x: number;
  z: number;
  w: number;
  /** its part of the picture: column, row and how many columns */
  cell: [number, number, number];
}

export const KEY = { pitch: 0.0635, gap: 0.0068, high: 0.022 };
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL\b', 'ZXCVBNM.?', ' \n'];

export const KEYS: Key[] = [];
{
  let n = 0;
  ROWS.forEach((row, r) => {
    const widths = [...row].map((c) => (c === ' ' ? 5.4 : c === '\n' ? 2.6 : c === '\b' ? 1 : 1));
    const all = widths.reduce((a, b) => a + b, 0);
    const shift = r === 2 ? -0.15 : 0;
    let x = -all / 2 + shift;
    [...row].forEach((c, i) => {
      const wide = c === '\n' ? 2 : 1;
      if ((n % 8) + wide > 8) n += 8 - (n % 8);
      KEYS.push({ c, x: (x + widths[i] / 2) * KEY.pitch, z: (r - 1.5) * KEY.pitch, w: widths[i] * KEY.pitch - KEY.gap, cell: [n % 8, Math.floor(n / 8), wide] });
      n += wide;
      x += widths[i];
    });
  });
}
export const CAPS = { cols: 8, rows: 5, px: 64 };

export function drawCaps(g: G, w: number, h: number, f: Fonts) {
  const s = CAPS.px;
  g.fillStyle = '#F7F7F3';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const k of KEYS) {
    const [c, r, wide] = k.cell;
    if (k.c === ' ') continue;
    if (k.c === '\n') {
      g.fillStyle = '#17B268';
      g.fillRect(c * s, r * s, wide * s, s);
      g.fillStyle = '#06110B';
      g.font = f.sans(720, 34);
      g.fillText('Enter', (c + wide / 2) * s, (r + 0.54) * s);
      continue;
    }
    g.fillStyle = INK;
    g.font = f.sans(700, 38);
    g.fillText(k.c === '\b' ? '⌫' : k.c, (c + 0.5) * s, (r + 0.55) * s);
  }
  // the last row: plain colours for the sides
  g.fillStyle = '#C9CBC6';
  g.fillRect(0, 4 * s, 4 * s, s);
  g.fillStyle = '#0F7D48';
  g.fillRect(4 * s, 4 * s, 4 * s, s);
}
