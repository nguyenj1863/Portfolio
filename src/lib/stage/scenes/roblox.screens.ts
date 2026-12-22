import type { Fonts } from '../stipple/picture';

/** What is printed and shown on the little stage: its screen, the drum and the keys. */

type G = CanvasRenderingContext2D;

export const SCREEN = { w: 826, h: 316 };

export interface ScreenState {
  mode: 'ready' | 'run' | 'broken' | 'show';
  lap: number;
  /** how many checkpoints are behind it, of how many */
  got: number;
  of: number;
  /** where it is on the way round, 0..1, and where the platforms are */
  at: number;
  /** the bars of the equalizer, 0..1 */
  bars: number[];
  /** what the wall says during the concert */
  words: string;
  touch: boolean;
}

const GREEN = '#26D980';
const DIM = 'rgba(38, 217, 128, 0.28)';
const WHITE = '#F5F4EF';

export function drawScreen(g: G, w: number, h: number, s: ScreenState, f: Fonts) {
  g.fillStyle = '#0B120E';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  if (s.mode === 'show') {
    const n = s.bars.length;
    const bw = (w - 60) / n;
    s.bars.forEach((b, i) => {
      const steps = Math.round(b * 11);
      for (let k = 0; k < 11; k++) {
        g.fillStyle = k < steps ? GREEN : 'rgba(38, 217, 128, 0.09)';
        g.fillRect(30 + i * bw, h - 30 - k * 23, bw - 7, 15);
      }
    });
    g.textAlign = 'center';
    g.font = f.sans(860, s.words.length > 6 ? 104 : 150);
    g.lineWidth = 26;
    g.lineJoin = 'round';
    g.strokeStyle = '#0B120E';
    g.strokeText(s.words, w / 2, h * 0.5);
    g.fillStyle = WHITE;
    g.fillText(s.words, w / 2, h * 0.5);
    return;
  }
  if (s.mode === 'ready' || s.mode === 'broken') {
    g.textAlign = 'center';
    g.fillStyle = s.mode === 'ready' ? GREEN : WHITE;
    g.font = f.sans(860, s.mode === 'ready' ? 98 : 150);
    g.fillText(s.mode === 'ready' ? (s.touch ? 'TAP TO JUMP' : 'CLICK TO JUMP') : 'Oof.', w / 2, h * 0.42);
  } else {
    g.textAlign = 'left';
    g.fillStyle = WHITE;
    g.font = f.sans(860, 104);
    g.fillText(`LAP ${s.lap}`, 34, h * 0.36);
  }
  // the way round, with its checkpoints
  const x0 = 42;
  const x1 = w - 42;
  const y = h * 0.8;
  g.fillStyle = DIM;
  g.fillRect(x0, y - 5, x1 - x0, 10);
  g.fillStyle = GREEN;
  g.fillRect(x0, y - 5, (x1 - x0) * s.at, 10);
  for (let i = 1; i <= s.of; i++) {
    const x = x0 + ((x1 - x0) * i) / (s.of + 1);
    g.beginPath();
    g.arc(x, y, 19, 0, Math.PI * 2);
    g.fillStyle = '#0B120E';
    g.fill();
    g.beginPath();
    g.arc(x, y, 14, 0, Math.PI * 2);
    g.fillStyle = i <= s.got ? GREEN : '#1F4D36';
    g.fill();
  }
  // the stage at the end of it
  g.fillStyle = s.at > 0.99 ? GREEN : '#1F4D36';
  g.fillRect(x1 - 12, y - 24, 26, 48);
  if (s.mode === 'run') {
    g.textAlign = 'right';
    g.font = f.mono(600, 58);
    g.fillStyle = GREEN;
    g.fillText(`${s.got}/${s.of}`, w - 36, h * 0.36);
  }
}

/** the back of the wall, for whoever walks round the stage: what was made, like the back of a tour shirt */
export function drawTour(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#0F1311';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.fillStyle = GREEN;
  g.textAlign = 'left';
  g.font = f.sans(860, 78);
  g.fillText('2017 TO 2019', 36, 62);
  g.fillStyle = WHITE;
  const rows: [string, string][] = [
    ['1', 'solo RPG'],
    ['3', 'co-developed multiplayer games'],
    ['4,500+', 'visits on the RPG'],
  ];
  rows.forEach(([n, what], i) => {
    const y = 142 + i * 60;
    g.fillStyle = 'rgba(245, 244, 239, 0.22)';
    g.fillRect(36, y - 31, w - 72, 2);
    g.fillStyle = WHITE;
    g.textAlign = 'left';
    g.font = f.sans(760, 40);
    g.fillText(n, 36, y + 1);
    g.textAlign = 'right';
    g.font = f.sans(520, 38);
    g.fillText(what, w - 36, y + 1);
  });
}

/** the front of the bass drum */
export function drawDrum(g: G, w: number, h: number, f: Fonts) {
  g.beginPath();
  g.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
  g.fillStyle = '#F6F5EF';
  g.fill();
  g.lineWidth = w * 0.028;
  g.strokeStyle = '#17B268';
  g.beginPath();
  g.arc(w / 2, h / 2, w * 0.41, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#121513';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(860, w * 0.25);
  g.fillText('2017', w / 2, h * 0.525);
}

export function drawKeys(g: G, w: number, h: number) {
  g.fillStyle = '#F6F5EF';
  g.fillRect(0, 0, w, h);
  const n = 21;
  g.fillStyle = '#121513';
  for (let i = 1; i < n; i++) g.fillRect((i / n) * w - 1.5, 0, 3, h);
  for (let i = 1; i < n; i++) if (![0, 3].includes(i % 7)) g.fillRect((i / n) * w - w * 0.0135, 0, w * 0.027, h * 0.6);
}
