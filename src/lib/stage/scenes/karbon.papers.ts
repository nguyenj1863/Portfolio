import type { Fonts } from '../stipple/picture';

/**
 * What the Karbon machine reads. All of it is made up: sample papers of the
 * kinds a business keeps, with nothing from any company in them.
 */

export type FieldKey = 'date' | 'total' | 'table' | 'clause';

export interface Field {
  key: FieldKey;
  /** on its card */
  label: string;
  value: string;
  ask: string;
  answer: string;
  /** what stands before and after the answer on the page */
  before: string;
  after: string;
  /** where it is on the page (x, y, w, h), and how far across the page the light has to be to find it */
  box: [number, number, number, number];
  u: number;
}

export interface Paper {
  name: string;
  title: string;
  id: string;
  fields: Field[];
  rows: string[][];
  bars?: number[];
}

export const PAGE = { w: 460, h: 600 };

export const PAPERS: Paper[] = [
  {
    name: 'sample invoice',
    title: 'INVOICE',
    id: 'INV-0417',
    rows: [
      ['Paper, A4', '12', '$96.00'],
      ['Toner', '4', '$388.50'],
      ['Service visit', '1', '$800.00'],
    ],
    fields: [
      { key: 'date', label: 'Date', value: '14 Mar', ask: 'When was it sent?', answer: 'Issued on 14 March 2026.', before: 'Thank you for your order.', after: 'It covers deliveries made in February.', box: [262, 132, 166, 44], u: 0.8 },
      { key: 'total', label: 'Total', value: '$1,284.50', ask: 'How much is it?', answer: 'The total due is $1,284.50.', before: 'Prices include delivery.', after: 'Nothing has been paid so far.', box: [212, 440, 216, 58], u: 0.62 },
      { key: 'table', label: 'Table', value: '3 rows', ask: 'How much toner?', answer: 'Toner: 4 boxes, $388.50.', before: 'Paper, A4: 12 boxes, $96.00.', after: 'Service visit: 1, $800.00.', box: [28, 212, 404, 200], u: 0.42 },
      { key: 'clause', label: 'Clause', value: '', ask: 'When is it due?', answer: 'Payment is due within 30 days.', before: 'Please quote the invoice number when you pay.', after: 'Late payments add 1.5% a month.', box: [28, 528, 404, 42], u: 0.2 },
    ],
  },
  {
    name: 'sample test report',
    title: 'TEST REPORT',
    id: 'RPT-118',
    rows: [
      ['Unit 1', '36.2 °C', 'Pass'],
      ['Unit 2', '58.9 °C', 'Fail'],
      ['Unit 3', '41.7 °C', 'Pass'],
    ],
    bars: [36.2, 58.9, 41.7],
    fields: [
      { key: 'date', label: 'Date', value: '2 Apr', ask: 'When was it tested?', answer: 'Tested on 2 April 2026.', before: 'All units ran for eight hours.', after: 'The room was kept at 21 °C.', box: [262, 132, 166, 44], u: 0.8 },
      { key: 'total', label: 'Figure', value: '58.9 °C', ask: 'How hot did it get?', answer: 'Unit 2 peaked at 58.9 °C.', before: 'Figure 1 shows the highest temperature of each unit.', after: 'The limit is 50 °C.', box: [250, 212, 182, 150], u: 0.64 },
      { key: 'table', label: 'Table', value: '3 rows', ask: 'How many passed?', answer: 'Two of three units passed.', before: 'Results are listed in table 1.', after: 'Unit 2 will be tested again.', box: [28, 380, 404, 118], u: 0.42 },
      { key: 'clause', label: 'Finding', value: '', ask: 'Why did one fail?', answer: 'Unit 2 failed: its vent was blocked.', before: 'We opened the unit afterwards.', after: 'The others were clear.', box: [28, 528, 404, 42], u: 0.2 },
    ],
  },
  {
    name: 'sample lease',
    title: 'LEASE',
    id: 'LSE-09',
    rows: [
      ['Heat', 'Included', ''],
      ['Water', 'Included', ''],
      ['Parking', 'Extra', '$90.00'],
    ],
    fields: [
      { key: 'date', label: 'Date', value: '1 May', ask: 'When does it start?', answer: 'The lease starts on 1 May 2026.', before: 'This agreement is for one unit.', after: 'It runs for twelve months.', box: [262, 132, 166, 44], u: 0.8 },
      { key: 'total', label: 'Rent', value: '$2,150.00', ask: 'What is the rent?', answer: 'Rent is $2,150.00 a month.', before: 'The deposit is one month’s rent.', after: 'It is due on the first.', box: [212, 440, 216, 58], u: 0.62 },
      { key: 'table', label: 'Table', value: '3 rows', ask: 'What is included?', answer: 'Heat and water are included.', before: 'Table 1 lists the services.', after: 'Parking is $90.00 a month.', box: [28, 212, 404, 200], u: 0.42 },
      { key: 'clause', label: 'Clause', value: '', ask: 'How do we end it?', answer: 'Either side can end it with 60 days’ notice.', before: 'Notice has to be given in writing.', after: 'The deposit is returned within ten days.', box: [28, 528, 404, 42], u: 0.2 },
    ],
  },
];

const INK = '#141817';
const GREY = '#8D938F';
const GREEN = '#17A867';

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
  if (n === 1) {
    // somebody put their matcha down on it
    g.strokeStyle = 'rgba(110,150,70,.5)';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(348, 96, 58, 0.3, 5.6);
    g.stroke();
  }
  edge(g);
}

/** the same page once it has been read */
export function drawRead(g: G, p: Paper, f: Fonts) {
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, PAGE.w, PAGE.h);
  for (const q of p.fields) {
    const [x, y, w, h] = q.box;
    g.fillStyle = 'rgba(38,217,128,.2)';
    g.fillRect(x, y, w, h);
  }
  body(g, p, f, INK);
  g.strokeStyle = GREEN;
  g.lineWidth = 5;
  for (const q of p.fields) g.strokeRect(...q.box);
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
          g.fillStyle = '#6FE3A8';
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

/** break a line of text so that it fits */
export function wrap(g: G, text: string, width: number) {
  const out: string[] = [''];
  for (const word of text.split(' ')) {
    const line = out[out.length - 1];
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) out.push(word);
    else out[out.length - 1] = next;
  }
  return out;
}

/** what comes out: the sentence that answers, marked */
export function drawAnswer(g: G, w: number, h: number, q: Field, f: Fonts) {
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  let size = 60;
  let lines: string[] = [];
  for (; size > 30; size -= 2) {
    g.font = f.sans(700, size);
    lines = wrap(g, q.answer, w - 52);
    if (lines.length * size * 1.22 < h - 40 && lines.every((l) => g.measureText(l).width <= w - 52)) break;
  }
  const step = size * 1.22;
  let y = (h - lines.length * step) / 2 + size * 0.9;
  for (const l of lines) {
    g.fillStyle = '#6FE8AB';
    g.fillRect(20, y - size * 0.86, g.measureText(l).width + 14, size * 1.12);
    g.fillStyle = INK;
    g.fillText(l, 26, y);
    y += step;
  }
  g.strokeStyle = '#2A302D';
  g.lineWidth = 4;
  g.strokeRect(1, 1, w - 2, h - 2);
}

/** the answer where it was found */
export function drawExcerpt(g: G, w: number, h: number, p: Paper, q: Field, f: Fonts) {
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, w, h);
  g.fillStyle = GREY;
  g.font = f.mono(400, 32);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillText(`${p.id}, ${p.name}`, 54, 78);
  g.fillStyle = INK;
  g.fillRect(54, 104, w - 108, 4);
  const size = 54;
  const step = size * 1.34;
  let y = 184;
  for (const [text, hit] of [[q.before, false], [q.answer, true], [q.after, false]] as const) {
    g.font = f.sans(hit ? 700 : 500, size);
    for (const l of wrap(g, text, w - 116)) {
      if (hit) {
        g.fillStyle = '#6FE8AB';
        g.fillRect(48, y - size * 0.86, g.measureText(l).width + 14, size * 1.14);
      }
      g.fillStyle = hit ? INK : '#737976';
      g.fillText(l, 54, y);
      y += step;
    }
  }
  g.strokeStyle = '#2A302D';
  g.lineWidth = 6;
  g.strokeRect(2, 2, w - 4, h - 4);
}

/** the little display */
export function drawDisplay(g: G, w: number, h: number, text: string, f: Fonts, warn = false) {
  g.fillStyle = '#0C0F0D';
  g.fillRect(0, 0, w, h);
  g.fillStyle = warn ? '#F5F4EF' : '#2BE48A';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = f.mono(600, 47);
  const lines = wrap(g, text, w - 36);
  let y = lines.length > 1 ? 62 : 88;
  for (const l of lines) {
    g.fillText(l, 20, y);
    y += 54;
  }
  // the grid of its dots
  g.fillStyle = 'rgba(12,15,13,.34)';
  for (let x = 0; x < w; x += 5) g.fillRect(x, 0, 1.2, h);
  for (let yy = 0; yy < h; yy += 5) g.fillRect(0, yy, w, 1.2);
}

/** a note somebody left on the back of the machine */
export function drawNote(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#CFF0A8';
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.07)';
  g.fillRect(0, 0, w, 34);
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.save();
  g.translate(20, 92);
  g.rotate(-0.035);
  g.font = f.mono(600, 34);
  g.fillText('it skips', 0, 0);
  g.fillText('the tables', 0, 42);
  g.fillRect(-4, 27, 216, 5);
  g.fillRect(-4, -14, 172, 5);
  g.fillStyle = '#0E7A4A';
  g.fillText('fixed :)', 0, 104);
  g.restore();
}
