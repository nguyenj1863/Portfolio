import type { Fonts } from '../stipple/picture';
import type { CityData } from './greenshift.city';

/** what is printed on the card of a neighbourhood, on the house's sign and on the panel at the back */

type G = CanvasRenderingContext2D;
const INK = '#141815';
const SOFT = '#5C645F';
const PAPER = '#FBFBF8';

/** the three things the city is measured by, each with a green of its own */
export const LAYERS = [
  { id: 'green', name: 'Green space', color: '#8CC265' },
  { id: 'rent', name: 'Rent', color: '#22B573' },
  { id: 'new', name: 'New development', color: '#1D7D52' },
] as const;

export interface Fact {
  name: string;
  green: number;
  rent: number;
  fresh: number;
  v: readonly number[];
}

const money = (n: number) => `$${n.toLocaleString('en-CA')}`;

function panel(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** break a name into lines that fit, after its spaces and hyphens */
function lines(g: G, text: string, w: number) {
  const words: string[] = [];
  let word = '';
  for (const c of text) {
    word += c;
    if (c === ' ' || c === '-' || c === '/') {
      words.push(word);
      word = '';
    }
  }
  words.push(word);
  const out: string[] = [];
  let line = '';
  for (const next of words) {
    if (line && g.measureText((line + next).trim()).width > w) {
      out.push(line.trim());
      line = '';
    }
    line += next;
  }
  return [...out, line.trim()];
}

export const CARD = { w: 560, h: 356 };
/** `k` 0..1: how far the bars have come */
export function drawCard(g: G, w: number, h: number, t: Fact, since: number, f: Fonts, k = 1) {
  panel(g, 2, 2, w - 4, h - 4, 22);
  g.fillStyle = PAPER;
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  let px = 45;
  g.font = f.sans(800, px);
  let name = lines(g, t.name, w - 64);
  while ((name.length > 2 || name.some((l) => g.measureText(l).width > w - 64)) && px > 26) {
    px -= 1;
    g.font = f.sans(800, px);
    name = lines(g, t.name, w - 64);
  }
  const top = name.length > 1 ? 58 : 76;
  name.forEach((l, i) => g.fillText(l, 32, top + i * px * 1.04));
  const rows = [
    { is: LAYERS[0], say: `${t.green}%` },
    { is: LAYERS[1], say: `${money(t.rent)} a month` },
    { is: LAYERS[2], say: `${t.fresh} since ${since}` },
  ];
  rows.forEach((r, i) => {
    const y = 156 + i * 69;
    g.fillStyle = INK;
    g.font = f.sans(620, 27);
    g.textAlign = 'left';
    g.fillText(r.is.name, 32, y);
    g.textAlign = 'right';
    g.fillStyle = SOFT;
    g.font = f.sans(560, 27);
    g.fillText(r.say, w - 32, y);
    g.fillStyle = '#E3E6E0';
    panel(g, 32, y + 13, w - 64, 13, 6.5);
    g.fill();
    g.fillStyle = r.is.color;
    panel(g, 32, y + 13, Math.max(13, (w - 64) * t.v[i] * k), 13, 6.5);
    g.fill();
  });
}

export const RENT = { w: 470, h: 250 };
export function drawRent(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#12A364';
  g.fillRect(0, 0, w, h);
  g.fillStyle = PAPER;
  g.fillRect(16, 16, w - 32, h - 32);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(700, 62);
  g.fillText('FOR', w / 2, 72);
  g.font = f.sans(860, 122);
  g.fillText('RENT', w / 2, 160);
}

export const BOARD = { w: 1960, h: 620 };
export function drawBoard(g: G, w: number, h: number, src: CityData, f: Fonts) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  // the map itself, greener where the city is
  g.save();
  g.translate(452, 318);
  const k = 800 / 21000;
  g.scale(k, k);
  g.lineWidth = 2.4 / k;
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  for (const t of src.tiles)
    for (const s of t.shape) {
      g.beginPath();
      for (let i = 0; i < s.length; i += 2) {
        if (i) g.lineTo(s[i], s[i + 1]);
        else g.moveTo(s[i], s[i + 1]);
      }
      g.closePath();
      const a = Math.min(1, t.green / 42);
      g.fillStyle = `rgb(${Math.round(251 - a * 122)},${Math.round(251 - a * 59)},${Math.round(248 - a * 158)})`;
      g.fill();
      g.stroke();
    }
  g.restore();
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = f.sans(820, 74);
  g.fillText('What lifts a neighbourhood', 930, 118);
  const rows: [string, string][] = [
    [LAYERS[0].name, 'the share of its land that is park or open space'],
    [LAYERS[1].name, 'what tenants pay on average, 2021 census'],
    [LAYERS[2].name, `applications to build there since ${src.since}`],
  ];
  rows.forEach(([a, b], i) => {
    const y = 218 + i * 116;
    g.fillStyle = LAYERS[i].color;
    g.beginPath();
    g.arc(956, y + 6, 26, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK;
    g.font = f.sans(760, 45);
    g.fillText(a, 1008, y);
    g.fillStyle = SOFT;
    g.font = f.sans(500, 36);
    g.fillText(b, 1008, y + 45);
  });
  g.fillStyle = SOFT;
  g.font = f.sans(500, 26);
  g.fillText(src.credit, 930, h - 44);
}
