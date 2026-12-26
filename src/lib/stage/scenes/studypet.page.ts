import type { Fonts } from '../stipple/picture';
import { ems, setWords, wrapIn } from '../type.ts';

/** The notes that are open on the laptop, the questions made from them, and the card that asks. All of it is made up. */

type G = CanvasRenderingContext2D;

export interface Question {
  ask: string;
  options: readonly [string, string, string];
  right: 0 | 1 | 2;
  /** said once it is answered */
  because: string;
  /** where it comes from: the file, the page, its heading and the sentence */
  source: string;
  title: string;
  passage: string;
  figure: (g: G, x: number, y: number, f: Fonts) => void;
}

export const PAGE = { w: 1000, h: 628 };
export const CARD = { w: 1000, h: 700, small: 652 };

const INK = '#141816';
const GREY = '#6B746E';
const GREEN = '#16834C';
const MARK = '#BDE8CB';

// ---------------------------------------------------------------------------
// the notes
// ---------------------------------------------------------------------------

function cell(g: G, f: Fonts, text: string, x: number, y: number, w: number, h: number, on = false) {
  g.fillStyle = on ? MARK : '#fff';
  g.strokeStyle = on ? GREEN : '#8A938D';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(x, y, w, h, 12);
  g.fill();
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(700, 42);
  g.fillText(text, x + w / 2, y + h / 2 + 3);
}

function arrow(g: G, x0: number, x1: number, y: number, on: boolean) {
  g.strokeStyle = g.fillStyle = on ? GREEN : '#8A938D';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1 - 14, y);
  g.stroke();
  g.beginPath();
  g.moveTo(x1, y);
  g.lineTo(x1 - 24, y - 14);
  g.lineTo(x1 - 24, y + 14);
  g.fill();
}

export const QUESTIONS: readonly Question[] = [
  {
    ask: 'Which data structure follows FIFO?',
    options: ['Stack', 'Queue', 'Tree'],
    right: 1,
    because: 'First in, first out.',
    source: 'Data structures notes, page 4',
    title: 'Queues',
    passage: 'A queue removes items in the order they arrived: first in, first out.',
    figure(g, x, y, f) {
      arrow(g, x, x + 74, y + 44, false);
      ['4', '3', '2', '1'].forEach((t, i) => cell(g, f, t, x + 92 + i * 100, y, 88, 88, i === 3));
      arrow(g, x + 498, x + 580, y + 44, true);
    },
  },
  {
    ask: 'Which of these sorts is stable?',
    options: ['Merge sort', 'Quicksort', 'Heapsort'],
    right: 0,
    because: 'Equal items keep their order.',
    source: 'Sorting notes, page 2',
    title: 'Merge sort',
    passage: 'Merge sort keeps equal items in their original order.',
    figure(g, x, y, f) {
      ['2', '3', '5a', '5b', '7'].forEach((t, i) => cell(g, f, t, x + i * 100, y, 88, 88, i === 2 || i === 3));
    },
  },
  {
    ask: 'What is the average cost of a hash table lookup?',
    options: ['O(n)', 'O(log n)', 'O(1)'],
    right: 2,
    because: 'The hash points straight at it.',
    source: 'Data structures notes, page 17',
    title: 'Hash tables',
    passage: 'The hash of a key says which bucket it is in, however many keys there are.',
    figure(g, x, y, f) {
      cell(g, f, 'key', x, y, 120, 88);
      arrow(g, x + 138, x + 222, y + 44, true);
      ['', '', '7', ''].forEach((t, i) => cell(g, f, t, x + 240 + i * 100, y, 88, 88, i === 2));
    },
  },
];

const X = 62;
const PASSAGE = { size: 45, lead: 64, y: 226, w: 570 };

/** the lines the question is made from, on the page */
export function passage(g: G, q: Question, f: Fonts) {
  g.font = f.sans(520, PASSAGE.size);
  const lines = wrapIn(g, q.passage, PASSAGE.w);
  return { lines, box: { x: X, y: PASSAGE.y, w: PASSAGE.w, h: lines.length * PASSAGE.lead } };
}

/** `mark` (0..1): how far the marker has got over the sentence; `known`: it has been answered */
export function drawPage(g: G, w: number, h: number, q: Question, mark: number, known: boolean, f: Fonts) {
  g.fillStyle = '#F8F7F2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#E4E4DD';
  g.fillRect(0, 0, w, 66);
  g.fillStyle = GREY;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = f.sans(600, 34);
  g.fillText(q.source, X, 35);
  g.fillStyle = INK;
  g.textBaseline = 'alphabetic';
  g.font = f.sans(800, 92);
  g.fillText(q.title, X - 4, 178);
  const { lines } = passage(g, q, f);
  const wide = lines.map((l) => g.measureText(l).width);
  let left = mark * wide.reduce((a, b) => a + b, 0);
  g.fillStyle = MARK;
  wide.forEach((ww, i) => {
    const part = Math.max(0, Math.min(ww, left));
    left -= ww;
    if (part > 0) g.fillRect(X - 8, PASSAGE.y + i * PASSAGE.lead + 3, part + 16, PASSAGE.lead - 9);
  });
  g.fillStyle = INK;
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, X, PASSAGE.y + (i + 0.5) * PASSAGE.lead));
  if (known) tick(g, X - 34, PASSAGE.y + PASSAGE.lead * 0.5, 13, GREEN, 7);
  q.figure(g, X, 470, f);
}

function tick(g: G, x: number, y: number, s: number, color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x - s, y + s * 0.1);
  g.lineTo(x - s * 0.25, y + s * 0.8);
  g.lineTo(x + s, y - s * 0.75);
  g.stroke();
}

// ---------------------------------------------------------------------------
// the card
// ---------------------------------------------------------------------------

export interface Asked {
  /** answers that were wrong */
  tried: readonly number[];
  /** it has been answered */
  known: boolean;
  /** the pointer is on this one */
  over: number;
}

/** where the answers are on the card (its own units, from its top left corner) */
export function rows(small: boolean) {
  const y0 = small ? 224 : 296;
  const h = small ? 126 : 112;
  return [0, 1, 2].map((i) => ({ x: 40, y: y0 + i * (h + 10), w: CARD.w - 80, h }));
}

/** in the colours of the app's own question window */
export function drawCard(g: G, w: number, h: number, q: Question, a: Asked, small: boolean, f: Fonts) {
  g.fillStyle = '#212A26';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'left';
  const verdict = a.known ? 'Correct' : a.tried.length ? 'Not quite. Try again.' : '';
  let top = 40;
  if (!small) {
    g.textBaseline = 'middle';
    g.font = f.sans(620, 41);
    g.fillStyle = a.known ? '#7FDCA5' : verdict ? '#F0EFE8' : '#A9B4AE';
    if (a.known) tick(g, 70, 68, 17, '#7FDCA5', 8);
    g.fillText(a.known ? `Correct. ${q.because}` : verdict || q.source, a.known ? 104 : 52, 70);
    top = 108;
  }
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#FBFBF7';
  const { px, lines } = setWords(q.ask, ems(g, (s) => f.sans(740, s)), w - 104, [78, 56], (n) => n <= 2);
  g.font = f.sans(740, px);
  const room = 168;
  const y0 = top + (room - lines.length * px * 1.06) / 2;
  lines.forEach((l, i) => g.fillText(l, 50, y0 + px * (0.88 + i * 1.06)));

  rows(small).forEach((r, i) => {
    const right = a.known && i === q.right;
    const wrong = a.tried.includes(i);
    const over = !a.known && !wrong && a.over === i;
    g.globalAlpha = wrong || (a.known && !right) ? 0.42 : 1;
    g.fillStyle = right ? GREEN : over ? '#40504A' : '#2D3833';
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, 20);
    g.fill();
    const cx = r.x + 58;
    const cy = r.y + r.h / 2;
    if (right) tick(g, cx, cy, 19, '#fff', 9);
    else if (wrong) {
      g.strokeStyle = '#F0EFE8';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx - 13, cy - 13);
      g.lineTo(cx + 13, cy + 13);
      g.moveTo(cx + 13, cy - 13);
      g.lineTo(cx - 13, cy + 13);
      g.stroke();
    } else {
      g.strokeStyle = over ? '#F0EFE8' : '#93A099';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(cx, cy, 19, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = '#FBFBF7';
    g.textBaseline = 'middle';
    g.font = f.sans(620, small ? 62 : 57);
    g.fillText(q.options[i], r.x + 108, cy + 4);
    g.globalAlpha = 1;
  });
}
