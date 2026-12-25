import type { Fonts } from '../stipple/picture';
import { ems, setWords, wrapIn } from '../type.ts';

/** What one studies: four subjects, the notes that are open on the laptop, and the questions made from them. All of it is made up. */

type G = CanvasRenderingContext2D;

/** a subject: its name (on its book, its cards and their divider) and its colours */
export interface Subject {
  name: string;
  /** cloth and card; the same in the shade; and the marker on the page */
  color: string;
  deep: string;
  mark: string;
}

export const SUBJECTS: readonly Subject[] = [
  { name: 'Computer science', color: '#1E6672', deep: '#0E343B', mark: '#BDE2E5' },
  { name: 'Programming', color: '#434F9A', deep: '#20274F', mark: '#D3D8F6' },
  { name: 'Statistics', color: '#A97217', deep: '#573906', mark: '#F6DFA8' },
  { name: 'Mathematics', color: '#A8402F', deep: '#521B12', mark: '#F6CFC2' },
];

export interface Question {
  subject: 0 | 1 | 2 | 3;
  ask: string;
  options: readonly [string, string, string];
  right: 0 | 1 | 2;
  /** on the card once it is answered */
  because: string;
  /** where it comes from: a heading in the notes, and the sentence under it */
  title: string;
  passage: string;
  figure: (g: G, x: number, y: number, f: Fonts, c: Subject) => void;
}

/** the page on the screen, and the card: its own units; `tab` stands up from its top edge, and the answers are strips on it */
export const PAGE = { w: 1000, h: 628 };
export const CARD = { w: 900, h: 640, tab: 80 } as const;
export const STRIP = { x: 40, y: 262, w: 820, h: 108, gap: 14 } as const;

const INK = '#141816';
const GREY = '#8A938D';
const GREEN = '#16794B';
const PAPER = '#F5F0E4';

// ---------------------------------------------------------------------------
// the figures under the sentences
// ---------------------------------------------------------------------------

function cell(g: G, f: Fonts, text: string, x: number, y: number, w: number, h: number, on?: Subject) {
  g.fillStyle = on ? on.mark : '#fff';
  g.strokeStyle = on ? on.color : GREY;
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

function arrow(g: G, x0: number, x1: number, y: number, color: string) {
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 6;
  g.lineCap = 'butt';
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

function sign(g: G, f: Fonts, text: string, x: number, y: number) {
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(620, 52);
  g.fillText(text, x, y);
}

/** a curve along x, from its value at 0..1 */
function curve(g: G, x: number, y: number, w: number, at: (u: number) => number, color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i <= 60; i++) g.lineTo(x + (w * i) / 60, y - at(i / 60));
  g.stroke();
}

export const QUESTIONS: readonly Question[] = [
  {
    subject: 0,
    ask: 'Which data structure follows FIFO?',
    options: ['Stack', 'Queue', 'Tree'],
    right: 1,
    because: 'First in, first out.',
    title: 'Queues',
    passage: 'A queue removes items in the order they arrived: first in, first out.',
    figure(g, x, y, f, c) {
      arrow(g, x, x + 74, y + 44, GREY);
      ['4', '3', '2', '1'].forEach((t, i) => cell(g, f, t, x + 92 + i * 100, y, 88, 88, i === 3 ? c : undefined));
      arrow(g, x + 498, x + 580, y + 44, c.color);
    },
  },
  {
    subject: 2,
    ask: 'Which one resists outliers best?',
    options: ['Mean', 'Median', 'Range'],
    right: 1,
    because: 'It only looks at the value in the middle.',
    title: 'Outliers',
    passage: 'One extreme value pulls the mean far away, but hardly moves the median.',
    figure(g, x, y, _f, c) {
      g.strokeStyle = GREY;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(x, y + 64);
      g.lineTo(x + 600, y + 64);
      g.stroke();
      [20, 66, 96, 132, 168, 566].forEach((d, i) => {
        g.fillStyle = i === 5 ? INK : GREY;
        g.beginPath();
        g.arc(x + d, y + 64, 17, 0, 7);
        g.fill();
      });
      // the median stays with the others
      g.fillStyle = c.color;
      g.beginPath();
      g.moveTo(x + 114, y + 38);
      g.lineTo(x + 94, y + 4);
      g.lineTo(x + 134, y + 4);
      g.fill();
    },
  },
  {
    subject: 1,
    ask: 'In C++, what is 7 / 2?',
    options: ['3.5', '3', '4'],
    right: 1,
    because: 'Both are integers, so the rest is dropped.',
    title: 'Integer division',
    passage: 'Dividing two integers in C++ drops everything after the decimal point.',
    figure(g, x, y, f, c) {
      cell(g, f, '7', x, y, 88, 88);
      sign(g, f, '/', x + 121, y + 46);
      cell(g, f, '2', x + 154, y, 88, 88);
      sign(g, f, '=', x + 282, y + 44);
      cell(g, f, '3', x + 322, y, 88, 88, c);
    },
  },
  {
    subject: 3,
    ask: 'What is the derivative of sin x?',
    options: ['cos x', 'tan x', '−sin x'],
    right: 0,
    because: 'The slope of the sine is the cosine.',
    title: 'Derivatives',
    passage: 'At every point, the slope of the sine curve is the cosine of that point.',
    figure(g, x, y, _f, c) {
      curve(g, x, y + 44, 580, (u) => 36 * Math.sin(u * 4 * Math.PI), GREY, 6);
      curve(g, x, y + 44, 580, (u) => 36 * Math.cos(u * 4 * Math.PI), c.color, 8);
    },
  },
  {
    subject: 0,
    ask: 'Average cost of a hash table lookup?',
    options: ['O(n)', 'O(log n)', 'O(1)'],
    right: 2,
    because: 'The hash points straight at it.',
    title: 'Hash tables',
    passage: 'The hash of a key says which bucket it is in, however many keys there are.',
    figure(g, x, y, f, c) {
      cell(g, f, 'key', x, y, 120, 88);
      arrow(g, x + 138, x + 222, y + 44, c.color);
      ['', '', '7', ''].forEach((t, i) => cell(g, f, t, x + 240 + i * 100, y, 88, 88, i === 2 ? c : undefined));
    },
  },
  {
    subject: 2,
    ask: 'Two dice: what are the odds of a 7?',
    options: ['1 in 12', '1 in 7', '1 in 6'],
    right: 2,
    because: 'Six of the 36 ways they can fall.',
    title: 'Two dice',
    passage: 'Six of the 36 ways that two dice can fall add up to seven.',
    figure(g, x, y, _f, c) {
      const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
      [1, 6, 2, 5, 3, 4].forEach((n, i) => {
        const x0 = x + Math.floor(i / 2) * 218 + (i % 2) * 98;
        g.fillStyle = i % 2 ? c.mark : '#fff';
        g.strokeStyle = i % 2 ? c.color : GREY;
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(x0, y, 86, 86, 18);
        g.fill();
        g.stroke();
        g.fillStyle = INK;
        for (const p of pips[n]) {
          g.beginPath();
          g.arc(x0 + 21 + (p % 3) * 22, y + 21 + Math.floor(p / 3) * 22, 7.5, 0, 7);
          g.fill();
        }
      });
    },
  },
  {
    subject: 1,
    ask: 'Which smart pointer has one owner?',
    options: ['shared_ptr', 'weak_ptr', 'unique_ptr'],
    right: 2,
    because: 'It can be moved, but never copied.',
    title: 'Smart pointers',
    passage: 'A unique_ptr is the only owner of its object, and deletes it at the end.',
    figure(g, x, y, f, c) {
      cell(g, f, 'ptr', x, y, 120, 88, c);
      arrow(g, x + 138, x + 262, y + 44, c.color);
      cell(g, f, 'object', x + 282, y, 190, 88);
    },
  },
  {
    subject: 3,
    ask: 'A matrix with determinant 0 has no…',
    options: ['Trace', 'Inverse', 'Rank'],
    right: 1,
    because: 'What is squashed flat stays flat.',
    title: 'Determinants',
    passage: 'With determinant zero, a matrix squashes space flat, and nothing can undo it.',
    figure(g, x, y, _f, c) {
      g.strokeStyle = GREY;
      g.lineWidth = 4;
      g.fillStyle = '#fff';
      g.beginPath();
      g.rect(x + 4, y, 88, 88);
      g.fill();
      g.stroke();
      arrow(g, x + 124, x + 238, y + 44, GREY);
      g.strokeStyle = c.color;
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x + 270, y + 84);
      g.lineTo(x + 402, y + 4);
      g.stroke();
    },
  },
];

// ---------------------------------------------------------------------------
// the notes
// ---------------------------------------------------------------------------

const X = 74;
const PASSAGE = { size: 47, lead: 66, y: 202, w: 590 };

/** the lines the question is made from, on the page */
export function passage(g: G, q: Question, f: Fonts) {
  g.font = f.sans(520, PASSAGE.size);
  const lines = wrapIn(g, q.passage, PASSAGE.w);
  return { lines, box: { x: X, y: PASSAGE.y, w: PASSAGE.w, h: lines.length * PASSAGE.lead } };
}

/** `mark` (0..1): how far the marker has got over the sentence; `known`: it has been answered */
export function drawPage(g: G, w: number, h: number, q: Question, mark: number, known: boolean, f: Fonts) {
  const c = SUBJECTS[q.subject];
  g.fillStyle = '#F8F7F2';
  g.fillRect(0, 0, w, h);
  // the colour of its subject down the side, as on a notebook
  g.fillStyle = c.color;
  g.fillRect(0, 0, 26, h);
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = f.sans(800, 92);
  g.fillText(q.title, X - 4, 146);
  const { lines } = passage(g, q, f);
  const wide = lines.map((l) => g.measureText(l).width);
  let left = mark * wide.reduce((a, b) => a + b, 0);
  g.fillStyle = c.mark;
  wide.forEach((ww, i) => {
    const part = Math.max(0, Math.min(ww, left));
    left -= ww;
    if (part > 0) g.fillRect(X - 8, PASSAGE.y + i * PASSAGE.lead + 3, part + 16, PASSAGE.lead - 9);
  });
  g.fillStyle = INK;
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, X, PASSAGE.y + (i + 0.5) * PASSAGE.lead));
  if (known) tick(g, X + PASSAGE.w + 44, PASSAGE.y + PASSAGE.lead * 0.5, 17, GREEN, 9);
  q.figure(g, X, 462, f, c);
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

/** where a subject's tab stands on its cards (as on the dividers in the box) */
export const tabOf = (subject: number) => ({ x: 30 + subject * 124, w: 446 });

/** the card itself: what is asked, and once it is answered, why. The canvas begins at the top of its tab. */
export function drawCard(g: G, w: number, h: number, q: Question, a: Asked, f: Fonts) {
  const c = SUBJECTS[q.subject];
  g.fillStyle = c.color;
  g.fillRect(0, 0, w, h);
  // fibres in the board
  g.globalAlpha = 0.07;
  for (let i = 0; i < 420; i++) {
    const x = (i * 97.13) % w;
    const y = (i * 61.7 + i * i * 0.37) % h;
    const t = i * 2.399;
    g.strokeStyle = i % 2 ? '#fff' : '#000';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 17 * Math.cos(t), y + 17 * Math.sin(t));
    g.stroke();
  }
  g.globalAlpha = 1;
  const tab = tabOf(q.subject);
  g.fillStyle = PAPER;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(680, 44);
  g.fillText(!a.known && a.tried.length ? 'Try again' : c.name, tab.x + tab.w / 2, CARD.tab * 0.6);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#FFFDF7';
  const says = a.known ? q.because : q.ask;
  const { px, lines } = setWords(says, ems(g, (s) => f.sans(740, s)), w - 96, [86, 60], (n) => n <= 2);
  g.font = f.sans(740, px);
  const y0 = CARD.tab + 22 + (STRIP.y - 34 - lines.length * px * 1.06) / 2;
  lines.forEach((l, i) => g.fillText(l, 46, y0 + px * (0.86 + i * 1.06)));
}

/** one of the answers: a strip of paper */
export function drawStrip(g: G, w: number, h: number, q: Question, a: Asked, i: number, f: Fonts) {
  const c = SUBJECTS[q.subject];
  const right = a.known && i === q.right;
  const gone = a.tried.includes(i) || (a.known && !right);
  g.fillStyle = right ? GREEN : a.over === i && !gone && !a.known ? '#FFFFFF' : PAPER;
  g.fillRect(0, 0, w, h);
  if (gone) {
    // it goes into the colour of the card
    g.globalAlpha = 0.62;
    g.fillStyle = c.color;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
  const cx = 62;
  const cy = h / 2;
  if (right) tick(g, cx, cy, 20, '#fff', 10);
  else if (a.tried.includes(i)) {
    g.strokeStyle = c.deep;
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 14, cy - 14);
    g.lineTo(cx + 14, cy + 14);
    g.moveTo(cx + 14, cy - 14);
    g.lineTo(cx - 14, cy + 14);
    g.stroke();
  } else {
    g.strokeStyle = gone ? c.deep : c.color;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(cx, cy, 19, 0, Math.PI * 2);
    g.stroke();
    if (a.over === i && !a.known) {
      g.fillStyle = c.color;
      g.beginPath();
      g.arc(cx, cy, 10, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = right ? '#fff' : gone ? c.deep : INK;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = f.sans(660, 60);
  g.fillText(q.options[i], 116, cy + 4);
}
