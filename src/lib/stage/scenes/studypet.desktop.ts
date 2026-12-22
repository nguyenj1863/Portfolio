import type { Fonts } from '../stipple/picture';

/**
 * What is on the little desktop, in its own pixels: a document that is open,
 * the app's library behind it, and the taskbar the pet walks on.
 *
 * The questions are made up for the website. Their popups are pictures of the
 * real app showing these same five questions (public/images/stage/study-pet).
 */

type G = CanvasRenderingContext2D;
export type Box = readonly [x: number, y: number, w: number, h: number];

export interface Question {
  id: 'fifo' | 'stable' | 'bst' | 'hash' | 'dead';
  ask: string;
  options: readonly [string, string, string];
  right: 0 | 1 | 2;
  file: string;
  page: number;
  /** the page it comes from: heading, the passage, and one more line */
  title: string;
  passage: string;
  more: string;
  /** the question takes two lines, so its popup is taller */
  tall?: boolean;
}

export const BANK: readonly Question[] = [
  {
    id: 'fifo',
    ask: 'Which data structure follows FIFO?',
    options: ['Stack', 'Queue', 'Tree'],
    right: 1,
    file: 'Data structures notes.pdf',
    page: 4,
    title: 'Queues',
    passage: 'A queue removes items in the order they arrived: first in, first out.',
    more: 'A printer keeps its jobs in one.',
  },
  {
    id: 'stable',
    ask: 'Which of these sorts is stable?',
    options: ['Quicksort', 'Merge sort', 'Heapsort'],
    right: 1,
    file: 'Sorting notes.pdf',
    page: 2,
    title: 'Merge sort',
    passage: 'Merge sort keeps equal items in their original order.',
    more: 'A sort that does this is called stable.',
  },
  {
    id: 'bst',
    ask: 'What does an in-order walk of a binary search tree give you?',
    options: ['The keys in sorted order', 'The keys level by level', 'The leaves first'],
    right: 0,
    file: 'Data structures notes.pdf',
    page: 11,
    title: 'Walking a tree',
    passage: 'Left subtree, node, right subtree: the keys come out sorted.',
    more: 'This walk is called in-order.',
    tall: true,
  },
  {
    id: 'hash',
    ask: 'What is the average cost of a lookup in a hash table?',
    options: ['O(log n)', 'O(n)', 'O(1)'],
    right: 2,
    file: 'Data structures notes.pdf',
    page: 17,
    title: 'Hash tables',
    passage: 'With a good hash function the bucket is found directly.',
    more: 'More keys do not make it slower.',
    tall: true,
  },
  {
    id: 'dead',
    ask: 'Two threads each wait for a lock the other holds. What is this called?',
    options: ['Starvation', 'Deadlock', 'Paging'],
    right: 1,
    file: 'Operating systems notes.pdf',
    page: 23,
    title: 'Locks',
    passage: 'Neither thread can continue until the other lets go.',
    more: 'Taking locks in one fixed order avoids it.',
    tall: true,
  },
];

/** where things are on the app's popup (its own pixels, from its top left corner) */
export function popup(tall: boolean, answered: boolean) {
  const dy = tall ? 18 : 0;
  const y0 = (answered ? 71 : 92) + dy;
  return {
    w: 324,
    h: (answered ? 286 : 241) + dy,
    options: [0, 1, 2].map((i): Box => [16, y0 + i * 31, 292, 28]),
    later: [16, 192 + dy, 45, 28] as Box,
    skip: [168, 192 + dy, 41, 28] as Box,
    check: [217, 192 + dy, 91, 28] as Box,
    done: [262, 237 + dy, 46, 28] as Box,
    close: [282, 13, 26, 26] as Box,
  };
}
export const POPUP = { w: 324, tail: 7, most: 304 };

// ---------------------------------------------------------------------------
// the desktop
// ---------------------------------------------------------------------------

export const DESKTOP = { w: 820, h: 492, bar: 40 };
export const DOC: Box = [20, 16, 412, 420];
export const LIBRARY: Box = [421, 40, 384, 372];
const PAD = 27;
/** where the visitor's own typing goes */
export const NOTE: Box = [DOC[0] + PAD - 8, DOC[1] + DOC[3] - 47, DOC[2] - 2 * PAD + 16, 33];

const INK = '#141816';
const GREY = '#66706A';
const LINE = '#C9D0CA';
const GREEN = '#12915A';

function wrap(g: G, text: string, width: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  out.push(line);
  return out;
}

const PASSAGE = { size: 25.5, lead: 36, top: 118 };

/** the lines of the passage, as boxes on the desktop */
export function passage(g: G, q: Question, f: Fonts): { text: string; box: Box }[] {
  g.font = f.sans(560, PASSAGE.size);
  return wrap(g, q.passage, DOC[2] - 2 * PAD).map((text, i) => ({
    text,
    box: [DOC[0] + PAD, DOC[1] + PASSAGE.top + i * PASSAGE.lead, g.measureText(text).width, PASSAGE.lead - 5] as Box,
  }));
}

export function drawDesktop(g: G, q: Question, library: CanvasImageSource, clock: string, f: Fonts) {
  const { w, h, bar } = DESKTOP;
  wallpaper(g, w, h);
  const [lx, ly, lw, lh] = LIBRARY;
  shade(g, lx, ly, lw, lh, 12);
  g.drawImage(library, lx, ly, lw, lh);
  page(g, q, f);

  // the taskbar
  g.fillStyle = 'rgba(13, 24, 18, 0.93)';
  g.fillRect(0, h - bar, w, bar);
  g.fillStyle = 'rgba(255, 255, 255, 0.10)';
  g.fillRect(0, h - bar, w, 1);
  const cy = h - bar / 2;
  g.fillStyle = '#DCE8DF';
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.arc(24 + (i % 3) * 7, cy - 7 + Math.floor(i / 3) * 7, 2.1, 0, Math.PI * 2);
    g.fill();
  }
  // the document, the library
  g.fillStyle = '#F6F7F2';
  g.beginPath();
  g.roundRect(64, cy - 12, 19, 24, 3);
  g.fill();
  g.fillStyle = GREEN;
  for (const [i, k] of [11, 11, 7].entries()) g.fillRect(68, cy - 6 + i * 5, k, 2);
  g.fillStyle = '#4C6CA6';
  g.beginPath();
  g.roundRect(101, cy - 12, 24, 24, 6);
  g.fill();
  g.strokeStyle = '#F2F6FC';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(107, cy);
  g.lineTo(111.5, cy + 5);
  g.lineTo(119, cy - 5);
  g.stroke();
  g.fillStyle = '#26D980';
  g.fillRect(66, h - 4, 15, 3);
  g.fillRect(105, h - 4, 15, 3);
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.fillStyle = '#EEF3EE';
  g.font = f.sans(620, 19);
  g.fillText(clock, w - 18, cy + 1);
}

function wallpaper(g: G, w: number, h: number) {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#A9D9C2');
  sky.addColorStop(0.55, '#E3F0D2');
  sky.addColorStop(1, '#F4F3D8');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#FBFAE9';
  g.beginPath();
  g.arc(640, 58, 34, 0, Math.PI * 2);
  g.fill();
  const hill = (color: string, y: number, a: number, k: number, at: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 10) g.lineTo(x, y + Math.sin(x * k + at) * a + Math.sin(x * k * 2.3 + at * 1.7) * a * 0.3);
    g.lineTo(w, h);
    g.fill();
  };
  hill('#B4D9A2', 168, 44, 0.0078, 0.6);
  hill('#8CC57F', 238, 38, 0.0094, 2.4);
  hill('#54A36B', 322, 30, 0.0083, 4.4);
  hill('#2A7B51', 402, 20, 0.0105, 1.1);
}

function shade(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.save();
  g.shadowColor = 'rgba(8, 24, 14, 0.5)';
  g.shadowBlur = 44;
  g.shadowOffsetY = 14;
  g.fillStyle = 'rgba(24, 34, 29, 0.55)';
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.restore();
}

/** the document's window */
function page(g: G, q: Question, f: Fonts) {
  const [x, y, w, h] = DOC;
  shade(g, x, y, w, h, 10);
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 10);
  g.clip();
  g.fillStyle = '#FDFDFA';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#E4EAE4';
  g.fillRect(x, y, w, 37);
  g.fillStyle = GREEN;
  g.beginPath();
  g.roundRect(x + 13, y + 9, 16, 20, 3);
  g.fill();
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.font = f.sans(640, 17);
  g.fillText(q.file, x + 38, y + 20);
  g.strokeStyle = '#4A544D';
  g.lineWidth = 1.7;
  g.beginPath();
  g.moveTo(x + w - 58, y + 19);
  g.lineTo(x + w - 46, y + 19);
  g.moveTo(x + w - 27, y + 13);
  g.lineTo(x + w - 15, y + 25);
  g.moveTo(x + w - 15, y + 13);
  g.lineTo(x + w - 27, y + 25);
  g.stroke();

  g.textBaseline = 'alphabetic';
  g.fillStyle = INK;
  g.font = f.sans(800, 40);
  g.fillText(q.title, x + PAD - 1, y + 92);
  g.font = f.sans(560, 17);
  g.fillStyle = GREY;
  g.textAlign = 'right';
  g.fillText(`p. ${q.page}`, x + w - PAD, y + 90);
  g.textAlign = 'left';
  g.fillStyle = '#1D2420';
  const lines = passage(g, q, f);
  for (const l of lines) g.fillText(l.text, l.box[0], l.box[1] + 24);
  const end = y + PASSAGE.top + lines.length * PASSAGE.lead;
  const room = NOTE[1] - 12 - end;
  g.save();
  g.translate(x + PAD, end + 4);
  FIGURES[q.id](g, w - 2 * PAD, room, f);
  g.restore();
  g.restore();
}

/** the line at the bottom of the document that can be typed in */
export function drawNote(g: G, w: number, h: number, text: string, f: Fonts) {
  g.fillStyle = '#FDFDFA';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#EFF3EE';
  g.strokeStyle = LINE;
  g.lineWidth = 1.5;
  g.beginPath();
  g.roundRect(1, 1, w - 2, h - 2, 7);
  g.fill();
  g.stroke();
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = f.sans(600, 18);
  g.fillStyle = text ? INK : '#7D877F';
  g.fillText(text || 'Type a note', 12, h / 2 + 1.5);
  const at = text ? 13.5 + g.measureText(text).width : 9;
  g.fillStyle = GREEN;
  g.fillRect(at, 7, 2, h - 14);
}

/** the back of a question: the passage it was made from. Drawn from the bottom up, the paper goes on above it. */
export function drawBack(g: G, w: number, h: number, q: Question, f: Fonts) {
  g.fillStyle = '#FCFCF8';
  g.fillRect(0, 0, w, h);
  const top = h - 226;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = GREEN;
  g.font = f.sans(680, 13);
  g.fillText('FROM YOUR NOTES', 24, top + 20);
  g.font = f.sans(620, 26);
  const lines = wrap(g, q.passage, w - 48);
  lines.forEach((text, i) => {
    const y = top + 38 + i * 37;
    g.fillStyle = '#B8F2CC';
    g.beginPath();
    g.roundRect(19, y, g.measureText(text).width + 10, 31, 4);
    g.fill();
    g.fillStyle = INK;
    g.fillText(text, 24, y + 24);
  });
  g.fillStyle = GREY;
  g.font = f.sans(560, 14);
  g.fillText(`${q.file}, p. ${q.page}`, 24, h - 26);
}

/** a small card for the pile of questions that are known */
export function drawKnown(g: G, w: number, h: number) {
  g.fillStyle = '#FCFCF8';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#D3DAD4';
  for (const [i, k] of [0.62, 0.7, 0.4].entries()) g.fillRect(w * 0.1, h * (0.18 + i * 0.13), w * k, h * 0.05);
  g.strokeStyle = GREEN;
  g.lineWidth = h * 0.09;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w * 0.56, h * 0.74);
  g.lineTo(w * 0.67, h * 0.86);
  g.lineTo(w * 0.88, h * 0.58);
  g.stroke();
}

/** what a button looks like with the pointer on it, one under the other */
export const RINGS = { w: 300, h: 180, option: [0, 0, 300, 36] as Box, wide: [0, 40, 99, 36] as Box, small: [110, 40, 54, 36] as Box, icon: [180, 40, 34, 34] as Box };
export function drawRings(g: G) {
  g.strokeStyle = '#26D980';
  g.lineWidth = 2.6;
  for (const [x, y, w, h] of [RINGS.option, RINGS.wide, RINGS.small, RINGS.icon]) {
    g.fillStyle = 'rgba(38, 217, 128, 0.13)';
    g.beginPath();
    g.roundRect(x + 2, y + 2, w - 4, h - 4, 9);
    g.fill();
    g.stroke();
  }
}

export function drawCursor(g: G) {
  const p = [[2, 2], [2, 25], [7.6, 20], [11.4, 29], [15.6, 27.2], [11.9, 18.6], [19.4, 18.2]];
  g.beginPath();
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = '#0B0D0C';
  g.fill();
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.stroke();
}

/** stickers on the back of the monitor: nothing leaves this computer, and what it runs on */
export function drawSticker(g: G, w: number, h: number, i: number, f: Fonts) {
  g.lineJoin = g.lineCap = 'round';
  if (i === 0) {
    const cloud = () => {
      g.beginPath();
      g.arc(w * 0.33, h * 0.5, w * 0.13, Math.PI * 0.5, Math.PI * 1.45);
      g.arc(w * 0.47, h * 0.4, w * 0.165, Math.PI * 1.15, Math.PI * 1.85);
      g.arc(w * 0.67, h * 0.5, w * 0.13, Math.PI * 1.5, Math.PI * 0.5);
      g.closePath();
    };
    g.fillStyle = g.strokeStyle = '#FBFBF6';
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.49, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#7DB7E8';
    cloud();
    g.fill();
    g.lineWidth = w * 0.03;
    g.strokeStyle = '#17211B';
    cloud();
    g.stroke();
    g.strokeStyle = '#E4574B';
    g.lineWidth = w * 0.055;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.42, 0, Math.PI * 2);
    g.moveTo(w / 2 - w * 0.3, h / 2 - w * 0.3);
    g.lineTo(w / 2 + w * 0.3, h / 2 + w * 0.3);
    g.stroke();
    return;
  }
  // a glass of iced matcha with a green straw
  const cup = (grow: number) => {
    g.beginPath();
    g.moveTo(w * 0.17 - grow, h * 0.27 - grow);
    g.lineTo(w * 0.83 + grow, h * 0.27 - grow);
    g.lineTo(w * 0.73 + grow, h * 0.93 + grow);
    g.lineTo(w * 0.27 - grow, h * 0.93 + grow);
    g.closePath();
  };
  g.fillStyle = g.strokeStyle = '#FBFBF6';
  g.lineWidth = w * 0.2;
  g.beginPath();
  g.moveTo(w * 0.52, h * 0.5);
  g.lineTo(w * 0.68, h * 0.08);
  g.stroke();
  cup(w * 0.05);
  g.lineWidth = w * 0.08;
  g.fill();
  g.stroke();
  g.strokeStyle = '#26B26E';
  g.lineWidth = w * 0.08;
  g.beginPath();
  g.moveTo(w * 0.52, h * 0.5);
  g.lineTo(w * 0.68, h * 0.08);
  g.stroke();
  g.save();
  cup(0);
  g.clip();
  const mix = g.createLinearGradient(0, h * 0.3, 0, h * 0.93);
  mix.addColorStop(0, '#7DB553');
  mix.addColorStop(0.42, '#A9CF86');
  mix.addColorStop(1, '#F1F2E4');
  g.fillStyle = mix;
  g.fillRect(0, h * 0.36, w, h);
  g.fillStyle = 'rgba(255, 255, 255, 0.5)';
  for (const [x, y, a] of [[0.36, 0.42, 0.2], [0.6, 0.44, -0.3], [0.48, 0.56, 0.5]]) {
    g.save();
    g.translate(w * x, h * y);
    g.rotate(a);
    g.fillRect(-w * 0.08, -w * 0.08, w * 0.16, w * 0.16);
    g.restore();
  }
  g.restore();
  g.strokeStyle = '#17211B';
  g.lineWidth = w * 0.035;
  cup(0);
  g.stroke();
  g.fillStyle = '#17211B';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(800, w * 0.13);
  g.fillText('ICED', w / 2, h * 0.8);
}

/** a soft blob, for what stands on the desk */
export function drawShadow(g: G, w: number, h: number) {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  r.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  r.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------------------
// a figure for each page, w wide and h high
// ---------------------------------------------------------------------------

function cell(g: G, f: Fonts, text: string, x: number, y: number, w: number, h: number, on = false, r = 6) {
  g.fillStyle = on ? '#CFF3DB' : '#F3F5F1';
  g.strokeStyle = on ? GREEN : '#8D978F';
  g.lineWidth = on ? 2.6 : 1.8;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(700, Math.min(20, h * 0.54));
  g.fillText(text, x + w / 2, y + h / 2 + 1.5);
}

function arrow(g: G, x0: number, y0: number, x1: number, y1: number, color = GREEN) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1 - Math.cos(a) * 6, y1 - Math.sin(a) * 6);
  g.stroke();
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x1 - Math.cos(a - 0.45) * 11, y1 - Math.sin(a - 0.45) * 11);
  g.lineTo(x1 - Math.cos(a + 0.45) * 11, y1 - Math.sin(a + 0.45) * 11);
  g.fill();
}

function caption(g: G, f: Fonts, text: string, x: number, y: number) {
  g.fillStyle = GREY;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = f.sans(540, 16.5);
  g.fillText(text, x, y);
}

const more = (id: Question['id']) => BANK.find((q) => q.id === id)!.more;

const FIGURES: Record<Question['id'], (g: G, w: number, h: number, f: Fonts) => void> = {
  fifo(g, w, h, f) {
    const y = Math.min(24, h * 0.2);
    ['5', '4', '3', '2', '1'].forEach((t, i) => cell(g, f, t, 62 + i * 47, y, 41, 41, i === 4));
    arrow(g, 14, y + 20, 54, y + 20, '#8D978F');
    arrow(g, 62 + 5 * 47, y + 20, 62 + 5 * 47 + 42, y + 20);
    caption(g, f, 'in', 14, y + 6);
    caption(g, f, 'out', 62 + 5 * 47 + 4, y + 6);
    caption(g, f, more('fifo'), 0, Math.min(h - 6, y + 76));
  },
  stable(g, w, h, f) {
    const s = 37;
    ['2', '5a', '7'].forEach((t, i) => cell(g, f, t, i * (s + 5), 8, s, s, i === 1));
    ['3', '5b', '9'].forEach((t, i) => cell(g, f, t, w - (3 - i) * (s + 5) + 5, 8, s, s, i === 1));
    arrow(g, 60, 52, 98, 74);
    arrow(g, w - 60, 52, w - 98, 74);
    const x0 = (w - 6 * (s + 5) + 5) / 2;
    ['2', '3', '5a', '5b', '7', '9'].forEach((t, i) => cell(g, f, t, x0 + i * (s + 5), 80, s, s, i === 2 || i === 3));
    if (h > 150) caption(g, f, more('stable'), 0, 145);
  },
  bst(g, w, h, f) {
    const nodes: [string, number, number][] = [['4', 0, 0], ['2', -84, 42], ['6', 84, 42], ['1', -126, 86], ['3', -42, 86], ['5', 42, 86], ['7', 126, 86]];
    const x = w / 2;
    g.strokeStyle = '#8D978F';
    g.lineWidth = 2;
    for (const [a, b] of [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]]) {
      g.beginPath();
      g.moveTo(x + nodes[a][1], nodes[a][2] + 18);
      g.lineTo(x + nodes[b][1], nodes[b][2] + 18);
      g.stroke();
    }
    for (const [t, dx, y] of nodes) cell(g, f, t, x + dx - 17, y + 2, 34, 33, t === '1', 17);
    if (h > 146) caption(g, f, more('bst'), 0, 142);
  },
  hash(g, w, h, f) {
    cell(g, f, 'key', 0, 34, 62, 38);
    arrow(g, 70, 53, 108, 53);
    cell(g, f, 'hash', 114, 28, 72, 50, true, 25);
    arrow(g, 194, 53, 244, 53);
    for (let i = 0; i < 4; i++) cell(g, f, i === 1 ? 'value' : '', 252, i * 27 + 2, w - 252, 24, i === 1, 3);
    if (h > 140) caption(g, f, more('hash'), 0, 137);
  },
  dead(g, w, h, f) {
    const a = 0;
    const b = w - 108;
    cell(g, f, 'Thread 1', a, 4, 108, 36);
    cell(g, f, 'Thread 2', b, 70, 108, 36);
    cell(g, f, 'Lock B', b, 4, 108, 36, true, 18);
    cell(g, f, 'Lock A', a, 70, 108, 36, true, 18);
    arrow(g, a + 114, 22, b - 6, 22);
    arrow(g, b + 54, 46, b + 54, 66, '#8D978F');
    arrow(g, b - 6, 88, a + 114, 88);
    arrow(g, a + 54, 66, a + 54, 44, '#8D978F');
    g.fillStyle = GREY;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = f.sans(560, 15);
    g.fillText('waits for', w / 2, 11);
    g.fillText('waits for', w / 2, 102);
    if (h > 140) caption(g, f, more('dead'), 0, 137);
  },
};
