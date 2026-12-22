import type { Fonts } from '../stipple/picture';

/**
 * What is on Aasha's phone and on its dashboard.
 *
 * The dashboard is drawn after the real one: the same list, "ordered by
 * severity", with the same badges, and a symptom timeline for each patient.
 * The patients are numbers and everything about them is made up.
 */

type G = CanvasRenderingContext2D;

export type Tier = 0 | 1 | 2;
export const TIERS = [
  { name: 'NORMAL', color: '#16A34A' },
  { name: 'WATCH', color: '#C98A04' },
  { name: 'CONCERN', color: '#EA580C' },
] as const;

/** the check-in, and what can be answered */
export const ASK = 'How do you feel today?';
export const REPLIES: { text: string; tier: Tier }[] = [
  { text: 'Good', tier: 0 },
  { text: 'So-so', tier: 1 },
  { text: 'Not well', tier: 2 },
];

/** the way a message goes, for whoever turns it over */
export const FLOW = {
  title: 'How it travels',
  steps: ['A plain text, so any phone can send it.', 'Compared with her history and WHO guidelines.', 'Ranked by risk for the health worker.'],
} as const;

const INK = '#1C2320';
const LCD_INK = '#1D2B17';

// ---------------------------------------------------------------------------
// the phone
// ---------------------------------------------------------------------------

export const LCD = { w: 428, h: 350 };
export interface PhoneState {
  screen: 'idle' | 'ask' | 'sending' | 'sent' | 'lost';
  pick: number;
  clock: string;
}

export function drawLcd(g: G, w: number, h: number, s: PhoneState, f: Fonts) {
  const back = g.createLinearGradient(0, 0, 0, h);
  back.addColorStop(0, '#C6E29F');
  back.addColorStop(1, '#A9CE7F');
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.fillStyle = g.strokeStyle = LCD_INK;
  // one bar, no data: enough for a text
  for (let i = 0; i < 4; i++) {
    g.globalAlpha = i ? 0.22 : 1;
    g.fillRect(16 + i * 12, 34 - 8 - i * 6, 8, 8 + i * 6);
  }
  g.globalAlpha = 1;
  g.textBaseline = 'middle';
  g.font = f.mono(600, 22);
  g.textAlign = 'left';
  g.fillText('No internet', 76, 24);
  g.textAlign = 'right';
  g.fillText(s.clock, w - 16, 24);
  g.fillRect(14, 43, w - 28, 2.5);

  g.textAlign = 'left';
  const line = (text: string, y: number, on = false) => {
    if (on) {
      g.fillStyle = LCD_INK;
      g.fillRect(10, y - 22, w - 20, 44);
      g.fillStyle = '#C6E29F';
    } else g.fillStyle = LCD_INK;
    g.fillText(text, 22, y + 1);
  };
  if (s.screen === 'ask') {
    g.font = f.mono(600, 30);
    line('How do you feel', 72);
    line('today?', 106);
    g.font = f.mono(600, 33);
    REPLIES.forEach((r, i) => line(`${i + 1} ${r.text}`, 162 + i * 46, i === s.pick));
    g.font = f.mono(600, 22);
    g.fillStyle = LCD_INK;
    g.fillText(s.pick < 0 ? 'Reply 1, 2 or 3' : 'Press Send', 22, 322);
    return;
  }
  const say = s.screen === 'sending' ? ['Sending...', ''] : s.screen === 'sent' ? ['Sent', 'Thank you.'] : s.screen === 'lost' ? ['Not sent', 'Try again.'] : ['Aasha', 'Check-in soon'];
  g.lineWidth = 6;
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = LCD_INK;
  g.save();
  g.translate(w / 2, 142);
  g.beginPath();
  if (s.screen === 'sent') {
    g.moveTo(-34, 2);
    g.lineTo(-8, 28);
    g.lineTo(38, -26);
  } else {
    g.roundRect(-48, -31, 96, 62, 6);
    g.moveTo(-46, -26);
    g.lineTo(0, 10);
    g.lineTo(46, -26);
  }
  g.stroke();
  g.restore();
  g.textAlign = 'center';
  g.fillStyle = LCD_INK;
  g.font = f.mono(600, 38);
  g.fillText(say[0], w / 2, 222);
  g.font = f.mono(600, 26);
  g.fillText(say[1], w / 2, 270);
}

/** a sticker on the phone's back */
export function drawBar(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#FBFBF6';
  g.beginPath();
  g.roundRect(0, 0, w, h, h * 0.16);
  g.fill();
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i ? '#D5DAD4' : '#17B268';
    g.fillRect(w * 0.08 + i * w * 0.066, h * (0.62 - i * 0.13), w * 0.046, h * (0.16 + i * 0.13));
  }
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = f.sans(800, h * 0.235);
  g.fillText('One bar', w * 0.4, h * 0.36);
  g.fillText('is enough', w * 0.4, h * 0.65);
}

// ---------------------------------------------------------------------------
// the message
// ---------------------------------------------------------------------------

export const BUBBLE = { w: 400, h: 200 };
export function drawBubble(g: G, w: number, h: number, pick: number, f: Fonts) {
  g.fillStyle = '#06130C';
  if (pick < 0) {
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.arc(w / 2 + i * 62, h / 2, 18, 0, Math.PI * 2);
      g.fill();
    }
    return;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(780, REPLIES[pick].text.length > 6 ? 82 : 100);
  g.fillText(REPLIES[pick].text, w / 2, h / 2 + 6);
}

export const INFO = { w: 440, h: 230 };
export function drawInfo(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#FCFCF8';
  g.beginPath();
  g.roundRect(0, 0, w, h, 52);
  g.fill();
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = INK;
  g.font = f.sans(800, 25);
  g.fillText(FLOW.title, 30, 36);
  const wrap = (text: string, width: number) => {
    const out: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) {
        out.push(line);
        line = word;
      } else line = next;
    }
    return [...out, line];
  };
  let y = 73;
  FLOW.steps.forEach((text, i) => {
    g.fillStyle = '#17B268';
    g.beginPath();
    g.arc(41, y, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.font = f.sans(760, 15.5);
    g.textAlign = 'center';
    g.fillText(String(i + 1), 41, y + 1);
    g.textAlign = 'left';
    g.fillStyle = INK;
    g.font = f.sans(560, 18.6);
    const lines = wrap(text, w - 62 - 26);
    lines.forEach((t, j) => g.fillText(t, 62, y + 1 + j * 22));
    y += 30 + lines.length * 22 - 6;
  });
}

// ---------------------------------------------------------------------------
// the dashboard
// ---------------------------------------------------------------------------

export const SCREEN = { w: 962, h: 662 };
/** the button that sends a check-in, and the rows of the list */
export const BUTTON = { x: 640, y: 34, w: 286, h: 66 };
export const ROWS = { x: 31, y: 136, w: 900, h: 110, pitch: 126 };

export function drawScreen(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#FFF9FA';
  g.fillRect(0, 0, w, h);
  // the wash of pink the app has behind everything
  for (const [x, y, r, a] of [[80, 20, 420, 0.5], [900, 640, 460, 0.42], [500, 760, 380, 0.3]] as const) {
    const c = g.createRadialGradient(x, y, 0, x, y, r);
    c.addColorStop(0, `rgba(255, 196, 212, ${a})`);
    c.addColorStop(1, 'rgba(255, 196, 212, 0)');
    g.fillStyle = c;
    g.fillRect(0, 0, w, h);
  }
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#1F1418';
  g.font = f.sans(780, 50);
  g.fillText('Patients in Need', 34, 52);
  g.fillStyle = '#7B646B';
  g.font = f.sans(540, 28);
  g.fillText('Ordered by severity', 35, 99);
  const b = BUTTON;
  g.fillStyle = '#FFFFFF';
  g.strokeStyle = '#C54B57';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, 15);
  g.fill();
  g.stroke();
  g.fillStyle = '#B23A47';
  g.textAlign = 'center';
  g.font = f.sans(640, 31);
  g.fillText('Trigger check-in', b.x + b.w / 2, b.y + b.h / 2 + 2);
  // where the tiles lie
  for (let i = 0; i < 4; i++) {
    g.fillStyle = 'rgba(178, 96, 112, 0.11)';
    g.beginPath();
    g.roundRect(ROWS.x, ROWS.y + i * ROWS.pitch, ROWS.w, ROWS.h, 20);
    g.fill();
  }
}

export interface Patient {
  no: number;
  weeks: number;
  tier: Tier;
  when: string;
  /** the last check-ins, 0 (well) to 2, oldest first */
  past: number[];
  /** a message that has just come */
  fresh?: boolean;
}

/** a tile's front, its back (upright once it has been tipped over), and a strip for its sides */
export const TILE = { w: ROWS.w, h: ROWS.h, strip: 8 };
export function drawTile(g: G, p: Patient, f: Fonts) {
  const { w, h } = TILE;
  const tier = TIERS[p.tier];
  const card = (y: number) => {
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, y, w, h);
    g.strokeStyle = p.fresh ? '#26D980' : '#E9D9DD';
    g.lineWidth = p.fresh ? 9 : 5;
    g.beginPath();
    g.roundRect(3, y + 3, w - 6, h - 6, 18);
    g.stroke();
    g.fillStyle = tier.color;
    g.beginPath();
    g.roundRect(24, y + 29, 206, h - 58, 26);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = f.sans(760, 32);
    g.fillText(tier.name, 127, y + h / 2 + 2);
  };
  card(0);
  g.textAlign = 'left';
  g.fillStyle = '#1F1418';
  g.font = f.sans(680, 43);
  g.fillText(`Patient ${p.no}`, 256, h / 2 + 2);
  g.fillStyle = '#7B646B';
  g.font = f.sans(540, 33);
  g.fillText(`${p.weeks} weeks`, 512, h / 2 + 3);
  g.textAlign = 'right';
  if (p.fresh) {
    g.fillStyle = '#0F8F54';
    g.font = f.sans(760, 34);
  }
  g.fillText(p.when, w - 30, h / 2 + 3);

  card(h);
  // the timeline of the last check-ins
  const [x0, x1, y0, y1] = [276, w - 44, h + 24, 2 * h - 26];
  const at = (i: number) => x0 + ((x1 - x0) * i) / Math.max(1, p.past.length - 1);
  const up = (v: number) => y1 + ((y0 - y1) * v) / 2;
  g.strokeStyle = '#EBDDE1';
  g.lineWidth = 2;
  for (const v of [0, 1, 2]) {
    g.beginPath();
    g.moveTo(x0 - 14, up(v));
    g.lineTo(x1 + 14, up(v));
    g.stroke();
  }
  g.strokeStyle = g.fillStyle = tier.color;
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.beginPath();
  p.past.forEach((v, i) => (i ? g.lineTo(at(i), up(v)) : g.moveTo(at(i), up(v))));
  g.stroke();
  p.past.forEach((v, i) => {
    g.beginPath();
    g.arc(at(i), up(v), i === p.past.length - 1 ? 11 : 8, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = p.fresh ? '#26D980' : '#E3CFD4';
  g.fillRect(0, 2 * h, w, TILE.strip);
}

/** the project's own mark, on the back of the display: a tree in a ring */
export function drawMark(g: G, w: number, h: number, f: Fonts) {
  g.strokeStyle = g.fillStyle = INK;
  g.lineCap = 'round';
  g.lineWidth = w * 0.02;
  const [x, y, r] = [w / 2, h * 0.38, w * 0.27];
  g.beginPath();
  g.arc(x, y, r, Math.PI * 0.66, Math.PI * 2.34);
  g.stroke();
  g.lineWidth = w * 0.034;
  g.beginPath();
  g.moveTo(x, y + r * 1.02);
  g.lineTo(x, y + r * 0.06);
  g.stroke();
  g.lineWidth = w * 0.018;
  for (const [a, b, c] of [[0.42, -0.2, 0.1], [0.42, 0.2, 0.1], [0.14, -0.15, -0.26], [0.14, 0.16, -0.22], [0.04, 0.0, -0.38], [0.6, -0.12, 0.36], [0.6, 0.13, 0.38]]) {
    g.beginPath();
    g.moveTo(x, y + r * a);
    g.quadraticCurveTo(x + r * b * 0.5, y + r * (a - 0.1), x + r * b * 1.35, y + r * c);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(x - r * 1.1, y + r * 1.05);
  g.lineTo(x + r * 1.1, y + r * 1.05);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = f.sans(800, w * 0.13);
  g.fillText('AASHA', w / 2, h * 0.84);
}
