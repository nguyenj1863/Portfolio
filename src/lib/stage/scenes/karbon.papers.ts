import type { Fonts } from '../stipple/picture';
import { ems, setLine, setWords } from '../type.ts';

/**
 * What the Karbon machine reads. All of it is made up: sample papers of the
 * kinds a business keeps, with nothing from any company in them. A question,
 * its answer on the terminal, the sentence on the slip and the place on the
 * page are one record, so they can't disagree.
 */

export type FieldKey = 'date' | 'total' | 'table' | 'clause';

export interface Field {
  key: FieldKey;
  /** on its card */
  label: string;
  value: string;
  ask: string;
  /** the sentence on the page that answers it, and the same in a word or two for the terminal */
  answer: string;
  says: string;
  /** where it is on the page (x, y, w, h), and how far across the page the light has to be to find it */
  box: [number, number, number, number];
  u: number;
}

export interface Paper {
  /** what kind it is, for the terminal and for people who don't see it */
  name: string;
  title: string;
  id: string;
  /** what it is asked first (a field) */
  first: number;
  fields: Field[];
  rows: string[][];
  bars?: number[];
}

export const PAGE = { w: 460, h: 600 };

export const PAPERS: Paper[] = [
  {
    name: 'Invoice',
    title: 'INVOICE',
    id: 'INV-0417',
    first: 1,
    rows: [
      ['Paper, A4', '12', '$96.00'],
      ['Toner', '4', '$388.50'],
      ['Service visit', '1', '$800.00'],
    ],
    fields: [
      { key: 'date', label: 'Date', value: '14 Mar', ask: 'When was it sent?', answer: 'Issued on 14 March 2026.', says: '14 March 2026', box: [262, 132, 166, 44], u: 0.8 },
      { key: 'total', label: 'Total', value: '$1,284.50', ask: 'How much is it?', answer: 'The total due is $1,284.50.', says: '$1,284.50', box: [212, 440, 216, 58], u: 0.62 },
      { key: 'table', label: 'Table', value: '3 rows', ask: 'How much toner?', answer: 'Toner: 4 boxes, $388.50.', says: '4 boxes', box: [28, 212, 404, 200], u: 0.42 },
      { key: 'clause', label: 'Clause', value: '', ask: 'When is it due?', answer: 'Payment is due within 30 days.', says: 'Within 30 days', box: [28, 528, 404, 42], u: 0.2 },
    ],
  },
  {
    name: 'Test report',
    title: 'TEST REPORT',
    id: 'RPT-118',
    first: 3,
    rows: [
      ['Unit 1', '36.2 °C', 'Pass'],
      ['Unit 2', '58.9 °C', 'Fail'],
      ['Unit 3', '41.7 °C', 'Pass'],
    ],
    bars: [36.2, 58.9, 41.7],
    fields: [
      { key: 'date', label: 'Date', value: '2 Apr', ask: 'When was it tested?', answer: 'Tested on 2 April 2026.', says: '2 April 2026', box: [262, 132, 166, 44], u: 0.8 },
      { key: 'total', label: 'Figure', value: '58.9 °C', ask: 'How hot did it get?', answer: 'Unit 2 peaked at 58.9 °C.', says: '58.9 °C', box: [250, 212, 182, 150], u: 0.64 },
      { key: 'table', label: 'Table', value: '3 rows', ask: 'How many passed?', answer: 'Two of three units passed.', says: 'Two of three', box: [28, 380, 404, 118], u: 0.42 },
      { key: 'clause', label: 'Finding', value: '', ask: 'Why did one fail?', answer: 'Unit 2 failed: its vent was blocked.', says: 'A blocked vent', box: [28, 528, 404, 42], u: 0.2 },
    ],
  },
  {
    name: 'Lease',
    title: 'LEASE',
    id: 'LSE-09',
    first: 1,
    rows: [
      ['Heat', 'Included', ''],
      ['Water', 'Included', ''],
      ['Parking', 'Extra', '$90.00'],
    ],
    fields: [
      { key: 'date', label: 'Date', value: '1 May', ask: 'When does it start?', answer: 'The lease starts on 1 May 2026.', says: '1 May 2026', box: [262, 132, 166, 44], u: 0.8 },
      { key: 'total', label: 'Rent', value: '$2,150.00', ask: 'What is the rent?', answer: 'Rent is $2,150.00 a month.', says: '$2,150.00', box: [212, 440, 216, 58], u: 0.62 },
      { key: 'table', label: 'Table', value: '3 rows', ask: 'What is included?', answer: 'Heat and water are included.', says: 'Heat and water', box: [28, 212, 404, 200], u: 0.42 },
      { key: 'clause', label: 'Clause', value: '', ask: 'How do we end it?', answer: 'Either side can end it with 60 days’ notice.', says: '60 days’ notice', box: [28, 528, 404, 42], u: 0.2 },
    ],
  },
];

const INK = '#141716';
const GREY = '#8D938F';
/** the green of what was found, and the marker it is found with */
const GREEN = '#16794B';
const MARKER = '#BFE2CE';

type G = CanvasRenderingContext2D;

/** grey bars that stand for lines of small print */
function small(g: G, x: number, y: number, w: number, lines: number, gap = 15, seed = 1) {
  g.fillStyle = '#B9BDB9';
  for (let i = 0; i < lines; i++) g.fillRect(x, y + i * gap, w * (i === lines - 1 ? 0.55 : 0.88 + 0.12 * Math.abs(Math.sin(seed + i * 2.3))), 6);
}

function body(g: G, p: Paper, f: Fonts, ink: string) {
  g.fillStyle = ink;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = f.sans(800, p.title.length > 8 ? 53 : 68);
  g.fillText(p.title, 26, 92);
  g.font = f.mono(600, 27);
  g.fillText(p.id, 30, 163);
  g.textAlign = 'right';
  g.fillText(p.fields[0].value + ' 2026', 422, 163);
  g.fillRect(28, 190, 404, 4);
  g.textAlign = 'left';
  const table = p.fields[2].box;
  const rows = p.rows;
  const step = (table[3] - 8) / (rows.length + (p.bars ? 0 : 0.6));
  let y = table[1] + step * 0.68;
  if (!p.bars) {
    g.font = f.mono(400, 20);
    g.fillStyle = GREY;
    g.fillText('Item', 40, y - 2);
    g.textAlign = 'right';
    g.fillText('Amount', 420, y - 2);
    g.textAlign = 'left';
    y += step * 0.6 + 6;
  }
  for (const [i, r] of rows.entries()) {
    const yy = y + i * step * (p.bars ? 1 : 0.98);
    g.fillStyle = ink;
    g.font = f.sans(600, 25);
    g.fillText(r[0], 40, yy);
    g.font = f.mono(400, 23);
    g.fillText(r[1], p.bars ? 170 : 236, yy);
    g.textAlign = 'right';
    g.fillText(r[2], 420, yy);
    g.textAlign = 'left';
    g.fillStyle = '#C9CCC8';
    g.fillRect(36, yy + step * 0.3, 388, 2);
  }
  if (p.bars) {
    small(g, 30, 222, 190, 8, 16, 3);
    const [bx, by, bw, bh] = p.fields[1].box;
    g.fillStyle = ink;
    g.fillRect(bx + 14, by + bh - 22, bw - 28, 3);
    p.bars.forEach((v, i) => {
      const h = (v / 62) * (bh - 42);
      g.fillStyle = i === 1 ? ink : '#9BA19D';
      g.fillRect(bx + 26 + i * 48, by + bh - 22 - h, 32, h);
    });
  } else {
    g.fillStyle = ink;
    g.font = f.sans(800, 38);
    g.textAlign = 'right';
    g.fillText(p.fields[1].value, 420, 483);
    g.textAlign = 'left';
    small(g, 30, 452, 160, 3, 16, 5);
  }
  g.fillStyle = ink;
  g.font = f.sans(600, 21);
  g.fillText(p.fields[3].answer, 36, 556, 388);
}

/** the page as it was scanned: grey, crooked, dirty */
export function drawRaw(g: G, p: Paper, f: Fonts, n: number) {
  const { w, h } = PAGE;
  g.fillStyle = '#E3E1D8';
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate((n % 2 ? 1 : -1) * 0.028);
  g.scale(0.97, 0.97);
  g.translate(-w / 2 + (n % 2 ? 5 : -4), -h / 2 + 4);
  g.globalAlpha = 0.72;
  body(g, p, f, '#474D49');
  g.restore();
  // what the copier added
  const shade = g.createLinearGradient(0, 0, 60, 0);
  shade.addColorStop(0, 'rgba(40,44,41,.42)');
  shade.addColorStop(1, 'rgba(40,44,41,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 60, h);
  let s = 11 + n * 97;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = 'rgba(30,34,31,.55)';
  for (let i = 0; i < 170; i++) {
    const r = 0.7 + rnd() * 1.7;
    g.fillRect(rnd() * w, rnd() * h, r, r);
  }
  g.fillStyle = 'rgba(30,34,31,.16)';
  g.fillRect(0, 306 + n * 50, w, 3);
  edge(g);
}

/** the same page once it has been read: what was found is framed, and what was asked for is marked */
export function drawRead(g: G, p: Paper, f: Fonts, asked: number | null = null) {
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, PAGE.w, PAGE.h);
  p.fields.forEach((q, i) => {
    g.fillStyle = i === asked ? MARKER : '#EAF4EE';
    g.fillRect(...q.box);
  });
  body(g, p, f, INK);
  p.fields.forEach((q, i) => {
    g.strokeStyle = i === asked ? GREEN : '#8DB9A2';
    g.lineWidth = i === asked ? 7 : 3;
    g.strokeRect(...q.box);
  });
  edge(g);
}

function edge(g: G) {
  g.strokeStyle = '#2A302D';
  g.lineWidth = 5;
  g.strokeRect(1.5, 1.5, PAGE.w - 3, PAGE.h - 3);
}

export const CARD = { w: 215, h: 158 };

/** the four cards of a paper, side by side */
export function drawCards(g: G, p: Paper, f: Fonts) {
  p.fields.forEach((q, i) => {
    g.save();
    g.translate(i * CARD.w, 0);
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, CARD.w, CARD.h);
    g.fillStyle = GREEN;
    g.fillRect(0, 0, CARD.w, 42);
    g.fillStyle = '#FFFFFF';
    g.font = f.sans(700, 29);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText(q.label, 13, 31);
    g.fillStyle = INK;
    if (q.key === 'table') {
      g.lineWidth = 5;
      g.strokeStyle = INK;
      for (let k = 0; k < 3; k++) {
        g.fillRect(18, 62 + k * 26, 74, 11);
        g.fillRect(110, 62 + k * 26, 36, 11);
        g.fillRect(162, 62 + k * 26, 36, 11);
      }
    } else if (q.key === 'clause') {
      [172, 146, 168, 96].forEach((w, k) => {
        if (k === 1) {
          g.fillStyle = MARKER;
          g.fillRect(12, 80, 160, 21);
        }
        g.fillStyle = k === 1 ? INK : '#A9AEAA';
        g.fillRect(18, 61 + k * 24, w, 10);
      });
    } else {
      g.font = f.sans(800, q.value.length > 8 ? 40 : 50);
      g.textAlign = 'center';
      g.fillText(q.value, CARD.w / 2, 116, CARD.w - 18);
    }
    g.strokeStyle = '#2A302D';
    g.lineWidth = 4;
    g.strokeRect(1, 1, CARD.w - 2, CARD.h - 2);
    g.restore();
  });
}

/** what comes out: the sentence that answers, marked */
export function drawAnswer(g: G, w: number, h: number, q: Field, f: Fonts) {
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const { px: size, lines } = setWords(q.answer, ems(g, (s) => f.sans(700, s)), w - 52, [60, 32], (n, s) => n * s * 1.22 < h - 40);
  g.font = f.sans(700, size);
  const step = size * 1.22;
  let y = (h - lines.length * step) / 2 + size * 0.9;
  for (const l of lines) {
    g.fillStyle = MARKER;
    g.fillRect(20, y - size * 0.86, g.measureText(l).width + 14, size * 1.12);
    g.fillStyle = INK;
    g.fillText(l, 26, y);
    y += step;
  }
  g.strokeStyle = '#2A302D';
  g.lineWidth = 4;
  g.strokeRect(1, 1, w - 2, h - 2);
}

/** the terminal: what was asked, and what came of it */
export function drawTerminal(g: G, w: number, h: number, t: { ask: string; says: string; busy?: boolean }, f: Fonts) {
  g.fillStyle = '#0B0C0B';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const x = 22;
  g.fillStyle = '#A3ABA6';
  g.font = f.mono(500, setLine(t.ask, ems(g, (s) => f.mono(500, s)), w - 2 * x, 35, 20));
  g.fillText(t.ask, x, 54);
  if (t.busy) {
    // it is still reading: a bar that fills
    g.fillStyle = '#2B302D';
    g.fillRect(x, 96, w - 2 * x, 8);
    return;
  }
  g.fillStyle = '#F6F6F2';
  g.font = f.sans(700, setLine(t.says, ems(g, (s) => f.sans(700, s)), w - 2 * x - 26, 52, 26));
  g.fillText(t.says, x, 116);
  // the cursor waits behind it
  g.fillStyle = '#1C8A58';
  if (t.says) g.fillRect(x + g.measureText(t.says).width + 12, 78, 14, 40);
}
