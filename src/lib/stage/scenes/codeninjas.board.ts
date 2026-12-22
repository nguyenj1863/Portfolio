import type { Fonts } from '../stipple/picture';

/** The whiteboard behind the course: the program on its front, the class on its back. */

type G = CanvasRenderingContext2D;

export type Lang = 'python' | 'javascript' | 'java' | 'c';
export const LANGS: Lang[] = ['python', 'javascript', 'java', 'c'];

/** the same program in the four languages */
const SYNTAX: Record<Lang, { name: string; head: string; call: (f: string) => string; tail: string }> = {
  python: { name: 'Python', head: 'def course():', call: (f) => `${f}()`, tail: '' },
  javascript: { name: 'JavaScript', head: 'function course() {', call: (f) => `${f}();`, tail: '}' },
  java: { name: 'Java', head: 'void course() {', call: (f) => `ninja.${f}();`, tail: '}' },
  c: { name: 'C', head: 'void course(void) {', call: (f) => `${f}();`, tail: '}' },
};

/** the board in millimetres; lines are counted from 0, the function's head */
export const BOARD = { w: 985, h: 745, first: 182, step: 84 };
export const lineY = (i: number) => (BOARD.h / 2 - (BOARD.first + i * BOARD.step)) / 1000;

export interface BoardState {
  lang: Lang;
  slot: string | null;
  note: string;
  tries: number;
}

const INK = '#121513';
const GREEN = '#0C7A44';

export function drawBoard(g: G, w: number, h: number, s: BoardState, f: Fonts) {
  g.fillStyle = '#FBFBF7';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.textAlign = 'left';

  // the four languages, the one in use underlined
  let x = 44;
  for (const l of LANGS) {
    const on = l === s.lang;
    g.font = f.sans(on ? 760 : 560, 40);
    g.fillStyle = on ? INK : 'rgba(18, 21, 19, 0.55)';
    const name = SYNTAX[l].name;
    g.fillText(name, x, 62);
    const width = g.measureText(name).width;
    if (on) {
      g.fillStyle = '#17B268';
      g.fillRect(x, 92, width, 8);
    }
    x += width + 46;
  }
  g.fillStyle = 'rgba(18, 21, 19, 0.16)';
  g.fillRect(0, 112, w, 3);

  const { head, call, tail } = SYNTAX[s.lang];
  const lines = [head, call('walk'), s.slot ? call(s.slot) : null, call('climb'), call('finish'), tail];
  lines.forEach((text, i) => {
    const y = BOARD.first + i * BOARD.step;
    if (text === '') return;
    g.textAlign = 'right';
    g.font = f.mono(400, 38);
    g.fillStyle = 'rgba(18, 21, 19, 0.5)';
    g.fillText(String(i + 1), 116, y + 2);
    g.textAlign = 'left';
    const body = i > 0 && i < 5;
    const at = 146 + (body ? 78 : 0);
    if (text === null) {
      // the missing one
      g.strokeStyle = '#17B268';
      g.lineWidth = 5;
      g.setLineDash([16, 11]);
      g.beginPath();
      g.roundRect(at - 14, y - 35, 372, 70, 13);
      g.stroke();
      g.setLineDash([]);
      return;
    }
    g.font = f.mono(600, 65);
    g.fillStyle = i === 2 ? GREEN : INK;
    g.fillText(text, at, y);
  });

  g.font = f.sans(700, 48);
  g.fillStyle = GREEN;
  g.fillText(s.note, 44, h - 52);
  g.textAlign = 'right';
  g.font = f.mono(500, 38);
  g.fillStyle = 'rgba(18, 21, 19, 0.6)';
  g.fillText(`try ${s.tries}`, w - 40, h - 50);
}

/** a class photo, drawn with a marker: one small face for each of a hundred-odd students */
export function drawFaces(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#FBFBF7';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = f.sans(760, 44);
  g.fillText('Class photo', 40, 54);
  let seed = 20230417;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const cols = 13;
  const rows = 8;
  const cw = (w - 56) / cols;
  const ch = (h - 116) / rows;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      g.save();
      g.translate(28 + (i + 0.5) * cw + (rnd() - 0.5) * 5, 100 + (j + 0.52) * ch + (rnd() - 0.5) * 6);
      g.rotate((rnd() - 0.5) * 0.14);
      face(g, 23 + rnd() * 3.5, rnd);
      g.restore();
    }
}

function face(g: G, r: number, rnd: () => number) {
  const dark = rnd() < 0.72;
  const hair = Math.floor(rnd() * 8);
  g.strokeStyle = INK;
  g.lineWidth = 3;
  // the head
  g.beginPath();
  const square = rnd() < 0.3 ? r * 0.55 : r * 0.92;
  g.roundRect(-r, -r, r * 2, r * 2.05, square);
  g.fillStyle = '#FBFBF7';
  g.fill();
  g.stroke();
  // the hair
  g.fillStyle = dark ? INK : 'rgba(18, 21, 19, 0.38)';
  g.beginPath();
  if (hair === 0) {
    g.arc(0, -r * 0.18, r * 1.04, Math.PI * 1.02, Math.PI * 1.98);
  } else if (hair === 1) {
    // to one side
    g.moveTo(-r * 1.04, -r * 0.1);
    g.quadraticCurveTo(-r, -r * 1.35, r * 0.2, -r * 1.2);
    g.quadraticCurveTo(r * 1.15, -r * 1.05, r * 1.04, -r * 0.1);
    g.quadraticCurveTo(r * 0.5, -r * 0.65, -r * 0.3, -r * 0.62);
    g.quadraticCurveTo(-r * 0.8, -r * 0.5, -r * 1.04, -r * 0.1);
  } else if (hair === 2) {
    // curls
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * (1.02 + (k / 6) * 0.96);
      g.moveTo(Math.cos(a) * r + r * 0.34, Math.sin(a) * r * 0.95);
      g.arc(Math.cos(a) * r, Math.sin(a) * r * 0.95, r * 0.34, 0, Math.PI * 2);
    }
  } else if (hair === 3) {
    // long, down both sides
    g.moveTo(-r * 1.12, r * 0.95);
    g.quadraticCurveTo(-r * 1.35, -r * 1.4, 0, -r * 1.22);
    g.quadraticCurveTo(r * 1.35, -r * 1.4, r * 1.12, r * 0.95);
    g.lineTo(r * 0.78, r * 0.9);
    g.quadraticCurveTo(r * 0.95, -r * 0.6, 0, -r * 0.62);
    g.quadraticCurveTo(-r * 0.95, -r * 0.6, -r * 0.78, r * 0.9);
  } else if (hair === 4) {
    // spikes
    g.moveTo(-r * 1.02, -r * 0.3);
    for (let k = 0; k <= 6; k++) {
      const u = k / 6;
      g.lineTo((-1.02 + u * 2.04) * r, (k % 2 ? -1.42 : -0.98) * r);
    }
    g.lineTo(r * 1.02, -r * 0.3);
    g.lineTo(0, -r * 0.7);
  } else if (hair === 5) {
    // two buns
    g.arc(-r * 0.78, -r * 1.08, r * 0.36, 0, Math.PI * 2);
    g.moveTo(r * 0.78 + r * 0.36, -r * 1.08);
    g.arc(r * 0.78, -r * 1.08, r * 0.36, 0, Math.PI * 2);
    g.moveTo(r, -r * 0.45);
    g.arc(0, -r * 0.2, r * 1.03, Math.PI * 1.1, Math.PI * 1.9);
  } else if (hair === 6) {
    // a cap
    g.moveTo(-r * 1.04, -r * 0.42);
    g.quadraticCurveTo(-r * 0.95, -r * 1.35, 0, -r * 1.32);
    g.quadraticCurveTo(r * 0.95, -r * 1.35, r * 1.04, -r * 0.42);
    g.lineTo(r * 1.6, -r * 0.32);
    g.lineTo(r * 1.5, -r * 0.5);
    g.lineTo(-r * 1.04, -r * 0.42);
  } else {
    // a covered head
    g.moveTo(-r * 1.1, r * 1.1);
    g.quadraticCurveTo(-r * 1.35, -r * 1.5, 0, -r * 1.34);
    g.quadraticCurveTo(r * 1.35, -r * 1.5, r * 1.1, r * 1.1);
    g.lineTo(r * 0.6, r * 0.86);
    g.quadraticCurveTo(r * 0.98, -r * 0.72, 0, -r * 0.72);
    g.quadraticCurveTo(-r * 0.98, -r * 0.72, -r * 0.6, r * 0.86);
  }
  g.fill();
  // one in eight wears a green band
  if (rnd() < 0.13) {
    g.fillStyle = '#17B268';
    g.fillRect(-r * 1.02, -r * 0.52, r * 2.04, r * 0.3);
  }
  // eyes, and a pair of glasses now and then
  g.fillStyle = INK;
  const ey = r * 0.08;
  const ex = r * (0.34 + rnd() * 0.08);
  const wink = rnd() < 0.08;
  for (const s of [-1, 1]) {
    g.beginPath();
    if (wink && s > 0) {
      g.moveTo(ex - 5, ey);
      g.lineTo(ex + 5, ey);
      g.stroke();
      continue;
    }
    g.arc(s * ex, ey, 2.7, 0, Math.PI * 2);
    g.fill();
  }
  if (rnd() < 0.24) {
    g.lineWidth = 2.2;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * ex, ey, r * 0.27, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-ex + r * 0.27, ey);
    g.lineTo(ex - r * 0.27, ey);
    g.stroke();
  }
  // the mouth
  g.lineWidth = 2.8;
  g.beginPath();
  const m = rnd();
  if (m < 0.62) g.arc(0, r * 0.34, r * (0.26 + rnd() * 0.12), 0.25, Math.PI - 0.25);
  else if (m < 0.8) {
    g.arc(0, r * 0.4, r * 0.28, 0, Math.PI);
    g.closePath();
    g.fill();
  } else if (m < 0.92) {
    g.moveTo(-r * 0.22, r * 0.55);
    g.lineTo(r * 0.24, r * 0.5);
  } else g.arc(0, r * 0.56, r * 0.13, 0, Math.PI * 2);
  g.stroke();
}

/** the net under the hole */
export function drawNet(g: G, w: number, h: number) {
  g.strokeStyle = 'rgba(18, 21, 19, 0.85)';
  g.lineWidth = 3;
  const n = 14;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    g.moveTo((i / n) * w, 0);
    g.lineTo((i / n) * w, h);
  }
  const m = 8;
  for (let i = 0; i <= m; i++) {
    g.moveTo(0, (i / m) * h);
    g.lineTo(w, (i / m) * h);
  }
  g.stroke();
}

export function drawFlag(g: G, w: number, h: number) {
  g.fillStyle = '#26D980';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#06110B';
  g.lineWidth = h * 0.13;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w * 0.36, h * 0.52);
  g.lineTo(w * 0.47, h * 0.7);
  g.lineTo(w * 0.66, h * 0.3);
  g.stroke();
}

/** what it is thinking */
export function drawThought(g: G, w: number, h: number, text: string, f: Fonts) {
  g.fillStyle = '#FBFBF7';
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(w * 0.36, h * 0.74);
  g.lineTo(w * 0.4, h * 0.95);
  g.lineTo(w * 0.58, h * 0.76);
  g.stroke();
  g.beginPath();
  g.roundRect(w * 0.1, h * 0.06, w * 0.8, h * 0.7, h * 0.24);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(w * 0.375, h * 0.7);
  g.lineTo(w * 0.415, h * 0.88);
  g.lineTo(w * 0.55, h * 0.7);
  g.fill();
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(800, h * 0.5);
  g.fillText(text, w / 2, h * 0.43);
}
