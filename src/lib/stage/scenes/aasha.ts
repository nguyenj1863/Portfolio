import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { ENV, PALETTE } from '../palette';
import { PLINTH_SHADOWS, createLetterMaterial } from '../type';
import { DotTrail } from '../annotate';
import { backOut, clamp01, easeIn, easeOut, inOut, lerp, smooth, win } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { bubbleGeometry, envelopeGeometry, roundedBlock, slashGeometry, wifiGeometry } from './shapes';
import { createLabelMaterial, fontFamilies, type LabelMaterial } from '../label';
import { drawGuideline, type PageArt } from '../paper';
import { canvasOf, circlePath, penOf, quadratic, textureOf, vec, type Fam, type Pen } from './canvas';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Aasha: the travelling message.
 *
 * A small communication landscape on the plinth. On the near side, two
 * homes, a basic phone on a dock and a lattice cell tower; in the middle an
 * internet line on two poles, its cable cut, with a no-internet sign over
 * the gap; on the far side a box of patient records, a booklet of antenatal
 * care guidance on a reading stand and a health worker's tablet.
 *
 * The tower sends a check-in; its question appears over the phone. A reply
 * is typed on the keypad and rises as a bubble, which goes into an envelope.
 * The envelope floats to the internet line and stops at the cut. It waits.
 * Then it opens, a green sheet comes out and folds itself into a paper
 * airplane, which climbs to the tower, circles it, and glides across the gap
 * to the records. It unfolds and is filed; that home's record rises with the
 * new check-in plotted on it, the guidance opens at the section that
 * matters and a highlighter passes over the passage. Three notes (the
 * reply, the history, the reference) fly into the tablet, where the visit
 * order takes in the home and the route is drawn again. A reply goes back
 * to the phone, and everything settles.
 *
 * All data shown is synthetic, and nothing on it names a person or bears
 * any organisation's mark. Everything is a function of the loop's time.
 */

const TECH: Placement[] = [
  { id: 'python', kind: 'bubble', at: [-1.08, 1.2, -0.45], compact: [-0.86, 1.36, -0.5], scale: 0.62, tilt: 0.06 },
  { id: 'fastapi', kind: 'bubble', at: [-0.84, 1.58, -0.98], compact: [-0.4, 1.62, -0.85], scale: 0.6, tilt: -0.05 },
  { id: 'postgresql', kind: 'bubble', at: [-1.02, 0.8, -0.1], compact: [-0.94, 1.04, -0.3], scale: 0.56, tilt: 0.04 },
  { id: 'react', kind: 'bubble', at: [1.2, 1.4, -0.98], compact: [0.5, 1.62, -0.85], scale: 0.6, tilt: 0.05 },
  { id: 'typescript', kind: 'bubble', at: [1.44, 1.0, -0.36], compact: [0.9, 1.34, -0.5], scale: 0.58, tilt: -0.06 },
  { id: 'claude', kind: 'bubble', at: [0.28, 1.56, -1.08], compact: [0.06, 1.76, -0.95], scale: 0.6, tilt: 0.04 },
];

const POSE_WIDE: CameraPose = { target: [0.04, 0.5, -0.28], az: 0, el: 17, fov: 26, fit: [2.75, 2.5], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.0, 0.44, -0.32], az: 0, el: 19, fov: 32, fit: [2.9, 2.75], frac: [0.98, 0.42], shift: [0, 0.4] };

/** the loop (seconds) */
const T = {
  ask: 0.5,
  type0: 1.5,
  type1: 2.7,
  reply: 2.9,
  seal: 3.9,
  sealed: 4.6,
  go: 4.7,
  gap: 5.9,
  open: 7.0,
  fold: 7.55,
  folded: 8.05,
  fly: 8.35,
  tower: 9.3,
  land: 12.1,
  flat: 12.6,
  filed: 13.25,
  card: 13.3,
  carded: 14.0,
  point: 14.25,
  book: 13.8,
  booked: 14.6,
  mark: 14.8,
  marked: 15.5,
  lift0: 15.7,
  liftDt: 0.28,
  rise: 0.4,
  send: 1.05,
  row: 17.75,
  pin: 18.05,
  route: 18.4,
  routed: 19.2,
  thanks: 19.5,
  close: 21.2,
  closed: 22.0,
  quiet: 22.4,
  /** the new home leaves the list again before the loop comes round */
  clear: 23.6,
  len: 24.6,
  still: 19.35,
};

const QUESTION = ['How are you', 'feeling today?'];
const REPLY = ['Mild headache.', 'Baby moving well.'];
const THANKS = ['Thank you. Next', 'check-in: Thursday.'];
const TYPED = 'Mild headache. Baby moving well.';

/** what goes to the dashboard, and where it comes from */
const CHIPS: { lines: [string, string]; from: 'card' | 'page' }[] = [
  { lines: ['Week 32', 'mild headache'], from: 'card' },
  { lines: ['History', '5 check-ins'], from: 'card' },
  { lines: ['Guideline 4.2', 'Headache'], from: 'page' },
];

/** dot spacing of the parts with screens (times the scene's) */
const SPACING = { phone: 0.7, tablet: 1 };

const PHONE_PX: [number, number] = [400, 320];
const DASH_PX: [number, number] = [1024, 620];
const BUBBLE_PX: [number, number] = [1000, 364];
const CARD_PX: [number, number] = [1000, 512];
const CHIP_PX: [number, number] = [1000, 300];

const BW = 0.44;
const BH = 0.16;
const ENV_W = 0.2;
const ENV_H = 0.13;
const CHIP_W = 0.3;
const CHIP_H = 0.09;

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const M1 = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
// the plane's own (its sums must not share the scratch above)
const PA = new THREE.Vector3();
const LAND = new THREE.Vector3();
const F1 = new THREE.Vector3();
const F2 = new THREE.Vector3();
const TP = new THREE.Vector3();
const XB = new THREE.Vector3();
const YB = new THREE.Vector3();
const MB = new THREE.Matrix4();
const QF = new THREE.Quaternion();
const QP = new THREE.Quaternion();
const QU = new THREE.Quaternion();
const QR = new THREE.Quaternion();
const XA = new THREE.Vector3(1, 0, 0);
const ZA = new THREE.Vector3(0, 0, 1);

const within = (t: number, a: number, b: number) => t >= a && t < b;

/** where the envelope opens for the reply: under it and a little nearer */
const ENV_UNDER = new THREE.Vector3(0, -0.085, 0.035);

/** the no-internet sign, over the middle of the gap */
const SIGN_LIFT = new THREE.Vector3(0.03, 0.36, -0.06);

/** where the plane is held in the still picture (along its flight, by length) */
const STILL_U = 0.72;

// ---------------------------------------------------------------------------
// the paper airplane: a sheet whose corners and creases move from flat to folded
// ---------------------------------------------------------------------------

const SA = 0.09;
const SB = 0.11;
const SK = 0.034;
// N, FL, FR, Tc, WL, WR, KL, KR: nose, front corners, tail on the centre line, back corners, keel creases
const FLAT: number[][] = [
  [0, 0, SB],
  [-SA, 0, SB],
  [SA, 0, SB],
  [0, 0, -SB],
  [-SA, 0, -SB],
  [SA, 0, -SB],
  [-SK, 0, -SB],
  [SK, 0, -SB],
];
const DART: number[][] = [
  [0, 0, SB],
  [-0.014, 0.004, 0.03],
  [0.014, 0.004, 0.03],
  [0, -0.036, -SB],
  [-0.086, 0.014, -SB],
  [0.086, 0.014, -SB],
  [-0.002, 0, -SB],
  [0.002, 0, -SB],
];
// the keel folds first, then the wings
const KEEL = [false, false, false, true, false, false, true, true];
const TRIS = [
  [0, 6, 3],
  [0, 1, 4],
  [0, 4, 6],
  [0, 3, 7],
  [0, 7, 5],
  [0, 5, 2],
];

function planeGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRIS.length * 9), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(TRIS.length * 9), 3).setUsage(THREE.DynamicDrawUsage));
  return g;
}

const KEY_P = FLAT.map(() => new THREE.Vector3());

/** a sheet stood up to face +Z: its top (+Y) toward the viewer, its nose (+Z) up */
const Q_UP = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)),
);

/** set the sheet's shape: 0 flat, 1 a dart */
function foldTo(g: THREE.BufferGeometry, m: number) {
  const keel = smooth(clamp01(m * 1.7));
  const wing = smooth(clamp01((m - 0.25) / 0.75));
  for (let i = 0; i < FLAT.length; i++) {
    const k = KEEL[i] ? keel : wing;
    KEY_P[i].set(lerp(FLAT[i][0], DART[i][0], k), lerp(FLAT[i][1], DART[i][1], k), lerp(FLAT[i][2], DART[i][2], k));
  }
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  let n = 0;
  for (const tri of TRIS) for (const i of tri) pos.setXYZ(n++, KEY_P[i].x, KEY_P[i].y, KEY_P[i].z);
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}

// ---------------------------------------------------------------------------
// drawn things (white on transparent: the label shader colours them)
// ---------------------------------------------------------------------------

/** two lines, as large as they fit */
function paintLines(p: Pen, lines: string[], weight = 800, px = 104, sub = 0) {
  const { g, font, txt } = p;
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  const W = g.canvas.width;
  const H = g.canvas.height;
  const sizes = lines.map((_, i) => (i === 1 && sub ? sub : px));
  // shrink a line that would not fit
  const fit = lines.map((s, i) => {
    g.font = font(weight, sizes[i]);
    const w = g.measureText(s).width;
    return w > W * 0.86 ? (sizes[i] * W * 0.86) / w : sizes[i];
  });
  const total = fit.reduce((a, b) => a + b * 1.12, 0);
  let y = (H - total) / 2;
  lines.forEach((s, i) => {
    y += fit[i] * 0.98;
    txt(s, W / 2, y, font(i === 1 && sub ? 600 : weight, fit[i]), i === 1 && sub ? 0.82 : 1, 'center');
    y += fit[i] * 0.14;
  });
}

interface PhoneState {
  view: 'idle' | 'ask' | 'typing' | 'sent' | 'thanks';
  typed: number;
  caret: boolean;
}

/** the phone's small screen: a basic phone's text messages */
function paintPhone(p: Pen, s: PhoneState) {
  const { g, font, txt, box } = p;
  const W = PHONE_PX[0];
  g.clearRect(0, 0, W, PHONE_PX[1]);
  // status: signal bars (the mobile network is there), no data, the time
  for (let i = 0; i < 4; i++) {
    const h = 8 + i * 6;
    g.globalAlpha = i < 3 ? 0.95 : 0.3;
    g.fillRect(18 + i * 13, 40 - h, 9, h);
  }
  g.globalAlpha = 1;
  txt('SMS', 76, 40, font(700, 22, true), 0.8);
  // no data: a small globe, struck through
  g.lineWidth = 3;
  g.globalAlpha = 0.55;
  g.beginPath();
  g.arc(146, 30, 11, 0, Math.PI * 2);
  g.moveTo(135, 30);
  g.lineTo(157, 30);
  g.moveTo(146, 19);
  g.lineTo(146, 41);
  g.moveTo(134, 42);
  g.lineTo(158, 18);
  g.stroke();
  g.globalAlpha = 1;
  txt('10:24', W - 18, 40, font(700, 26, true), 0.9, 'right');
  g.globalAlpha = 0.3;
  g.fillRect(14, 54, W - 28, 3);
  g.globalAlpha = 1;
  if (s.view === 'idle') {
    txt('10:24', W / 2, 168, font(800, 92), 1, 'center');
    txt('Tue 10 Mar', W / 2, 224, font(600, 34), 0.75, 'center');
    return;
  }
  const from = (y: number) => txt('Aasha', 22, y, font(800, 34), 0.95);
  if (s.view === 'ask') {
    from(104);
    txt('How are you feeling', 22, 160, font(700, 34), 1);
    txt('today?', 22, 204, font(700, 34), 1);
    txt('Reply with a few words', 22, 272, font(500, 24), 0.6);
    return;
  }
  if (s.view === 'thanks') {
    from(104);
    txt('Thank you. Next', 22, 160, font(700, 34), 1);
    txt('check-in: Thursday.', 22, 204, font(700, 34), 1);
    txt('just now', 22, 272, font(500, 24), 0.6);
    return;
  }
  // writing the reply
  txt('To: Aasha', 22, 100, font(700, 28), 0.75);
  box(16, 118, W - 32, 140, 14, 0, 0.6, 3);
  const shown = s.view === 'sent' ? TYPED : TYPED.slice(0, s.typed);
  const words = shown.split(' ');
  let line = '';
  let y = 162;
  g.font = font(700, 32);
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > W - 64 && line) {
      txt(line, 30, y, font(700, 32), 1);
      line = w;
      y += 42;
    } else line = next;
  }
  if (s.caret && s.view === 'typing') line += '|';
  txt(line, 30, y, font(700, 32), 1);
  if (s.view === 'sent') txt('Sent', W - 22, 296, font(700, 26), 0.85, 'right');
  else txt(`${Math.max(0, 160 - s.typed)}`, W - 22, 296, font(500, 24, true), 0.55, 'right');
}

/** the patient's record card: the home, the week, the check-ins so far */
function paintRecord(p: Pen, plotted: boolean) {
  const { g, font, txt } = p;
  const [W, H] = CARD_PX;
  g.clearRect(0, 0, W, H);
  txt('Home 4', 60, 130, font(800, 112), 1);
  txt('32 weeks', W - 60, 120, font(700, 58), 0.85, 'right');
  txt('check-ins', 60, 214, font(600, 44), 0.7);
  // the trend so far: how she has been feeling, check-in by check-in
  const vals = [0.62, 0.66, 0.58, 0.64, 0.46];
  const x0 = 90;
  const x1 = W - 90;
  const y0 = H - 70;
  const y1 = 250;
  g.globalAlpha = 0.35;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x0 - 30, y0);
  g.lineTo(x1 + 30, y0);
  g.stroke();
  g.globalAlpha = 1;
  const n = plotted ? 5 : 4;
  const at = (i: number) => [x0 + ((x1 - x0) * i) / 4, y0 - (y0 - y1) * vals[i]] as const;
  g.lineWidth = 9;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const [x, y] = at(i);
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  for (let i = 0; i < n; i++) {
    const [x, y] = at(i);
    g.beginPath();
    g.arc(x, y, i === 4 ? 22 : 15, 0, Math.PI * 2);
    g.fill();
  }
}

/** the highlighter's strokes over the boxed passage (its four lines, the last one short) */
function paintMark(p: Pen) {
  const { g } = p;
  const W = g.canvas.width;
  const H = g.canvas.height;
  g.clearRect(0, 0, W, H);
  const lens = [0.93, 0.95, 0.91, 0.52];
  // the passage's lines sit 52 px into a 236 px box, 46 px apart, 22 px tall
  lens.forEach((k, i) => {
    const y = ((52 - 10 + i * 46) / 236) * H;
    const h = (42 / 236) * H;
    g.globalAlpha = 0.5;
    g.beginPath();
    g.roundRect(W * 0.035, y, W * 0.93 * k, h, h * 0.3);
    g.fill();
  });
  g.globalAlpha = 1;
}

interface DashState {
  /** the new home slides into the visit order (0..1) */
  added: number;
  /** its marker on the map (0..1) */
  pin: number;
  /** how much of the route is drawn (0..1) */
  route: number;
  /** the new row and its marker in emerald */
  fresh: boolean;
}

/** where the homes are on the map, and the health post */
const POST: [number, number] = [92, 560];
const HOMES: Record<string, [number, number]> = { h7: [158, 236], h4: [404, 444], h2: [376, 282], h9: [252, 520] };
const ROWS = [
  { key: 'h7', name: 'Home 7', sub: '36 weeks', tier: 'Concern' },
  { key: 'h4', name: 'Home 4', sub: '32 weeks', tier: 'Watch' },
  { key: 'h2', name: 'Home 2', sub: 'postpartum', tier: 'Watch' },
  { key: 'h9', name: 'Home 9', sub: '28 weeks', tier: 'Normal' },
];

/** the health worker's dashboard: today's route on a map, and the visit order */
function paintDash(base: Pen, accent: Pen, s: DashState) {
  const { g, font, txt, box } = base;
  const [W, H] = DASH_PX;
  g.clearRect(0, 0, W, H);
  accent.g.clearRect(0, 0, W, H);
  txt("Today's visits", 36, 62, font(800, 44), 1);
  box(W - 236, 26, 200, 46, 23, 0, 0.6, 3);
  txt('Demo data', W - 136, 58, font(600, 24, true), 0.8, 'center');
  // the map
  box(24, 90, 470, 506, 18, 0, 0.35, 3);
  g.save();
  g.beginPath();
  g.roundRect(24, 90, 470, 506, 18);
  g.clip();
  g.globalAlpha = 0.16;
  g.lineWidth = 34;
  g.beginPath();
  g.moveTo(10, 360);
  g.bezierCurveTo(140, 300, 220, 430, 330, 380);
  g.bezierCurveTo(420, 340, 450, 230, 520, 200);
  g.stroke();
  g.globalAlpha = 0.32;
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(60, 120);
  g.bezierCurveTo(140, 260, 120, 420, 210, 600);
  g.moveTo(10, 520);
  g.bezierCurveTo(200, 500, 330, 520, 520, 470);
  g.moveTo(300, 100);
  g.bezierCurveTo(330, 220, 300, 330, 380, 600);
  g.stroke();
  g.restore();
  // the route, in visit order, drawn as dashes from the health post
  const order = s.added >= 1 ? ['h7', 'h4', 'h2', 'h9'] : ['h7', 'h2', 'h9'];
  const pts: [number, number][] = [POST, ...order.map((k) => HOMES[k])];
  const segs: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    segs.push(d);
    total += d;
  }
  let left = total * s.route;
  g.lineWidth = 7;
  g.setLineDash([16, 12]);
  g.globalAlpha = 0.9;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) {
    const k = Math.min(1, left / segs[i - 1]);
    g.lineTo(lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k));
    left -= segs[i - 1];
  }
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
  // the health post
  g.fillRect(POST[0] - 18, POST[1] - 18, 36, 36);
  // the homes, numbered by visit
  const marker = (pen: Pen, x: number, y: number, n: number | null, r = 27) => {
    const c = pen.g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    if (n !== null) {
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.font = font(800, 32);
      c.textAlign = 'center';
      c.fillText(String(n), x, y + 11);
      c.restore();
    }
  };
  order.forEach((k, i) => {
    if (k === 'h4') return;
    const [x, y] = HOMES[k];
    marker(base, x, y, i + 1);
  });
  if (s.pin > 0) {
    const [x, y] = HOMES.h4;
    const r = 27 * backOut(clamp01(s.pin), 2.2);
    marker(s.fresh ? accent : base, x, y, s.pin >= 1 ? 2 : null, Math.max(1, r));
    if (s.fresh) {
      accent.g.lineWidth = 5;
      accent.g.beginPath();
      accent.g.arc(x, y, r + 12, 0, Math.PI * 2);
      accent.g.stroke();
    }
  }
  // the visit order
  const lx = 528;
  txt('Visit order', lx, 140, font(800, 42), 1);
  const rowH = 98;
  const y0 = 162;
  let slot = 0;
  for (const row of ROWS) {
    const isNew = row.key === 'h4';
    if (isNew && s.added <= 0) continue;
    const y = y0 + slot * rowH + (isNew ? 0 : 0);
    // rows after the new one make room for it
    const shift = !isNew && slot >= 1 && s.added > 0 && s.added < 1 ? -(1 - easeOut(s.added)) * rowH : 0;
    const yy = y + shift;
    const pen = isNew && s.fresh ? accent : base;
    const a = isNew ? easeOut(clamp01(s.added)) : 1;
    const dx = isNew ? (1 - a) * 80 : 0;
    pen.g.globalAlpha = a;
    marker(pen, lx + 28 + dx, yy + 46, slot + 1, 25);
    pen.g.globalAlpha = 1;
    pen.txt(row.name, lx + 70 + dx, yy + 56, font(800, 48), a);
    pen.txt(row.sub, lx + 70 + dx, yy + 92, font(600, 28), 0.75 * a);
    pen.g.font = font(700, 26);
    const tw = pen.g.measureText(row.tier).width + 34;
    pen.box(W - 32 - tw + dx, yy + 22, tw, 46, 23, 0, 0.85 * a, 3);
    pen.txt(row.tier, W - 32 - tw / 2 + dx, yy + 54, font(700, 26), a, 'center');
    if (isNew && s.fresh) {
      accent.g.globalAlpha = a;
      accent.box(lx - 8 + dx, yy, W - lx - 22, rowH - 8, 16, 0, 1, 4);
      accent.g.globalAlpha = 1;
    }
    slot++;
  }
  if (s.added >= 1) txt('Sources: guideline 4.2, history', lx, H - 26, font(600, 24), 0.7);
}

// ---------------------------------------------------------------------------

interface Labelled {
  pen: Pen;
  texture: THREE.CanvasTexture;
  mat: LabelMaterial;
  key: string;
}

interface Bubble {
  root: THREE.Group;
  body: THREE.Mesh;
  label: Labelled;
  /** where it floats */
  at: THREE.Vector3;
}

interface Chip {
  root: THREE.Group;
  label: Labelled;
  from: 'card' | 'page';
  t0: number;
  trail: DotTrail;
  along: number[];
  start: THREE.Vector3;
  up: THREE.Vector3;
  via: THREE.Vector3;
  into: THREE.Vector3;
}

interface Ring {
  trail: DotTrail;
  accent: boolean;
  t: number;
  p: THREE.Vector3;
  r: number;
  dur: number;
  face: boolean;
}

interface Beat {
  t: number;
  k: 'signal' | 'pop' | 'nonet' | 'fold' | 'land' | 'update';
}

export async function createAasha(ctx: SceneContext): Promise<StageScene> {
  const s = new AashaScene(ctx);
  await s.build();
  return s;
}

class AashaScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private world = new THREE.Group();
  private solids = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private fam: Fam = { sans: 'sans-serif', mono: 'monospace' };
  private pages: Record<'L' | 'R', { art: PageArt; mesh: THREE.Mesh }> = {} as Record<'L' | 'R', { art: PageArt; mesh: THREE.Mesh }>;
  private phoneScreen!: Labelled & { canvas: HTMLCanvasElement; since: number };
  private dash!: { base: Labelled; accent: Labelled; since: number };
  private bubbles!: { ask: Bubble; reply: Bubble; thanks: Bubble };
  private env!: { root: THREE.Group; flap: THREE.Group };
  private plane!: { mesh: THREE.Mesh; trail: DotTrail; along: number };
  private sign!: { root: THREE.Group; body: THREE.Group; meshes: THREE.Mesh[] };
  private record!: { root: THREE.Group; card: THREE.Mesh; label: Labelled };
  private mark!: { mesh: THREE.Mesh; mat: LabelMaterial; width: number };
  private chips: Chip[] = [];
  private rings: Ring[] = [];
  /** the tower's rings still to come (clock times) */
  private queue: number[] = [];
  private beats: Beat[] = [];
  private tech!: TechObjects;
  private letter!: THREE.ShaderMaterial;
  private emerald!: THREE.ShaderMaterial;
  private textures: THREE.Texture[] = [];
  /** the screens' pale glass, laid over their dots so what they show can be read */
  private glass: THREE.Mesh[] = [];
  /** the tower is mostly air: an unseen cone round its lattice catches the pointer for it */
  private towerHit!: THREE.Mesh;
  private glassMat!: THREE.ShaderMaterial;
  private flight!: THREE.CatmullRomCurve3;
  private base = { phone: new THREE.Quaternion(), guideL: new THREE.Quaternion() };

  /** where things are, in the scene's frame */
  private at = {
    phone: new THREE.Vector3(),
    phoneN: new THREE.Vector3(),
    tower: new THREE.Vector3(),
    antennas: new THREE.Vector3(),
    cutL: new THREE.Vector3(),
    cutR: new THREE.Vector3(),
    wait: new THREE.Vector3(),
    slot: new THREE.Vector3(),
    slotTop: 0,
    recordsQ: new THREE.Quaternion(),
    cardSize: [0.235, 0.12] as [number, number],
    dash: new THREE.Vector3(),
    tabletQ: new THREE.Quaternion(),
    passage: new THREE.Vector3(),
  };

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private camLocal = new THREE.Vector3();
  /** clicks by the visitor (clock times) */
  private poke = { phone: -9, tower: -9, sign: -9, records: -9, guide: -9, tablet: -9, plane: -9, bubble: -9 };

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing;
    const [gltf, pageL, pageR] = await Promise.all([loadGLB('/models/stage/aasha.glb'), drawGuideline('L'), drawGuideline('R')]);
    this.fam = fontFamilies();
    try {
      await Promise.all([document.fonts.load(`800 110px ${this.fam.sans}`), document.fonts.load(`600 30px ${this.fam.mono}`)]);
    } catch {
      // fallback fonts still draw
    }
    const meshes = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = meshes.get(n);
      if (!x) throw new Error(`aasha.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:aasha';
    this.group.add(this.world);
    this.world.add(this.solids);
    const NAMES = ['phone', 'dock', 'homes', 'tower', 'line', 'records', 'stand', 'guide_L', 'guide_R', 'tablet', 'easel'];
    for (const n of NAMES) this.world.add(get(n));
    const n = this.node;
    for (const m of Object.values(n)) m.updateMatrix();
    this.base.phone.copy(n.phone.quaternion);
    this.base.guideL.copy(n.guide_L.quaternion);

    // the booklet's pages: dotted sheets printed from a canvas, lying on the page blocks
    const pageMesh = (side: 'L' | 'R', art: PageArt) => {
      const half = n[`guide_${side}`];
      const [pw, pd] = (half.userData.page as number[]) ?? [0.2, 0.27];
      const [gd, gw] = (half.userData.gutter as number[]) ?? [0.01, 0.03];
      const x0 = (half.userData.x0 as number) ?? 0.004;
      const geo = new THREE.PlaneGeometry(pw, pd, 24, 6);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const sx = side === 'R' ? 1 : -1;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + sx * (x0 + pw / 2);
        pos.setX(i, x);
        pos.setY(i, -gd * Math.exp(-Math.abs(x) / gw) + 0.0004);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
      mesh.name = `page_${side}`;
      half.add(mesh);
      this.pages[side] = { art, mesh };
      return mesh;
    };
    const sheetL = pageMesh('L', pageL);
    const sheetR = pageMesh('R', pageR);

    const prop = (mesh: THREE.Mesh, f: number, hull = 0.8, albedo = 0.9) => dotMesh(mesh, { spacing: S * f, albedo, rim: 0.3, hull });
    const page = (mesh: THREE.Mesh, art: PageArt, seed: string) =>
      dotMesh(mesh, { spacing: S * 0.56, map: art.texture, albedo: 1.3, rim: 0, ao: 0, hull: 0, contrast: 1.2, seed });
    const jobs: Promise<Dotted>[] = [
      prop(n.phone, SPACING.phone, 0.8),
      prop(n.dock, 0.9, 0.7),
      prop(n.homes, 0.85, 0.7),
      prop(n.tower, 0.62, 0.9),
      prop(n.line, 0.7, 0.9),
      prop(n.records, 0.8, 0.7),
      prop(n.stand, 0.9, 0.7),
      prop(n.guide_L, 0.85, 0.6),
      prop(n.guide_R, 0.85, 0.6),
      page(sheetL, pageL, 'gpageL'),
      page(sheetR, pageR, 'gpageR'),
      prop(n.tablet, SPACING.tablet, 0.9),
      prop(n.easel, 0.9, 0.8),
    ];
    const [done, tech] = await Promise.all([Promise.all(jobs), TechObjects.create('bubble', TECH, this.ctx.camera)]);
    for (const d of done) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.tech = tech;
    this.group.add(tech.group);

    this.letter = createLetterMaterial();
    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], faceAxis: [0, 1, 0], spec: 0.3 });
    this.emerald.side = THREE.DoubleSide;
    this.glassMat = createSolidMaterial({ face: [PALETTE.charcoal, ENV.light.paper], side: [PALETTE.charcoal, ENV.light.paper], faceAxis: [0, 0, 1], spec: 0.2 });

    this.anchors();
    this.buildPhoneScreen();
    this.buildDash();
    this.buildBubbles();
    this.buildEnvelope();
    this.buildPlane();
    this.buildSign();
    this.buildRecord();
    this.buildMark();
    this.buildChips();
    this.buildRings();
    this.beats = [
      { t: T.ask - 0.35, k: 'signal' },
      { t: T.ask, k: 'pop' },
      { t: T.reply, k: 'pop' },
      { t: T.gap + 0.15, k: 'nonet' },
      { t: T.gap + 0.75, k: 'nonet' },
      { t: T.fold, k: 'fold' },
      { t: T.tower + 0.15, k: 'signal' },
      { t: T.tower + 0.75, k: 'signal' },
      { t: T.land, k: 'land' },
      { t: T.row, k: 'update' },
      { t: T.thanks - 0.35, k: 'signal' },
    ];

    this.towerHit = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.15, 1.24, 10), new THREE.MeshBasicMaterial({ visible: false }));
    this.towerHit.position.y = 0.62;
    this.towerHit.name = 'tower';
    n.tower.add(this.towerHit);
    this.pickables = [
      n.phone,
      n.dock,
      this.towerHit,
      n.records,
      n.guide_L,
      n.guide_R,
      sheetL,
      sheetR,
      n.tablet,
      this.plane.mesh,
      this.record.card,
      ...this.sign.meshes,
      this.bubbles.ask.body,
      this.bubbles.reply.body,
      this.bubbles.thanks.body,
      ...tech.pickables,
    ];
    this.enter('still');
  }

  /** a point given in a part's own frame, in the scene's */
  private from(part: THREE.Object3D, p: number[] | undefined, fallback: [number, number, number], out = new THREE.Vector3()) {
    const v = p && p.length >= 3 ? out.set(p[0], p[1], p[2]) : out.set(...fallback);
    return v.applyMatrix4(part.matrix);
  }

  private anchors() {
    const n = this.node;
    const a = this.at;
    this.from(n.phone, n.phone.userData.screen as number[], [0, 0.305, 0.021], a.phone);
    a.phoneN.set(0, 0, 1).applyQuaternion(n.phone.quaternion);
    this.from(n.tower, n.tower.userData.top as number[], [0, 1.215, 0], a.tower);
    this.from(n.tower, n.tower.userData.antennas as number[], [0, 0.94, 0], a.antennas);
    const cl = (n.line.userData.cut_L as number[]) ?? [-0.2, 0.37, -0.28];
    const cr = (n.line.userData.cut_R as number[]) ?? [-0.04, 0.35, -0.28];
    a.cutL.set(cl[0], cl[1], cl[2]).applyMatrix4(n.line.matrix);
    a.cutR.set(cr[0], cr[1], cr[2]).applyMatrix4(n.line.matrix);
    // the envelope waits just past the left end, in front of the gap
    a.wait.copy(a.cutL).add(V1.set(0.045, 0.075, 0.07));
    const [cw, ch] = (n.records.userData.card as number[]) ?? [0.235, 0.12];
    a.cardSize = [cw, ch];
    this.from(n.records, n.records.userData.slot as number[], [0, 0.067, 0.055], a.slot);
    a.slotTop = a.slot.y + ch / 2;
    a.recordsQ.copy(n.records.quaternion);
    a.tabletQ.copy(n.tablet.quaternion);
    // the list on the dashboard, where the notes go in
    a.dash.set(0.2, 0.02, 0.02).applyMatrix4(n.tablet.matrix);
  }

  // --- builders -------------------------------------------------------------

  private labelled(w: number, h: number, onObject: boolean): Labelled {
    const canvas = canvasOf(w, h);
    const texture = textureOf(canvas);
    this.textures.push(texture);
    return { pen: penOf(canvas, this.fam), texture, mat: createLabelMaterial(texture, onObject), key: '' };
  }

  private buildPhoneScreen() {
    const ph = this.node.phone;
    const [sw, sh] = (ph.userData.screen_size as number[]) ?? [0.148, 0.118];
    const sc = (ph.userData.screen as number[]) ?? [0, 0.305, 0.0206];
    const l = this.labelled(PHONE_PX[0], PHONE_PX[1], false);
    // the dots are drawn a little toward the eye (three quarters of their spacing): the glass goes in front of them
    const lift = this.ctx.spacing * SPACING.phone * 0.75 + 0.0012;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), this.glassMat);
    glass.position.set(sc[0], sc[1], sc[2] + lift);
    this.glass.push(glass);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw * 0.97, sh * 0.95), l.mat);
    plane.position.set(sc[0], sc[1], sc[2] + lift + 0.0006);
    plane.renderOrder = 4;
    ph.add(glass, plane);
    this.phoneScreen = { ...l, canvas: l.pen.g.canvas, since: 9 };
  }

  private buildDash() {
    const tb = this.node.tablet;
    const [sw, sh] = (tb.userData.screen as number[]) ?? [0.86, 0.52];
    const geo = new THREE.PlaneGeometry(sw * 0.975, sh * 0.97);
    const lift = this.ctx.spacing * SPACING.tablet * 0.75 + 0.0012;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(sw + 0.002, sh + 0.002), this.glassMat);
    glass.position.z = lift;
    tb.add(glass);
    this.glass.push(glass);
    const base = this.labelled(DASH_PX[0], DASH_PX[1], false);
    const accent = this.labelled(DASH_PX[0], DASH_PX[1], false);
    accent.mat.uniforms.uHover.value = 1;
    const a = new THREE.Mesh(geo, base.mat);
    a.position.set(0, 0, lift + 0.0008);
    a.renderOrder = 4;
    const b = new THREE.Mesh(geo, accent.mat);
    b.position.set(0, 0, lift + 0.0012);
    b.renderOrder = 5;
    tb.add(a, b);
    this.dash = { base, accent, since: 9 };
  }

  private buildBubbles() {
    const make = (lines: string[], tail: 'left' | 'right', at: THREE.Vector3): Bubble => {
      const root = new THREE.Group();
      const body = new THREE.Mesh(bubbleGeometry(BW, BH, 0.03, tail), this.letter);
      body.name = 'bubble';
      const label = this.labelled(BUBBLE_PX[0], BUBBLE_PX[1], true);
      paintLines(label.pen, lines, 800, 108);
      label.texture.needsUpdate = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(BW * 0.92, BH * 0.86), label.mat);
      face.position.z = 0.0161;
      face.renderOrder = 4;
      root.add(body, face);
      root.visible = false;
      this.solids.add(root);
      return { root, body, label, at };
    };
    const p = this.at.phone;
    const tw = this.at.antennas;
    this.bubbles = {
      ask: make(QUESTION, 'left', tw.clone().add(vec(0.37, 0.07, 0.22))),
      reply: make(REPLY, 'left', p.clone().add(vec(0.26, 0.2, 0.06))),
      thanks: make(THANKS, 'left', tw.clone().add(vec(0.37, 0.07, 0.22))),
    };
  }

  private buildEnvelope() {
    const { body, flap, hinge } = envelopeGeometry(ENV_W, ENV_H, 0.014);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(body, this.letter));
    const fl = new THREE.Group();
    fl.position.copy(hinge);
    const flapMat = createSolidMaterial({ face: [PALETTE.midGrey, PALETTE.midGrey], side: [PALETTE.lightGrey, PALETTE.deepGrey], faceAxis: [0, 0, 1], spec: 0.05 });
    flapMat.side = THREE.DoubleSide;
    fl.add(new THREE.Mesh(flap, flapMat));
    root.add(fl);
    root.visible = false;
    this.solids.add(root);
    this.env = { root, flap: fl };
  }

  private buildPlane() {
    const geo = planeGeometry();
    foldTo(geo, 0);
    const mesh = new THREE.Mesh(geo, this.emerald);
    mesh.name = 'plane';
    mesh.visible = false;
    mesh.renderOrder = 3;
    this.solids.add(mesh);
    // the way it flies: up to the tower, once round it, and down across the gap to the records
    const a = this.at;
    const c = a.tower;
    const start = a.wait.clone().add(V1.set(0, 0.13, 0));
    const R = 0.25;
    const h = c.y - 0.2;
    const ring = (deg: number, dy = 0) => vec(c.x + R * Math.cos((deg * Math.PI) / 180), h + dy, c.z + R * Math.sin((deg * Math.PI) / 180));
    const land = vec(a.slot.x, a.slotTop + 0.016, a.slot.z);
    const pts = [
      start,
      start.clone().add(vec(-0.07, 0.17, -0.12)),
      ring(62, -0.12),
      ring(20, -0.04),
      ring(-40, 0),
      ring(-100, 0.02),
      ring(-160, 0.02),
      ring(-220, 0),
      ring(-280, -0.02),
      ring(-330, -0.05),
      vec(-0.06, 0.74, -0.42),
      vec(0.14, 0.48, -0.14),
      land.clone().add(vec(-0.05, 0.1, -0.06)),
      land,
    ];
    this.flight = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const trail = new DotTrail(420, 2.6, 'accent');
    trail.set([this.flight.getSpacedPoints(240)], 0.012);
    trail.fade = 0;
    this.solids.add(trail.points);
    this.plane = { mesh, trail, along: 0 };
  }

  private buildSign() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const wifi = new THREE.Mesh(wifiGeometry(0.15, 0.016), this.letter);
    wifi.position.y = -0.055;
    const slash = new THREE.Mesh(slashGeometry(0.19, 0.02, 0.02), this.letter);
    wifi.name = slash.name = 'sign';
    body.add(wifi, slash);
    root.add(body);
    root.position.copy(this.at.cutL).lerp(this.at.cutR, 0.5).add(SIGN_LIFT);
    this.solids.add(root);
    this.sign = { root, body, meshes: [wifi, slash] };
  }

  private buildRecord() {
    const [cw, ch] = this.at.cardSize;
    const root = new THREE.Group();
    const card = new THREE.Mesh(roundedBlock(cw, ch, 0.006, 0.006, 0.002), this.letter);
    card.name = 'record';
    const label = this.labelled(CARD_PX[0], CARD_PX[1], true);
    paintRecord(label.pen, false);
    label.texture.needsUpdate = true;
    label.key = 'no';
    const face = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.94, ch * 0.92), label.mat);
    face.position.z = 0.0034;
    face.renderOrder = 4;
    root.add(card, face);
    root.visible = false;
    this.solids.add(root);
    this.record = { root, card, label };
  }

  private buildMark() {
    const half = this.node.guide_R;
    const art = this.pages.R.art;
    const [pw, pd] = (half.userData.page as number[]) ?? [0.2, 0.27];
    const x0 = (half.userData.x0 as number) ?? 0.004;
    const [u0, v0, u1, v1] = art.fields.passage ?? [0.12, 0.31, 0.92, 0.54];
    const l = this.labelled(512, 256, false);
    paintMark(l.pen);
    l.texture.needsUpdate = true;
    l.mat.uniforms.uHover.value = 1;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, l.mat);
    const width = (u1 - u0) * pw;
    mesh.position.set(x0 + u0 * pw, 0.0016, -((v0 + v1) / 2 - 0.5) * pd);
    mesh.scale.set(0.0001, 1, (v1 - v0) * pd);
    mesh.renderOrder = 4;
    mesh.visible = false;
    half.add(mesh);
    // the passage's middle, where the reference is picked up
    this.at.passage.set(x0 + ((u0 + u1) / 2) * pw, 0.004, -((v0 + v1) / 2 - 0.5) * pd).applyMatrix4(half.matrix);
    this.mark = { mesh, mat: l.mat, width };
  }

  private buildChips() {
    CHIPS.forEach((c, i) => {
      const root = new THREE.Group();
      root.add(new THREE.Mesh(roundedBlock(CHIP_W, CHIP_H, 0.014, 0.02, 0.004), this.letter));
      const label = this.labelled(CHIP_PX[0], CHIP_PX[1], true);
      paintLines(label.pen, c.lines, 800, 116, 84);
      label.texture.needsUpdate = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(CHIP_W * 0.92, CHIP_H * 0.88), label.mat);
      face.position.z = 0.0076;
      face.renderOrder = 4;
      root.add(face);
      root.visible = false;
      this.solids.add(root);
      const t0 = T.lift0 + i * T.liftDt;
      const start = c.from === 'page' ? this.at.passage.clone() : this.recordAt(T.carded + 0.2, new THREE.Vector3()).add(vec(0, 0.02 - i * 0.05, 0.03));
      const up = start.clone().add(vec(0.02 + i * 0.03, 0.2 + i * 0.03, 0.12));
      const into = vec(0.2, 0.08 - i * 0.07, 0.03).applyMatrix4(this.node.tablet.matrix);
      const via = up.clone().lerp(into, 0.5).add(vec(0, 0.16, 0.1));
      const trail = new DotTrail(160, 1.7, 'ink');
      const chip: Chip = { root, label, from: c.from, t0, trail, along: [], start, up, via, into };
      const N = 40;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= N; k++) pts.push(this.chipAt(chip, t0 + (k / N) * (T.rise + T.send), new THREE.Vector3()));
      let L = 0;
      const lens = [0];
      for (let k = 1; k <= N; k++) lens.push((L += pts[k].distanceTo(pts[k - 1])));
      chip.along = lens.map((x) => x / Math.max(1e-6, L));
      trail.set([pts], 0.012);
      trail.fade = 0;
      this.solids.add(trail.points);
      this.chips.push(chip);
    });
  }

  private buildRings() {
    const circle = circlePath();
    for (let i = 0; i < 9; i++) {
      const accent = i >= 6;
      const trail = new DotTrail(56, accent ? 2.4 : 2.0, accent ? 'accent' : 'ink');
      trail.set([circle], 0.12);
      trail.draw = 1;
      trail.fade = 0;
      this.solids.add(trail.points);
      this.rings.push({ trail, accent, t: -9, p: new THREE.Vector3(), r: 0.1, dur: 0.5, face: false });
    }
  }

  // --- the contract -----------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? T.still : 0;
    if (mode === 'still') this.round = 0;
    this.prev = this.seq - 1e-3;
    for (const r of this.rings) r.t = -9;
    this.queue = [];
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.tech.hover(o && this.tech.owns(o) ? o : null);
  }

  pick(o: THREE.Object3D) {
    if (this.tech.owns(o)) {
      this.tech.poke(o);
      return;
    }
    const n = this.node;
    const now = this.clock;
    if (o === n.phone || o === n.dock) this.poke.phone = now;
    else if (o === this.towerHit || o === n.tower) {
      this.poke.tower = now;
      this.signal();
    } else if (this.sign.meshes.includes(o as THREE.Mesh)) {
      this.poke.sign = now;
      this.ring(false, this.sign.root.position, 0.13, true, 0.45);
    } else if (o === n.records || o === this.record.card) this.poke.records = now;
    else if (o === n.guide_L || o === n.guide_R || o === this.pages.L.mesh || o === this.pages.R.mesh) this.poke.guide = now;
    else if (o === n.tablet) this.poke.tablet = now;
    else if (o === this.plane.mesh) this.poke.plane = now;
    else if (o === this.bubbles.ask.body || o === this.bubbles.reply.body || o === this.bubbles.thanks.body) this.poke.bubble = now;
  }

  update(dt: number) {
    if (this.playing) {
      this.seq += dt;
      if (this.seq >= T.len) {
        this.seq -= T.len;
        this.prev -= T.len;
        this.round++;
      }
    }
    this.clock += dt;
    this.apply(dt);
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------

  private apply(dt: number) {
    const t = this.seq;
    this.group.updateMatrixWorld(true);
    this.camLocal.copy(this.ctx.camera.position);
    this.world.worldToLocal(this.camLocal);
    this.events(this.prev, t);
    this.prev = t;
    this.phone(t);
    this.messages(t);
    this.envelope(t);
    this.paperPlane(t);
    this.signState(t);
    this.recordState(t);
    this.guide(t);
    this.chipState(t);
    this.paint(t, dt);
    this.effects();
  }

  private events(a: number, b: number) {
    if (a === b || this.reduced) return;
    for (const e of this.beats) if (e.t > a && e.t <= b) this.fire(e);
  }

  private fire(e: Beat) {
    switch (e.k) {
      case 'signal':
        this.signal();
        break;
      case 'pop':
        this.ring(false, V1.copy(e.t < T.reply ? this.bubbles.ask.at : this.bubbles.reply.at), 0.16, true, 0.45);
        break;
      case 'nonet':
        this.ring(false, this.sign.root.position, 0.12, true, 0.5);
        break;
      case 'fold':
        this.ring(true, V1.copy(this.at.wait).add(V2.set(0, 0.13, 0)), 0.1, true, 0.45);
        break;
      case 'land':
        this.ring(true, V1.set(this.at.slot.x, this.at.slotTop + 0.01, this.at.slot.z), 0.16, false, 0.6);
        break;
      case 'update':
        this.ring(true, V1.copy(this.at.dash).add(V2.set(0, 0, 0.02)), 0.2, true, 0.55);
        break;
    }
  }

  /** the tower sends: rings out from its antennas, one after another */
  private signal() {
    for (const d of [0, 0.16, 0.32]) this.queue.push(this.clock + d);
  }

  private ring(accent: boolean, p: THREE.Vector3, r: number, face: boolean, dur = 0.5) {
    let it: Ring | null = null;
    for (const x of this.rings) if (x.accent === accent && (!it || x.t < it.t)) it = x;
    if (!it) return;
    it.t = this.clock;
    it.p.copy(p);
    it.r = r;
    it.face = face;
    it.dur = dur;
  }

  /** facing the camera, kept upright */
  private faceCamera(p: THREE.Vector3, out: THREE.Quaternion) {
    V3.copy(this.camLocal).sub(p);
    V3.y *= 0.35;
    return out.setFromRotationMatrix(M1.lookAt(V3, V2.set(0, 0, 0), UP));
  }

  // --- the phone and the messages --------------------------------------------

  private phone(t: number) {
    const n = this.node;
    const now = this.clock;
    // it buzzes when a message comes in, or when it is tapped
    let buzz = 0;
    for (const b of [T.ask, T.thanks]) if (within(t, b, b + 0.5) && !this.reduced) buzz = Math.max(buzz, 1 - (t - b) / 0.5);
    const tap = now - this.poke.phone;
    if (within(tap, 0, 0.45)) buzz = Math.max(buzz, 1 - tap / 0.45);
    const wob = buzz * 0.035 * Math.sin(now * 70);
    n.phone.quaternion.copy(this.base.phone).multiply(Q1.setFromAxisAngle(ZA, wob));
  }

  private messages(t: number) {
    const b = this.bubbles;
    const now = this.clock;
    const lk = this.labelK();
    const show = (bb: Bubble, k: number, extra = 0) => {
      bb.root.visible = k > 0.002;
      if (!bb.root.visible) return;
      bb.root.position.copy(bb.at);
      bb.root.position.y += Math.sin(now * 1.3 + bb.at.x * 9) * 0.006 + extra;
      this.faceCamera(bb.root.position, bb.root.quaternion);
      const tap = now - this.poke.bubble;
      const pop = within(tap, 0, 0.4) ? 1 + 0.12 * Math.sin((tap / 0.4) * Math.PI) : 1;
      bb.root.scale.setScalar(Math.max(0.001, k) * pop);
      bb.label.mat.uniforms.uOpacity.value = lk;
    };
    // the question, while it is being answered
    const ask = t < T.ask ? 0 : t < T.seal ? backOut(win(t, T.ask, T.ask + 0.45), 2) : 1 - smooth(win(t, T.seal, T.seal + 0.4));
    show(b.ask, ask);
    // the reply, until it goes into its envelope
    let rk = 0;
    let dy = 0;
    if (t >= T.reply && t < T.sealed) {
      const into = smooth(win(t, T.seal + 0.1, T.seal + 0.5));
      rk = t < T.seal ? backOut(win(t, T.reply, T.reply + 0.45), 2) : 1 - into;
      dy = -0.085 * into;
    }
    show(b.reply, rk, dy);
    // the answer from the other side
    const th = t < T.thanks ? 0 : t < T.quiet ? backOut(win(t, T.thanks, T.thanks + 0.45), 2) : 1 - smooth(win(t, T.quiet, T.quiet + 0.5));
    show(b.thanks, this.reduced ? 0 : th);
  }

  private envelope(t: number) {
    const e = this.env;
    const on = t >= T.seal && t < T.fold + 0.25 && !this.reduced;
    e.root.visible = on;
    if (!on) return;
    const from = V1.copy(this.bubbles.reply.at).add(ENV_UNDER);
    const to = this.at.wait;
    const p = e.root.position;
    if (t < T.go) p.copy(from);
    else if (t < T.gap) {
      const u = inOut(win(t, T.go, T.gap));
      const mid = V3.copy(from).lerp(to, 0.5).add(V2.set(0, 0.14, 0.04));
      quadratic(from, mid, to, u, p);
      p.y += Math.sin(u * Math.PI * 3) * 0.012;
    } else {
      p.copy(to);
      // at the cut it waits, edging toward the gap twice
      const w = t - T.gap;
      p.x += 0.022 * (Math.exp(-Math.pow((w - 0.25) / 0.12, 2)) + Math.exp(-Math.pow((w - 0.8) / 0.12, 2)));
      p.y += Math.sin(this.clock * 2.2) * 0.005;
    }
    this.faceCamera(p, e.root.quaternion);
    // it grows round the shrinking reply, closes, and opens again at the gap
    const grow = backOut(win(t, T.seal, T.seal + 0.35), 1.6);
    const gone = 1 - easeIn(win(t, T.open + 0.3, T.fold + 0.2));
    e.root.scale.setScalar(Math.max(0.001, grow * gone));
    let flap = 1 - smooth(win(t, T.seal + 0.4, T.sealed));
    flap = Math.max(flap, smooth(win(t, T.open, T.open + 0.3)));
    e.flap.rotation.x = -Math.PI * 0.92 * flap;
  }

  /** the sheet out of the envelope, folded, flown, landed, unfolded and filed */
  private paperPlane(t: number) {
    const pl = this.plane;
    const m = pl.mesh;
    const still = this.reduced;
    const on = still || (t >= T.open + 0.12 && t < T.filed);
    m.visible = on;
    const flightU = (s: number) => {
      const x = win(s, T.fly, T.land);
      return lerp(x, inOut(x), 0.55);
    };
    // the trail of its flight
    const after = t - T.land;
    if (still) {
      pl.trail.draw = STILL_U;
      pl.trail.fade = 0.6 * this.labelK();
    } else {
      pl.trail.draw = t < T.fly ? 0 : flightU(t);
      pl.trail.fade = t < T.fly ? 0 : (after < 0 ? 0.8 : Math.max(0, 0.8 * (1 - after / 0.9))) * this.labelK();
    }
    if (!on) return;
    const geo = m.geometry;
    const w = this.at.wait;
    if (still) {
      // composed: in flight, just after it has been round the tower
      foldTo(geo, 1);
      this.flyAt(STILL_U, 0, m.position, m.quaternion);
      m.scale.setScalar(1);
      return;
    }
    if (t < T.fold) {
      // out of the envelope, upright
      foldTo(geo, 0);
      const u = smooth(win(t, T.open + 0.12, T.open + 0.5));
      m.position.copy(w).add(PA.set(0, -0.02 + 0.15 * u, 0.012));
      m.quaternion.copy(this.faceCamera(m.position, QF)).multiply(Q_UP);
      m.scale.setScalar(0.55 + 0.45 * u);
      return;
    }
    if (t < T.fly) {
      // it folds where it is, facing the viewer, then turns to fly
      foldTo(geo, smooth(win(t, T.fold, T.folded)));
      m.position.copy(w).add(PA.set(0, 0.13, 0.012));
      this.faceCamera(m.position, QF).multiply(Q_UP);
      this.flyAt(0, 0, null, QP);
      m.quaternion.slerpQuaternions(QF, QP, smooth(win(t, T.folded - 0.05, T.fly)));
      m.scale.setScalar(1);
      return;
    }
    if (t < T.land) {
      foldTo(geo, 1);
      const since = this.clock - this.poke.plane;
      const roll = within(since, 0, 0.7) ? Math.PI * 2 * inOut(since / 0.7) : 0;
      this.flyAt(flightU(t), roll, m.position, m.quaternion);
      m.scale.setScalar(1);
      return;
    }
    // landed: levelled, unfolded, stood up and slid down among the cards
    LAND.set(this.at.slot.x, this.at.slotTop + 0.016, this.at.slot.z);
    this.flyAt(1, 0, null, QP);
    PA.set(0, 0, 1).applyQuaternion(QP);
    PA.y = 0;
    PA.normalize();
    QF.setFromUnitVectors(ZA, PA);
    if (t < T.flat) {
      const u = smooth(win(t, T.land, T.flat));
      foldTo(geo, 1 - u);
      m.position.copy(LAND);
      m.quaternion.slerpQuaternions(QP, QF, u);
      m.scale.setScalar(1);
      return;
    }
    foldTo(geo, 0);
    const u = smooth(win(t, T.flat, T.flat + 0.3));
    const sink = easeIn(win(t, T.flat + 0.3, T.filed));
    QU.copy(this.at.recordsQ).multiply(Q_UP);
    m.quaternion.slerpQuaternions(QF, QU, u);
    m.position.copy(LAND).add(PA.set(0, 0.09 * u - 0.2 * sink, 0));
    m.scale.setScalar(1 - 0.15 * u);
  }

  /** the plane at a point of its flight (u, by length), its nose along the path and banked into its turns */
  private flyAt(u: number, roll: number, outPos: THREE.Vector3 | null, outQ: THREE.Quaternion) {
    const c = this.flight;
    const uu = clamp01(u);
    if (outPos) c.getPointAt(uu, outPos);
    const f = c.getTangentAt(uu, F1).normalize();
    const f2 = c.getTangentAt(Math.min(1, uu + 0.012), F2).normalize();
    const turn = TP.crossVectors(f, f2).y;
    const bank = THREE.MathUtils.clamp(-turn * 26, -0.75, 0.75) * (1 - smooth(win(uu, 0.9, 1)));
    XB.crossVectors(UP, f).normalize();
    YB.crossVectors(f, XB).normalize();
    return outQ.setFromRotationMatrix(MB.makeBasis(XB, YB, f)).multiply(QR.setFromAxisAngle(ZA, bank + roll));
  }

  private signState(t: number) {
    const s = this.sign;
    const now = this.clock;
    const base = V1.copy(this.at.cutL).lerp(this.at.cutR, 0.5).add(SIGN_LIFT);
    s.root.position.copy(base);
    s.root.position.y += Math.sin(now * 1.1) * 0.008;
    this.faceCamera(s.root.position, s.root.quaternion);
    // it pulses when the message reaches the cut, and shakes its head when tapped
    let pulse = 0;
    if (!this.reduced) for (const b of [T.gap + 0.15, T.gap + 0.75]) if (within(t, b, b + 0.35)) pulse = Math.sin(((t - b) / 0.35) * Math.PI);
    s.body.scale.setScalar(1 + 0.16 * pulse);
    const tap = now - this.poke.sign;
    s.body.rotation.z = within(tap, 0, 0.6) ? 0.22 * Math.sin(tap * 30) * (1 - tap / 0.6) : 0;
  }

  // --- the far side --------------------------------------------------------------

  /** where the record card is: risen out of the box, turned to the viewer */
  private recordAt(t: number, out: THREE.Vector3) {
    const [, ch] = this.at.cardSize;
    const rise = easeOut(win(t, T.card, T.carded));
    const sink = easeIn(win(t, T.close, T.closed));
    const k = rise * (1 - sink);
    return out.copy(this.at.slot).add(V1.set(-0.1 * k, -ch * 0.1 + (ch + 0.15) * k, 0.05 * k));
  }

  private recordState(t: number) {
    const r = this.record;
    const now = this.clock;
    const tap = now - this.poke.records;
    const peek = within(tap, 0, 0.7) ? Math.sin((tap / 0.7) * Math.PI) : 0;
    const shown = this.reduced ? 1 : within(t, T.card, T.closed) ? 1 : 0;
    r.root.visible = shown > 0 || peek > 0;
    if (!r.root.visible) return;
    const [, ch] = this.at.cardSize;
    const tt = this.reduced ? T.still : t;
    if (shown) this.recordAt(tt, r.root.position);
    else r.root.position.copy(this.at.slot).add(V1.set(0, ch * 0.45 * peek - ch * 0.1, 0));
    const turn = shown ? smooth(win(tt, T.card + 0.35, T.carded)) * (1 - smooth(win(tt, T.close - 0.1, T.close + 0.3))) : 0;
    const face = this.faceCamera(r.root.position, Q1);
    r.root.quaternion.slerpQuaternions(this.at.recordsQ, face, turn);
    r.root.scale.setScalar(1 + 0.45 * turn);
    const plotted = this.reduced || t >= T.point;
    const key = plotted ? 'yes' : 'no';
    if (key !== r.label.key) {
      r.label.key = key;
      paintRecord(r.label.pen, plotted);
      r.label.texture.needsUpdate = true;
    }
    r.label.mat.uniforms.uOpacity.value = this.labelK();
    r.label.mat.uniforms.uHover.value = 0;
  }

  /** the guidance: opened at its section, the passage marked, closed again */
  private guide(t: number) {
    const n = this.node;
    const now = this.clock;
    const tt = this.reduced ? T.still : t;
    const open = smooth(win(tt, T.book, T.booked)) * (1 - smooth(win(tt, T.close, T.closed)));
    const tap = now - this.poke.guide;
    const lift = within(tap, 0, 0.7) ? 0.32 * Math.sin((tap / 0.7) * Math.PI) : 0;
    // closed, the left half lies over the right; it turns about the spine to open
    const shut = 1 - open;
    n.guide_L.quaternion.copy(this.base.guideL).multiply(Q1.setFromAxisAngle(ZA, -Math.PI * shut + lift * (open > 0.5 ? -1 : 1)));
    const k = smooth(win(tt, T.mark, T.marked)) * (open > 0.98 ? 1 : 0);
    const mk = this.mark;
    mk.mesh.visible = k > 0.002;
    mk.mesh.scale.x = Math.max(0.0001, mk.width * k);
    mk.mat.uniforms.uOpacity.value = this.labelK() * (1 - smooth(win(tt, T.close - 0.3, T.close)));
  }

  private chipAt(c: Chip, t: number, out: THREE.Vector3) {
    const up = c.t0 + T.rise;
    if (t < up) return out.lerpVectors(c.start, c.up, easeOut(win(t, c.t0, up)));
    return quadratic(c.up, c.via, c.into, inOut(win(t, up, up + T.send)), out);
  }

  private chipState(t: number) {
    const lk = this.labelK();
    for (const c of this.chips) {
      const end = c.t0 + T.rise + T.send;
      const on = !this.reduced && t >= c.t0 && t < end;
      c.root.visible = on;
      const tau = clamp01((t - c.t0) / (T.rise + T.send));
      const f = tau * (c.along.length - 1);
      const k0 = Math.floor(f);
      const k1 = Math.min(c.along.length - 1, k0 + 1);
      c.trail.draw = c.along[k0] + (c.along[k1] - c.along[k0]) * (f - k0);
      const after = t - end;
      c.trail.fade = t < c.t0 || this.reduced ? 0 : (after < 0 ? 0.5 : Math.max(0, 0.5 * (1 - after / 0.6))) * lk;
      if (!on) continue;
      this.chipAt(c, t, c.root.position);
      this.faceCamera(c.root.position, c.root.quaternion);
      const up = c.t0 + T.rise;
      const s = t < up ? easeOut(win(t, c.t0, up)) : 1 - 0.7 * easeIn(win(t, up, end));
      c.root.scale.setScalar(Math.max(0.001, s));
      c.label.mat.uniforms.uOpacity.value = lk * (1 - smooth(win(t, end - 0.2, end)));
    }
  }

  private paint(t: number, dt: number) {
    const now = this.clock;
    const tt = this.reduced ? T.still : t;
    // the phone's screen
    let view: PhoneState['view'] = 'idle';
    if (!this.reduced) {
      if (within(t, T.ask, T.type0)) view = 'ask';
      else if (within(t, T.type0, T.type1 + 0.25)) view = 'typing';
      else if (within(t, T.type1 + 0.25, T.thanks)) view = 'sent';
      else if (within(t, T.thanks, T.close + 0.6)) view = 'thanks';
    } else view = 'sent';
    if (within(now - this.poke.phone, 0, 1.6) && view === 'idle') view = 'ask';
    const typed = Math.round(TYPED.length * win(t, T.type0, T.type1));
    const caret = view === 'typing' && now % 0.5 < 0.3;
    const pk = `${view}|${typed}|${caret}`;
    const ps = this.phoneScreen;
    ps.since += dt;
    if (pk !== ps.key && (ps.since > 0.04 || !this.playing)) {
      ps.key = pk;
      ps.since = 0;
      paintPhone(ps.pen, { view, typed, caret });
      ps.texture.needsUpdate = true;
    }
    ps.mat.uniforms.uOpacity.value = this.labelK();
    // the dashboard
    const tapRoute = now - this.poke.tablet;
    const redraw = within(tapRoute, 0, 1.2) ? win(tapRoute, 0.1, 1.1) : 1;
    const gone = this.reduced ? 0 : smooth(win(t, T.clear, T.clear + 0.6));
    const added = smooth(win(tt, T.row, T.row + 0.6)) * (1 - gone);
    const state: DashState = {
      added,
      pin: win(tt, T.pin, T.pin + 0.4) * (1 - gone),
      route: Math.min(redraw, tt < T.route ? 1 : t >= T.routed || this.reduced ? 1 : win(tt, T.route, T.routed)),
      fresh: within(tt, T.row, T.quiet) || this.reduced,
    };
    // before the new row the old route is shown in full
    const dk = `${added.toFixed(2)}|${state.pin.toFixed(2)}|${state.route.toFixed(2)}|${state.fresh}`;
    const d = this.dash;
    d.since += dt;
    if (dk !== d.base.key && (d.since > 0.04 || !this.playing)) {
      d.base.key = dk;
      d.since = 0;
      paintDash(d.base.pen, d.accent.pen, state);
      d.base.texture.needsUpdate = true;
      d.accent.texture.needsUpdate = true;
    }
    d.base.mat.uniforms.uOpacity.value = this.labelK();
    d.accent.mat.uniforms.uOpacity.value = this.labelK();
  }

  private effects() {
    const mk = this.labelK();
    if (this.queue.length) {
      const due = this.queue.filter((x) => x <= this.clock);
      if (due.length) {
        this.queue = this.queue.filter((x) => x > this.clock);
        for (let i = 0; i < due.length; i++) this.ring(false, this.at.antennas, 0.2, true, 0.8);
      }
    }
    for (const r of this.rings) {
      const u = (this.clock - r.t) / r.dur;
      if (u < 0 || u >= 1) {
        r.trail.fade = 0;
        continue;
      }
      const pts = r.trail.points;
      pts.position.copy(r.p);
      pts.scale.setScalar(r.r * (0.3 + 0.7 * easeOut(u)));
      if (r.face) pts.quaternion.setFromUnitVectors(UP, V2.copy(this.camLocal).sub(r.p).normalize());
      else pts.quaternion.identity();
      r.trail.fade = (1 - u) * mk;
    }
  }

  private labelK() {
    return clamp01((this.appear - 0.6) / 0.4);
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    this.scatter = scatter;
    for (const d of this.parts) {
      d.material.uniforms.uAppear.value = appear;
      d.material.uniforms.uScatter.value = scatter;
      if (d.paper) d.paper.visible = appear > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = appear > 0.95;
    }
    this.tech.setPresence(appear);
    this.solids.visible = appear > 0.75;
    for (const g of this.glass) g.visible = appear > 0.9;
    const lk = this.labelK();
    this.phoneScreen.mat.uniforms.uOpacity.value = lk;
    this.dash.base.mat.uniforms.uOpacity.value = lk;
    this.dash.accent.mat.uniforms.uOpacity.value = lk;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const n = this.node;
    sh[0].set(n.dock.position.x, n.dock.position.z, 0.2, 0.38 * strength);
    sh[1].set(n.tower.position.x, n.tower.position.z, 0.26, 0.3 * strength);
    sh[2].set((n.records.position.x + n.stand.position.x) / 2, (n.records.position.z + n.stand.position.z) / 2, 0.34, 0.34 * strength);
    sh[3].set(n.easel.position.x, n.easel.position.z, 0.26, 0.32 * strength);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    for (const t of this.textures) t.dispose();
    this.pages.L.art.texture.dispose();
    this.pages.R.art.texture.dispose();
    this.tech.dispose();
  }
}

