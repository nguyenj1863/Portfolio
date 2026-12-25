import type { Fonts } from '../stipple/picture';
import { wrapIn } from '../type.ts';

/**
 * What is printed on Karbon's page. All of it is made up: a sample inspection
 * report about a pump, with nothing from any company in it.
 */

/** the page's print: its size in its own units (a letter page) */
export const PAGE = { w: 1160, h: 1500 };
/** the slip's */
export const SLIP = { w: 640, h: 205 };

export interface Passage {
  id: 'table' | 'figure' | 'finding';
  /** what is marked (left, top, right, bottom), and where the lens is to read it */
  box: [number, number, number, number];
  look: [number, number];
  ask: string;
  answer: string;
  /** where the answer comes from */
  from: string;
}

const LEFT = 84;
const RIGHT = 1076;
/** the table: its first row, and how far it is from one to the next */
const ROW = 744;
const STEP = 52;
/** the figure: its bars stand on this line */
const BASE = 562;
const BARS = [51, 53, 55, 63, 58, 56];
const BX = 650;
const BW = 48;
const BG = 24;
const barTop = (v: number) => BASE - (v - 44) * 11.4;

export const PASSAGES: Passage[] = [
  { id: 'table', box: [LEFT - 12, ROW - 37, RIGHT + 12, ROW + 15], look: [640, ROW - 10], ask: 'What was the intake pressure?', answer: '41 psi', from: 'Table 1, page 4' },
  { id: 'figure', box: [BX + 3 * (BW + BG) - 9, barTop(63) - 40, BX + 3 * (BW + BG) + BW + 9, BASE + 36], look: [BX + 3 * (BW + BG) + 6, 474], ask: 'When was it hottest?', answer: 'Day 4', from: 'Figure 1, page 4' },
  { id: 'finding', box: [LEFT - 10, 1111, 702, 1149], look: [400, 1096], ask: 'What needs replacing?', answer: 'Intake valve', from: 'Findings, page 4' },
];

const INK = '#151817';
const ROWS = [
  ['Intake pressure', '41 psi', '45 psi'],
  ['Flow', '118 L/min', '110 L/min'],
  ['Casing', '63 °C', '65 °C'],
  ['Noise at 1 m', '71 dB', '75 dB'],
];

type G = CanvasRenderingContext2D;

export function drawPage(g: G, f: Fonts) {
  const { w, h } = PAGE;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = INK;
  g.textBaseline = 'alphabetic';
  const put = (s: string, x: number, y: number, right = false) => {
    g.textAlign = right ? 'right' : 'left';
    g.fillText(s, x, y);
  };
  const prose = (s: string, x: number, y: number, width: number, gap: number) => {
    for (const line of wrapIn(g, s, width)) {
      put(line, x, y);
      y += gap;
    }
    return y;
  };
  const rule = (y: number, t: number) => g.fillRect(LEFT, y, RIGHT - LEFT, t);

  g.font = f.mono(400, 23);
  put('Sample document, page 4 of 12', RIGHT, 74, true);
  g.font = f.sans(800, 118);
  put('Pump inspection', LEFT - 5, 184);
  rule(212, 6);
  g.font = f.mono(600, 25);
  put('Unit P-07', LEFT, 256);
  put('12 May 2026', 420, 256);
  put('Next check in 12 months', RIGHT, 256, true);

  const head = (s: string, y: number, x = LEFT) => {
    g.font = f.sans(700, 32);
    put(s, x, y);
  };
  head('Summary', 324);
  g.font = f.sans(500, 23);
  prose(
    'The pump ran for six days under a normal load. Pressure, flow, temperature and noise were read every morning before the shift. All four stayed inside their limits. The casing warmed up until the fourth day and cooled again once the room was aired. Two small leaks were closed on the spot and did not come back.',
    LEFT,
    364,
    480,
    31,
  );

  g.font = f.sans(600, 23);
  put('Figure 1. Casing temperature, °C', BX - 10, 324);
  g.fillRect(BX - 10, BASE, RIGHT - BX + 10, 3);
  BARS.forEach((v, i) => {
    const x = BX + i * (BW + BG);
    g.fillStyle = i === 3 ? INK : '#6E7571';
    g.fillRect(x, barTop(v), BW, BASE - barTop(v));
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.font = f.mono(600, 21);
    g.fillText(String(v), x + BW / 2, barTop(v) - 9);
    g.font = f.mono(400, 20);
    g.fillText(`Day ${i + 1}`, x + BW / 2, BASE + 26);
  });

  head('Table 1. Readings', 652);
  g.font = f.sans(600, 22);
  put('Measured', 760, 688, true);
  put('Limit', RIGHT, 688, true);
  rule(700, 3);
  ROWS.forEach((r, i) => {
    const y = ROW + i * STEP;
    g.font = f.sans(500, 28);
    put(r[0], LEFT, y);
    g.font = f.mono(600, 28);
    put(r[1], 760, y, true);
    g.font = f.mono(400, 28);
    put(r[2], RIGHT, y, true);
    g.fillStyle = '#B9BEBA';
    rule(y + 16, 1.5);
    g.fillStyle = INK;
  });

  head('Findings', 990);
  g.font = f.sans(500, 26);
  prose('The bearings, the belt and both couplings are in good order. The seat of one valve has worn through and lets a little water back.', LEFT, 1032, RIGHT - LEFT, 36);
  g.font = f.sans(700, 26);
  put('The intake valve should be replaced before June.', LEFT, 1140);

  g.font = f.sans(500, 20);
  prose('Readings were taken with the unit warm. A blank line in the log means that the unit was off that day. Limits are those of the manual, section 7. The next inspection should repeat all four readings and compare them with this table.', LEFT, 1212, RIGHT - LEFT, 28);
  rule(1330, 2);
  g.font = f.mono(400, 20);
  put('Pump inspection, unit P-07', LEFT, 1370);
  put('4 / 12', RIGHT, 1370, true);
}

export function drawSlip(g: G, p: Passage, f: Fonts) {
  const { w, h } = SLIP;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  // the green that marks the passage on the page
  g.fillStyle = '#16834C';
  g.fillRect(w - 14, 0, 14, h);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const x = 198;
  g.fillStyle = '#3C423E';
  g.font = f.sans(600, 26);
  g.fillText(p.ask, x, 52);
  g.fillStyle = INK;
  let px = 76;
  g.font = f.sans(800, px);
  while (g.measureText(p.answer).width > w - x - 30) g.font = f.sans(800, --px);
  g.fillText(p.answer, x - 3, 126);
  g.fillStyle = '#147A46';
  g.font = f.sans(700, 25);
  g.fillText(p.from, x, 174);
}
