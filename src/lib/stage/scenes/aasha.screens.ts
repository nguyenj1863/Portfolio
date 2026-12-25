import type { Fonts } from '../stipple/picture';

/**
 * What is on Aasha's phone and on its dashboard. The words for how urgent
 * something is are the prototype's own; the patients are numbers, and
 * everything about them is made up.
 */

type G = CanvasRenderingContext2D;

export type Tier = 0 | 1 | 2;
/** what can be answered, and what the dashboard makes of it */
export const REPLIES = [
  { text: 'Good', status: 'Normal', color: '#16834C' },
  { text: 'So-so', status: 'Watch', color: '#A86A22' },
  { text: 'Unwell', status: 'Concern', color: '#A63B28' },
] as const;

export const LCD = { w: 480, h: 360 };
export const BOARD = { w: 1000, h: 707 };

const DARK = '#1B2718';

/** the check-in, or that the reply has gone out; `pick`: the key that was just pressed */
export function drawLcd(g: G, w: number, h: number, sent: boolean, pick: number, f: Fonts) {
  g.fillStyle = '#B9D690';
  g.fillRect(0, 0, w, h);
  g.fillStyle = g.strokeStyle = DARK;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  if (sent) {
    g.lineWidth = 20;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(w / 2 - 54, 132);
    g.lineTo(w / 2 - 14, 172);
    g.lineTo(w / 2 + 62, 88);
    g.stroke();
    g.textAlign = 'center';
    g.font = f.mono(600, 62);
    g.fillText('Sent', w / 2, 266);
    return;
  }
  g.font = f.mono(600, 47);
  g.fillText('How do you', 30, 50);
  g.fillText('feel today?', 30, 102);
  REPLIES.forEach((r, i) => {
    const y = 180 + i * 62;
    if (pick === i) {
      g.fillRect(16, y - 30, w - 32, 60);
      g.fillStyle = '#B9D690';
    }
    g.font = f.mono(600, 47);
    g.fillText(`${i + 1}`, 34, y + 2);
    g.fillText(r.text, 96, y + 2);
    g.fillStyle = DARK;
  });
}

export interface Row {
  id: number;
  tier: Tier | null;
  /** its place in the list (moves smoothly) */
  at: number;
  /** 1..0: it has just changed */
  fresh: number;
}

export function drawBoard(g: G, w: number, h: number, rows: readonly Row[], f: Fonts) {
  g.fillStyle = '#FBFAF6';
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#131614';
  g.font = f.sans(800, 84);
  g.fillText('Check-ins', 52, 92);
  g.textAlign = 'right';
  g.fillStyle = '#737B76';
  g.font = f.sans(560, 40);
  g.fillText('Sample data', w - 54, 96);
  for (const r of [...rows].sort((a, b) => a.fresh - b.fresh)) {
    const y = 178 + r.at * 166;
    const reply = r.tier === null ? null : REPLIES[r.tier];
    g.fillStyle = '#F0EFE9';
    g.beginPath();
    g.roundRect(40, y, w - 80, 148, 24);
    g.fill();
    if (r.fresh > 0) {
      g.globalAlpha = Math.min(1, r.fresh * 1.6);
      g.fillStyle = '#D5EFDE';
      g.fill();
      g.strokeStyle = '#16834C';
      g.lineWidth = 7;
      g.stroke();
      g.globalAlpha = 1;
    }
    const cy = y + 76;
    g.textAlign = 'left';
    g.fillStyle = '#131614';
    g.font = f.sans(720, 60);
    g.fillText(`Patient ${r.id}`, 82, cy);
    g.textAlign = 'right';
    g.fillStyle = reply?.color ?? '#737B76';
    g.font = f.sans(reply ? 720 : 560, reply ? 58 : 50);
    const text = reply?.status ?? 'No reply yet';
    g.fillText(text, w - 82, cy);
    if (reply) {
      const x = w - 82 - g.measureText(text).width - 42;
      g.beginPath();
      g.arc(x, cy - 2, 15, 0, Math.PI * 2);
      g.fill();
    }
  }
}
