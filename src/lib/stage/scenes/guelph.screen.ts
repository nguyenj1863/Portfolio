import { TECH_ACTIVE } from '../palette';
import type { Fonts } from '../stipple/picture';
import { BARS, REQUESTS, bar, came, tick } from './guelph.call';

/** The small monitor: what somebody needs, how they say it, and a green mark once it is put right. */

type G = CanvasRenderingContext2D;

/** a millimetre of the model is a unit */
export const SCREEN = { w: 706, h: 404 };

const BLACK = '#0E100F';
const WHITE = '#F6F6F2';
const REST = '#6C726E';
const LEFT = 50;
const TITLE = 172;
const LINE = 286;

/** one size for all of them: the largest at which the longest fits */
export function sizeOf(g: G, fonts: Fonts) {
  g.font = fonts.sans(600, 100);
  const most = Math.max(...REQUESTS.map((r) => g.measureText(r.says).width));
  return Math.min(86, Math.floor(((SCREEN.w - LEFT * 2) / most) * 100));
}

/** `n`: the request; `t`: seconds since it came up */
export function drawScreen(g: G, fonts: Fonts, px: number, n: number, t: number) {
  const { w, h } = SCREEN;
  g.fillStyle = BLACK;
  g.fillRect(0, 0, w, h);
  const k = came(t);

  // the new one pushes the last one up and out of its line
  g.save();
  g.beginPath();
  g.rect(0, TITLE - px * 0.98, w, px * 1.34);
  g.clip();
  g.font = fonts.sans(600, px);
  g.textBaseline = 'alphabetic';
  g.fillStyle = WHITE;
  const last = REQUESTS[(n + REQUESTS.length - 1) % REQUESTS.length];
  if (k < 1) {
    g.globalAlpha = 1 - k;
    g.fillText(last.says, LEFT, TITLE - k * px * 1.3);
  }
  g.globalAlpha = k;
  g.fillText(REQUESTS[n].says, LEFT, TITLE + (1 - k) * px * 1.3);
  g.restore();

  // the voice: dots until it comes to them. The last one's lies down again first
  const right = w - LEFT - 96;
  const step = (right - LEFT) / (BARS - 1);
  const thin = step * 0.46;
  g.lineCap = 'round';
  g.lineWidth = thin;
  const old = (n + REQUESTS.length - 1) % REQUESTS.length;
  for (let i = 0; i < BARS; i++) {
    const up = k < 1 ? bar(old, i, 99) * (1 - k) : bar(n, i, t);
    const high = up * 50;
    const x = LEFT + thin / 2 + i * step;
    g.strokeStyle = up > 0.02 ? WHITE : REST;
    g.beginPath();
    g.moveTo(x, LINE - high);
    g.lineTo(x, LINE + high + 0.01);
    g.stroke();
  }

  // the mark
  const done = k < 1 ? 1 - k : tick(t);
  if (done > 0) {
    const [x, y, r] = [w - LEFT - 34, LINE, 34];
    g.globalAlpha = k < 1 ? done : Math.min(1, done * 3);
    g.fillStyle = TECH_ACTIVE;
    g.beginPath();
    g.arc(x, y, r * (k < 1 ? 1 : 0.7 + 0.3 * Math.min(1, done * 2)), 0, Math.PI * 2);
    g.fill();
    const s = k < 1 ? 1 : Math.max(0, (done - 0.3) / 0.7);
    if (s > 0) {
      const p = [[-15, 1], [-4.5, 12], [15.5, -10.5]];
      const a = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
      const b = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]);
      const go = s * (a + b);
      const [u, v] = [Math.min(1, go / a), Math.max(0, (go - a) / b)];
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = 7.5;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(x + p[0][0], y + p[0][1]);
      g.lineTo(x + p[0][0] + (p[1][0] - p[0][0]) * u, y + p[0][1] + (p[1][1] - p[0][1]) * u);
      if (v > 0) g.lineTo(x + p[1][0] + (p[2][0] - p[1][0]) * v, y + p[1][1] + (p[2][1] - p[1][1]) * v);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}
