import type { Fonts } from '../stipple/picture';
import { BRIDGE, END, FLAG, GROUND, STEPS, STEP_W, type Course } from './codeninjas.course';

/** What the little computer shows, and what is written on the blocks. */

type G = CanvasRenderingContext2D;

export const SCREEN = { w: 640, h: 440 };
export const LINE = { w: 610, h: 120 };

const BACK = '#0D110F';
const WHITE = '#F3F2EC';
const SIDE = '#8D948F';
const GREEN = '#65D994';

/** a block of the course with a lit top and a darker front */
function block(g: G, x: number, y: number, w: number, h: number) {
  g.fillStyle = SIDE;
  g.beginPath();
  g.roundRect(x, y, w, h, 7);
  g.fill();
  g.fillStyle = WHITE;
  g.beginPath();
  g.roundRect(x, y, w, Math.min(h, 16), [7, 7, 3, 3]);
  g.fill();
}

const pop = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2);

export function drawCourse(g: G, w: number, h: number, c: Course) {
  g.fillStyle = BACK;
  g.fillRect(0, 0, w, h);
  // squared paper, hardly there
  g.fillStyle = '#19201C';
  for (let x = 40; x < w; x += 40) g.fillRect(x, 0, 1.5, h);
  for (let y = 40; y < h; y += 40) g.fillRect(0, y, w, 1.5);

  /** a part comes up from below */
  const part = (i: number, fn: () => void) => {
    const u = c.up[i];
    if (u <= 0) return;
    g.save();
    g.globalAlpha = Math.min(1, u * 2);
    g.translate(0, (1 - pop(u)) * 60);
    fn();
    g.restore();
  };
  part(0, () => block(g, GROUND.x - 8, GROUND.y, GROUND.w + 8, h));
  part(1, () => STEPS.forEach((s) => block(g, s.x, s.y, STEP_W, 40)));
  part(2, () => {
    g.strokeStyle = SIDE;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(BRIDGE.x, BRIDGE.y + 20);
    g.quadraticCurveTo(BRIDGE.x + BRIDGE.w / 2, BRIDGE.y + 44, BRIDGE.x + BRIDGE.w, BRIDGE.y + 20);
    g.stroke();
    g.fillStyle = WHITE;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.roundRect(BRIDGE.x + 2 + i * (BRIDGE.w / 6), BRIDGE.y, BRIDGE.w / 6 - 4, 15, 4);
      g.fill();
    }
    block(g, END.x, END.y, END.w + 8, h);
  });
  part(3, () => {
    g.strokeStyle = WHITE;
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(FLAG, END.y - 2);
    g.lineTo(FLAG, END.y - 118);
    g.stroke();
    const y = END.y - 50 - 66 * c.flag;
    g.fillStyle = c.flag > 0 ? GREEN : SIDE;
    g.beginPath();
    g.moveTo(FLAG - 5, y);
    g.lineTo(FLAG - 52, y + 18);
    g.lineTo(FLAG - 5, y + 36);
    g.closePath();
    g.fill();
  });
  // whoever is running
  const s = 40;
  g.fillStyle = GREEN;
  g.beginPath();
  g.roundRect(c.x - s / 2, c.y - s, s, s, 9);
  g.fill();
  g.fillStyle = BACK;
  for (const x of [-1, 11]) {
    g.beginPath();
    g.roundRect(c.x + x - 1, c.y - s + 12, 5, 11, 2.5);
    g.fill();
  }
}

/** one line of the program */
export function drawLine(g: G, w: number, h: number, text: string, no: number, state: 'on' | 'off' | 'run', f: Fonts) {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const y = h * 0.55;
  if (state === 'run') {
    g.fillStyle = '#16834C';
    g.beginPath();
    g.roundRect(6, 8, w - 12, h - 16, 16);
    g.fill();
  }
  g.fillStyle = state === 'run' ? '#CDEEDB' : '#8A918C';
  g.font = f.mono(500, 58);
  g.fillText(String(no), 34, y);
  g.fillStyle = state === 'run' ? '#fff' : state === 'on' ? '#151817' : '#9BA19D';
  g.font = f.mono(600, 74);
  g.fillText(text, 108, y);
}
