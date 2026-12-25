import type { Fonts } from '../stipple/picture';

/**
 * What is printed on Karbon's papers. All of it is made up. The invoice is the
 * one from the case study (components/study/ScanTable.tsx); its amounts aren't
 * printed, they are set in type (build_karbon.py).
 */

type G = CanvasRenderingContext2D;
const INK = '#23211E';
const GREY = '#7C776E';
const LINE = '#CFC9BC';
export const GREEN = '#16794B';

/** the page: a thousand units wide, heights as in build_karbon.py (m) */
export const PAGE = { w: 1000, h: 1110 };
const HEAD = 200;
const ROW = 150;
const ITEMS: [string, string][] = [
  ['Shelf brackets', '40 × $6.50'],
  ['Desk lamps', '12 × $38.00'],
  ['Cable trays', '25 × $14.20'],
  ['Wall hooks', '60 × $1.90'],
];
/** where an amount belongs: its right edge, and how wide the frames for three and for four figures are */
const EDGE = 952;
const WIDE = [262, 343];
/** where the stamp comes down (from the left, from the top) */
export const STAMP = { x: 260, y: 1025, r: 78 };

const rounded = (g: G, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};

export function drawInvoice(g: G, f: Fonts) {
  g.fillStyle = '#FFFEFA';
  g.fillRect(0, 0, PAGE.w, PAGE.h);
  g.textBaseline = 'alphabetic';
  const put = (s: string, x: number, y: number, font: string, color = INK, right = false) => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = right ? 'right' : 'left';
    g.fillText(s, x, y);
  };
  put('Invoice 0147', 52, 96, f.sans(800, 74));
  put('May 14, 2026', EDGE, 92, f.mono(400, 30), GREY, true);
  put('Item', 54, 176, f.mono(600, 28), GREY);
  put('Amount', EDGE, 176, f.mono(600, 28), GREY, true);
  ITEMS.forEach(([name, sum], i) => {
    const y = HEAD + ROW * i;
    if (i % 2 === 0) {
      g.fillStyle = '#F5F1E7';
      g.fillRect(0, y, PAGE.w, ROW);
    }
    put(name, 52, y + 76, f.sans(700, 58));
    put(sum, 54, y + 118, f.mono(400, 29), GREY);
    pocket(g, y, WIDE[0]);
  });
  const y = HEAD + ROW * 4;
  g.fillStyle = INK;
  g.fillRect(40, y + 3, PAGE.w - 80, 5);
  put('Total', 52, y + 98, f.sans(800, 68));
  pocket(g, y, WIDE[1]);
  put('Checked', 54, STAMP.y + 10, f.mono(400, 28), GREY);
  g.strokeStyle = LINE;
  g.lineWidth = 3;
  g.setLineDash([9, 9]);
  g.beginPath();
  g.arc(STAMP.x, STAMP.y, STAMP.r - 9, 0, 7);
  g.stroke();
  g.setLineDash([]);
}

/** the empty frame an amount belongs in */
function pocket(g: G, y: number, w: number) {
  g.strokeStyle = LINE;
  g.lineWidth = 3;
  rounded(g, EDGE - w, y + 14, w + 6, ROW - 28, 12);
  g.stroke();
}

/** the green stamp's mark: a ring and a tick, as rubber prints them */
export const MARK = { w: 320, h: 320 };
export function drawMark(g: G) {
  g.translate(160, 160);
  g.rotate(-0.14);
  g.strokeStyle = g.fillStyle = GREEN;
  g.lineWidth = 15;
  g.beginPath();
  g.arc(0, 0, 128, 0, 7);
  g.stroke();
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, 106, 0, 7);
  g.stroke();
  g.lineWidth = 31;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-54, 4);
  g.lineTo(-15, 43);
  g.lineTo(59, -41);
  g.stroke();
  // rubber never takes ink evenly
  g.globalCompositeOperation = 'destination-out';
  let s = 7;
  const next = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < 260; i++) {
    g.globalAlpha = 0.35 + 0.4 * Math.abs(next());
    g.beginPath();
    g.arc(next() * 142, next() * 142, 0.8 + 2.4 * Math.abs(next()) ** 3 * 2, 0, 7);
    g.fill();
  }
}

/** the other pages, side by side on one canvas: a figure, a table and a letter (their shapes as in build_karbon.py) */
export const SUPPORT = { w: 1200, h: 740, each: 400, tall: [503, 622, 735] };
export function drawSupport(g: G, f: Fonts) {
  g.fillStyle = '#FFFEFA';
  g.fillRect(0, 0, SUPPORT.w, SUPPORT.h);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const title = (s: string, x: number) => {
    g.font = f.sans(800, 38);
    g.fillStyle = INK;
    g.fillText(s, x + 34, 66);
  };
  const lines = (x: number, y: number, n: number, short = 0.6) => {
    g.fillStyle = '#C9C4B8';
    for (let i = 0; i < n; i++) g.fillRect(x + 34, y + i * 27, (i === n - 1 ? short : 1 - 0.07 * ((i * 7) % 3)) * 332, 9);
  };
  // a figure: deliveries by month
  title('Figure 2', 0);
  const bars = [0.42, 0.55, 0.5, 0.78, 0.66, 0.92];
  bars.forEach((b, i) => {
    g.fillStyle = i === 5 ? GREEN : '#A9A498';
    g.fillRect(40 + i * 55, 390 - b * 270, 36, b * 270);
  });
  g.fillStyle = INK;
  g.fillRect(34, 390, 332, 5);
  lines(0, 424, 2);
  // a table
  title('Table 4', 400);
  for (let r = 0; r < 7; r++) {
    const y = 100 + r * 66;
    g.fillStyle = r % 2 ? '#FFFEFA' : '#F0ECE1';
    g.fillRect(434, y, 332, 66);
    g.fillStyle = r ? '#C2BDB1' : INK;
    g.fillRect(450, y + 28, r ? 104 - ((r * 13) % 34) : 82, 10);
    for (const x of [620, 710]) g.fillRect(x, y + 28, 40 - ((r * 11 + x) % 13), 10);
  }
  g.strokeStyle = LINE;
  g.lineWidth = 3;
  g.strokeRect(434, 100, 332, 462);
  // and words
  title('Terms', 800);
  lines(800, 104, 9);
  lines(800, 372, 6, 0.4);
  lines(800, 560, 5);
}
