import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { ENV, PALETTE } from '../palette';
import { PLINTH_SHADOWS, createLetterMaterial } from '../type';
import { DotTrail } from '../annotate';
import { backOut, clamp01, easeIn, easeOut, inOut, key, sampleTrack, smooth, win, type Key } from './motion';
import { TechObjects, rrect, type Placement } from '../techobjects';
import { checkGeometry, pointerGeometry, roundedBlock } from './shapes';
import { createLabelMaterial, fontFamilies, type LabelMaterial } from '../label';
import { drawTextbook, type BookItem, type BookPage } from '../paper';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Study Pet: the surprise quiz.
 *
 * A miniature desk on the plinth: a monitor on a tall stand with an open
 * physics textbook lying beneath it, a mechanical keyboard, a mouse, closed
 * books and loose notes, a small study timer and a box of flashcards. A
 * little owl, the desktop companion (an original character), perches on the
 * monitor.
 *
 * The book gathers itself and opens. Its figure, its formula, a sentence and
 * the key terms lift off the pages (the paper is left blank where they were)
 * and fly into the screen, which reads them and writes questions on this
 * computer, then goes back to an ordinary desktop. A little later a quiz
 * window springs up from behind the monitor (the owl jumps), leaps over it
 * and lands in front; the question types itself, three keys rise out of the
 * keyboard with answers on them, and the pointer leaves the screen, hovers
 * over one, moves to another and clicks. The key turns green and a check
 * pops; the window folds in half into a finished flashcard and drops into
 * the card box. The book closes and dissolves; the desk is as it was.
 *
 * Each loop ends with a variation: the timer rings, a study plan assembles on
 * the screen, a question slides out of the notes, or (while the book is being
 * read) a flashcard jumps out of it.
 *
 * Everything is a function of the loop's time, and of which loop it is.
 */

/** the desk's scale and place on the plinth (set back from the lettering at its front) */
const WS = 1.3;
const WX = 0;
const WZ = -0.24;

const TECH: Placement[] = [
  { id: 'cpp20', kind: 'note', at: [-1.08, 1.4, -0.9], compact: [-0.62, 1.62, -0.7], scale: 0.62, tilt: 0.07 },
  { id: 'qt', kind: 'note', at: [-1.3, 0.86, -0.5], compact: [-0.84, 1.3, -0.4], scale: 0.6, tilt: -0.08 },
  { id: 'docker', kind: 'card', at: [1.12, 1.44, -0.9], compact: [0.56, 1.7, -0.7], scale: 0.68 },
  { id: 'ollama', kind: 'card', at: [1.34, 0.92, -0.5], compact: [0.8, 1.36, -0.4], scale: 0.68 },
];

const POSE_WIDE: CameraPose = { target: [0.0, 0.48, -0.2], az: 0, el: 20, fov: 26, fit: [2.85, 2.5], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.0, 0.42, -0.3], az: 0, el: 21, fov: 32, fit: [2.95, 2.75], frac: [0.98, 0.42], shift: [0, 0.4] };

/** the loop (seconds) */
const T = {
  bookIn: 0.3,
  open: 1.1,
  opened: 1.9,
  /** the items lift one after another; each rises, then flies into the screen */
  lift0: 2.2,
  liftDt: 0.42,
  rise: 0.5,
  fly: 1.2,
  think: 6.3,
  ready: 7.0,
  desk: 7.7,
  /** the quiz springs up behind the monitor, peeks, leaps over it and lands in front */
  pop: 9.2,
  peek: 9.55,
  leap: 9.95,
  landed: 10.65,
  type0: 10.95,
  type1: 11.9,
  keys: 12.05,
  /** the pointer leaves the screen, hovers one answer, moves to another, clicks */
  leave: 12.75,
  hover: 13.55,
  move: 14.1,
  pick: 14.5,
  click: 15.0,
  green: 15.06,
  sink: 15.9,
  fold: 16.3,
  folded: 16.95,
  shrink: 17.3,
  over: 18.15,
  dropped: 18.45,
  home: 17.7,
  close: 19.2,
  closed: 19.9,
  gone: 20.6,
  /** the variation */
  vary: 21.0,
  len: 25.6,
  still: 15.5,
};

/** the book's flashcard (every fourth loop, while the book is read) */
const BC = { jump: 4.9, top: 5.35, over: 6.15, dropped: 6.45 };
/** a question from the notes */
const NQ = { out: 21.2, up: 21.75, fly: 22.3, in: 23.2, toast: 25.3 };
/** the timer runs out and rings */
const TR = { ff: 21.2, ring: 22.2, end: 23.8 };

const ITEMS: BookItem[] = ['figure', 'formula', 'sentence', 'force', 'mass', 'accel'];
const SIDE: Record<BookItem, 'L' | 'R'> = { figure: 'R', formula: 'L', sentence: 'L', force: 'R', mass: 'R', accel: 'R' };
/** how much each grows as it rises (the words most, to be read) */
const GROW: Record<BookItem, number> = { figure: 1.25, formula: 1.5, sentence: 1.5, force: 2.4, mass: 2.4, accel: 2.1 };
/** where on the screen each one lands (the screen's own units, from its centre) */
/** where each lands on the screen: on its own row of the list it is read into (two columns, three rows) */
const INTO: [number, number][] = [[-0.19, 0.024], [0.1, 0.024], [-0.19, -0.024], [0.1, -0.024], [-0.19, -0.071], [0.1, -0.071]];
const READ_NAMES = ['Figure 2.4', 'F = m a', 'Definition', 'force', 'mass', 'acceleration'];

/** the quiz window */
const QW = 0.5;
const QH = 0.36;
const QD = 0.026;
/** the answer keys: legends left to right, which is right, and their size */
const ANSWERS = ['m·v', 'm·a', '½mv²'];
const RIGHT = 1;
const KEY_W = 0.13;
const KEY_L = 0.085;
const KEY_H = 0.046;
const KEY_RISE = 0.07;

const SCREEN_PX: [number, number] = [1024, 566];
const CARD_PX: [number, number] = [1000, 360];

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E1 = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const XA = new THREE.Vector3(1, 0, 0);
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const within = (t: number, a: number, b: number) => t >= a && t < b;

function quadratic(a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, u: number, out: THREE.Vector3) {
  const k = 1 - u;
  return out.set(
    k * k * a.x + 2 * k * u * c.x + u * u * b.x,
    k * k * a.y + 2 * k * u * c.y + u * u * b.y,
    k * k * a.z + 2 * k * u * c.z + u * u * b.z,
  );
}

function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function textureOf(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------------------
// drawn things (white on transparent: the label shader colours them)
// ---------------------------------------------------------------------------

type Fam = { sans: string; mono: string };

interface Pen {
  g: CanvasRenderingContext2D;
  font: (weight: number, px: number, mono?: boolean) => string;
  txt: (s: string, x: number, y: number, font: string, a?: number, align?: CanvasTextAlign) => void;
  box: (x: number, y: number, w: number, h: number, r: number, fill: number, stroke: number, lw?: number) => void;
  tick: (x: number, y: number, s?: number, lw?: number) => void;
}

function penOf(c: HTMLCanvasElement, fam: Fam): Pen {
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.textBaseline = 'alphabetic';
  return {
    g,
    font: (weight, px, mono = false) => `${weight} ${px}px ${mono ? fam.mono : fam.sans}`,
    txt: (s, x, y, font, a = 1, align = 'left') => {
      g.globalAlpha = a;
      g.font = font;
      g.textAlign = align;
      g.fillText(s, x, y);
      g.globalAlpha = 1;
    },
    box: (x, y, w, h, r, fill, stroke, lw = 3) => {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      if (fill > 0) {
        g.globalAlpha = fill;
        g.fill();
      }
      if (stroke > 0) {
        g.globalAlpha = stroke;
        g.lineWidth = lw;
        g.stroke();
      }
      g.globalAlpha = 1;
    },
    tick: (x, y, s = 24, lw = 4) => {
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x + s * 0.12, y + s * 0.55);
      g.lineTo(x + s * 0.4, y + s * 0.82);
      g.lineTo(x + s * 0.92, y + s * 0.18);
      g.stroke();
    },
  };
}

interface ScreenState {
  view: 'desk' | 'import' | 'plan';
  /** items read */
  got: number;
  /** reading, writing questions, ready */
  phase: number;
  spin: number;
  /** plan rows shown (the last one still sliding in) */
  rows: number;
  /** none, a question from the notes, when the next quiz is */
  toast: number;
  now: boolean;
  timer: string;
}

function paintScreen(p: Pen, s: ScreenState) {
  const { g, font, txt, box, tick } = p;
  const [W, H] = SCREEN_PX;
  g.clearRect(0, 0, W, H);
  const panel = (x: number, y: number, w: number, h: number, title: string, right?: string) => {
    box(x, y, w, h, 18, 0.07, 0.5);
    g.globalAlpha = 0.3;
    g.fillRect(x + 2, y + 54, w - 4, 2);
    g.globalAlpha = 1;
    txt(title, x + 24, y + 37, font(700, 27));
    if (right) txt(right, x + w - 24, y + 36, font(500, 20, true), 0.6, 'right');
  };
  // the menu bar and the dock
  g.globalAlpha = 0.1;
  g.fillRect(0, 0, W, 36);
  g.globalAlpha = 1;
  txt('Study Pet', 20, 25, font(700, 20), 0.85);
  txt('10:24', W - 20, 25, font(500, 19, true), 0.8, 'right');
  for (let i = 0; i < 5; i++) box(W / 2 - 140 + i * 58, H - 64, 44, 44, 12, 0.1, 0.4, 2.5);
  if (s.view === 'desk') {
    panel(52, 62, 452, 316, 'Study sets', '3');
    const sets: [string, number][] = [
      ['Physics · ch. 2', 0.72],
      ['Cell biology', 0.45],
      ['Linear algebra', 0.2],
    ];
    sets.forEach(([name, k], i) => {
      const y = 62 + 104 + i * 70;
      txt(name, 76, y, font(600, 26), 0.92);
      box(76, y + 16, 300, 10, 5, 0, 0.35, 2);
      box(76, y + 16, 300 * k, 10, 5, 0.85, 0);
    });
    panel(540, 62, 432, 188, 'Next quiz');
    txt(s.now ? 'now' : 'in 24 min', 564, 62 + 126, font(800, 56));
    txt('from Physics · ch. 2', 564, 62 + 162, font(500, 20, true), 0.6);
    box(540, 278, 268, 80, 40, 0.08, 0.5);
    txt(s.timer, 578, 332, font(600, 40, true), 0.95);
    g.beginPath();
    g.moveTo(760, 302);
    g.lineTo(782, 318);
    g.lineTo(760, 334);
    g.closePath();
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
  } else if (s.view === 'import') {
    const x = 170;
    const y = 62;
    const w = 684;
    const h = 412;
    panel(x, y, w, h, 'Reading', 'Physics · ch. 2');
    txt(s.phase === 2 ? 'Your questions are ready' : 'Reading your textbook', x + 28, y + 110, font(800, 38));
    box(x + 28, y + 134, w - 56, 18, 9, 0, 0.4, 2.5);
    const k = s.phase >= 1 ? 1 : s.got / ITEMS.length;
    if (k > 0) box(x + 28, y + 134, Math.max(18, (w - 56) * k), 18, 9, 0.9, 0);
    READ_NAMES.forEach((n, i) => {
      if (i >= s.got) return;
      const cx = x + 28 + (i % 2) * 320;
      const cy = y + 204 + Math.floor(i / 2) * 52;
      tick(cx, cy - 22, 26);
      txt(n, cx + 40, cy, font(600, 26), 0.9);
    });
    if (s.phase === 0) txt(`${s.got} of ${ITEMS.length}`, x + 28, y + h - 30, font(500, 22, true), 0.65);
    else if (s.phase === 1) {
      g.lineWidth = 4;
      g.beginPath();
      g.arc(x + 44, y + h - 38, 12, s.spin, s.spin + 4.4);
      g.stroke();
      txt('Writing questions on this computer', x + 72, y + h - 30, font(600, 24), 0.85);
    } else {
      tick(x + 28, y + h - 60, 30, 5);
      txt('6 questions ready', x + 70, y + h - 30, font(700, 26), 0.95);
    }
  } else {
    const x = 170;
    const y = 62;
    const w = 684;
    const h = 420;
    panel(x, y, w, h, 'Study plan', 'this week');
    const rows: [string, string, number][] = [
      ['Mon', 'Forces, ch. 2', 0.5],
      ['Tue', 'Cell biology', 0.35],
      ['Wed', 'Review 12 cards', 0.25],
      ['Thu', 'Physics quiz', 0.35],
      ['Fri', 'Rest', 0],
    ];
    rows.forEach(([d, task, k], i) => {
      const u = clamp01(s.rows - i);
      if (u <= 0) return;
      const e = easeOut(u);
      const yy = y + 110 + i * 62;
      const dx = (1 - e) * 70;
      txt(d, x + 28 + dx, yy, font(600, 24, true), 0.65 * e);
      txt(task, x + 110 + dx, yy, font(600, 27), 0.95 * e);
      if (k > 0) {
        g.globalAlpha = 0.85 * e;
        g.beginPath();
        g.roundRect(x + 430 + dx, yy - 18, 220 * k, 16, 8);
        g.fill();
        g.globalAlpha = 1;
      }
    });
  }
  if (s.toast) {
    box(W - 412, H - 172, 384, 98, 20, 0.12, 0.6);
    txt(s.toast === 1 ? 'New question from your notes' : 'Next quiz in 24 min', W - 388, H - 128, font(700, 24));
    txt(s.toast === 1 ? 'Notes · page 3' : 'Physics · ch. 2', W - 388, H - 96, font(500, 19, true), 0.6);
  }
}

const QUESTION = "Newton's second law:\nF = ?";

function paintQuizTop(p: Pen, shown: number, caret: boolean) {
  const { g, font, txt } = p;
  const [W, H] = CARD_PX;
  g.clearRect(0, 0, W, H);
  // a small sparkle before the title
  g.beginPath();
  const sx = 58;
  const sy = 46;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 22 : 7;
    g.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  txt('Surprise quiz', 94, 64, font(800, 46));
  txt('Physics · ch. 2', W - 40, 62, font(500, 30, true), 0.65, 'right');
  g.globalAlpha = 0.3;
  g.fillRect(40, 92, W - 80, 4);
  g.globalAlpha = 1;
  const text = QUESTION.slice(0, shown);
  const [a, b] = text.split('\n');
  txt(a ?? '', 40, 182, font(600, 52));
  if (b !== undefined) txt(b, 40, 318, font(800, 120));
  if (caret) {
    g.font = b !== undefined ? font(800, 120) : font(600, 52);
    const w = g.measureText(b ?? a ?? '').width;
    const y = b !== undefined ? 318 : 182;
    const hgt = b !== undefined ? 96 : 44;
    g.fillRect(40 + w + 8, y - hgt, b !== undefined ? 10 : 6, hgt + 6);
  }
}

function paintQuizBottom(p: Pen, done: boolean, xp: number) {
  const { g, font, txt, box, tick } = p;
  g.clearRect(0, 0, CARD_PX[0], CARD_PX[1]);
  if (!done) {
    txt('Answer on your keyboard', 40, 86, font(500, 36, true), 0.75);
    // three keys, outlined
    for (let i = 0; i < 3; i++) box(40 + i * 96, 132, 76, 60, 12, 0, 0.55, 4);
    txt('Question 1 of 6', 40, 318, font(500, 28, true), 0.5);
  } else {
    tick(36, 40, 96, 14);
    txt('Correct', 150, 124, font(800, 88));
    box(40, 190, 640, 34, 17, 0, 0.7, 4);
    box(40, 190, Math.max(34, 640 * xp), 34, 17, 0.95, 0);
    txt('XP', 704, 218, font(700, 30, true), 0.9);
    txt('Next quiz later today', 40, 318, font(500, 30, true), 0.6);
  }
}

function paintCard(p: Pen, front: string, back: string, check: boolean) {
  const { g, font, txt, tick } = p;
  const [W, H] = CARD_PX;
  g.clearRect(0, 0, W, H);
  g.font = font(800, 128);
  const big = g.measureText(front).width > W - 120 ? 96 : 128;
  txt(front, W / 2, 210, font(800, big), 1, 'center');
  txt(back, W / 2, 296, font(500, 36, true), 0.7, 'center');
  if (check) {
    g.lineWidth = 7;
    g.beginPath();
    g.arc(W - 74, 70, 34, 0, Math.PI * 2);
    g.stroke();
    tick(W - 98, 46, 48, 8);
  }
}

type Eyes = 'open' | 'down' | 'side' | 'wide' | 'blink' | 'happy';

/** one of the owl's eyes: a ring (its facial disc) and a pupil */
function eyeTexture(kind: Eyes) {
  const c = canvasOf(128, 128);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  const cx = 64;
  const cy = 64;
  if (kind === 'blink' || kind === 'happy') {
    g.lineWidth = 12;
    g.beginPath();
    if (kind === 'blink') g.arc(cx, cy - 18, 38, Math.PI * 0.25, Math.PI * 0.75);
    else g.arc(cx, cy + 22, 34, Math.PI * 1.18, Math.PI * 1.82);
    g.stroke();
  } else {
    const wide = kind === 'wide';
    g.lineWidth = wide ? 9 : 11;
    g.beginPath();
    g.arc(cx, cy, wide ? 56 : 50, 0, Math.PI * 2);
    g.stroke();
    const [dx, dy] = kind === 'down' ? [0, 16] : kind === 'side' ? [16, 8] : [0, 0];
    g.beginPath();
    g.arc(cx + dx, cy + dy, wide ? 11 : 20, 0, Math.PI * 2);
    g.fill();
  }
  return textureOf(c);
}

function legendTexture(fam: Fam, s: string) {
  const c = canvasOf(320, 200);
  const p = penOf(c, fam);
  p.g.font = p.font(800, 104);
  const px = p.g.measureText(s).width > 280 ? 84 : 104;
  p.txt(s, 160, 136, p.font(800, px), 1, 'center');
  return textureOf(c);
}

// ---------------------------------------------------------------------------

interface Item {
  name: BookItem;
  mesh: THREE.Mesh;
  mat: LabelMaterial;
  /** its path, dotted behind it, and how far along the path (by length) it is at each step of its time */
  trail: DotTrail;
  along: number[];
  /** its place on the page, flat */
  on: THREE.Vector3;
  flat: THREE.Quaternion;
  up: THREE.Vector3;
  via: THREE.Vector3;
  into: THREE.Vector3;
  t0: number;
}

interface Page {
  art: BookPage;
  mesh: THREE.Mesh;
  mask: number;
}

interface AnswerKey {
  group: THREE.Group;
  cap: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  legend: LabelMaterial;
  at: THREE.Vector3;
  /** when the visitor last pressed it, and the hover */
  poke: number;
  hover: number;
  want: number;
}

interface Card {
  root: THREE.Group;
  body: THREE.Mesh;
  label: LabelMaterial;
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

interface Owl {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Mesh;
  wings: THREE.Group[];
  eyes: THREE.Mesh[];
  eyeMat: LabelMaterial;
  eyeTex: Record<Eyes, THREE.Texture>;
  perch: THREE.Vector3;
}

interface Beat {
  t: number;
  k: 'pop' | 'correct' | 'land' | 'thud' | 'ring' | 'click';
  /** only in loops where round % 4 is this */
  every?: number;
}

function circlePath(n = 48) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push(vec(Math.cos(a), 0, Math.sin(a)));
  }
  return out;
}

export async function createStudyPet(ctx: SceneContext): Promise<StageScene> {
  const s = new StudyPetScene(ctx);
  await s.build();
  return s;
}

class StudyPetScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private world = new THREE.Group();
  private solids = new THREE.Group();
  private node: Record<string, THREE.Mesh> = {};
  private fam: Fam = { sans: 'sans-serif', mono: 'monospace' };
  private book: Dotted[] = [];
  private pages: Record<'L' | 'R', Page> = {} as Record<'L' | 'R', Page>;
  private items: Item[] = [];
  private screen!: { canvas: HTMLCanvasElement; pen: Pen; texture: THREE.CanvasTexture; mat: LabelMaterial; key: string; since: number };
  private display!: { canvas: HTMLCanvasElement; pen: Pen; texture: THREE.CanvasTexture; mat: LabelMaterial; key: string };
  private quiz!: {
    root: THREE.Group;
    hinge: THREE.Group;
    mat: THREE.ShaderMaterial;
    topMat: THREE.ShaderMaterial;
    top: { pen: Pen; texture: THREE.CanvasTexture; mat: LabelMaterial; key: string };
    bottom: { pen: Pen; texture: THREE.CanvasTexture; mat: LabelMaterial; key: string };
    back: { texture: THREE.CanvasTexture; mat: LabelMaterial; plane: THREE.Mesh };
    track: Key[];
    fly: Key[];
  };
  private keys: AnswerKey[] = [];
  private check!: THREE.Mesh;
  private cursor!: { group: THREE.Group; mesh: THREE.Mesh; track: Key[]; rest: THREE.Vector3 };
  private owl!: Owl;
  private slots: Card[] = [];
  private bookCard!: Card;
  private noteCard!: Card;
  private rings: Ring[] = [];
  private tech!: TechObjects;
  private letter!: THREE.ShaderMaterial;
  private emerald!: THREE.ShaderMaterial;
  private keyMat!: () => THREE.ShaderMaterial;
  private beats: Beat[] = [];
  private textures: THREE.Texture[] = [];

  /** where things are, in the desk's frame */
  private at = {
    screen: new THREE.Vector3(),
    screenSize: [0.94, 0.52] as [number, number],
    slot: new THREE.Vector3(),
    slotQ: new THREE.Quaternion(),
    slotStep: new THREE.Vector3(),
    cardSize: [0.228, 0.082] as [number, number],
    mouse: new THREE.Vector3(),
    timer: new THREE.Vector3(),
    notes: new THREE.Vector3(),
    bookR: new THREE.Vector3(),
  };

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private bookK = 0;
  /** cards in the box so far (the newest in front), and when the last one landed */
  private cards = 0;
  private landT = -9;
  private camLocal = new THREE.Vector3();
  private tip = new THREE.Vector3();
  /** the timer: when it was last started (clock), and when it last rang */
  private timerStart = 0;
  /** clicks by the visitor (clock times) */
  private poke = { owl: -9, timer: -9, box: -9, monitor: -9, mouse: -9, cursor: -9, book: -9, notes: -9 };
  /** the loop in which the timer was last started again, and what it shows */
  private timerRound = -1;
  private timerDigits = '25:00';
  /** how far the book's flashcard had got last frame (to count it in when it drops) */
  private bookCardU = -1;
  /** a card is dropping into the box (the newest slot waits for it) */
  private dropping = false;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing / WS;
    const [gltf, pageL, pageR] = await Promise.all([loadGLB('/models/stage/studypet.glb'), drawTextbook('L'), drawTextbook('R')]);
    this.fam = fontFamilies();
    try {
      await Promise.all([document.fonts.load(`800 120px ${this.fam.sans}`), document.fonts.load(`600 40px ${this.fam.mono}`)]);
    } catch {
      // fallback fonts still draw
    }
    const meshes = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = meshes.get(n);
      if (!x) throw new Error(`studypet.glb: no ${n}`);
      this.node[n] = x;
      return x;
    };
    this.group.name = 'scene:studypet';
    this.world.scale.setScalar(WS);
    this.world.position.set(WX, 0, WZ);
    this.group.add(this.world);
    this.world.add(this.solids);
    const NAMES = ['monitor', 'keyboard', 'mouse', 'book_L', 'book_R', 'stack', 'notes', 'timer', 'cardbox'];
    for (const n of NAMES) this.world.add(get(n));
    const n = this.node;
    for (const m of Object.values(n)) m.updateMatrix();

    // the pages: dotted sheets printed from a canvas, lying on the page blocks
    const pageMesh = (side: 'L' | 'R', art: BookPage) => {
      const half = n[`book_${side}`];
      const [pw, pd] = (half.userData.page as number[]) ?? [0.28, 0.38];
      const [gd, gw] = (half.userData.gutter as number[]) ?? [0.012, 0.035];
      const x0 = (half.userData.x0 as number) ?? 0.004;
      const geo = new THREE.PlaneGeometry(pw, pd, 30, 6);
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
      this.pages[side] = { art, mesh, mask: 0 };
      return mesh;
    };
    const sheetL = pageMesh('L', pageL);
    const sheetR = pageMesh('R', pageR);

    const prop = (mesh: THREE.Mesh, f: number, hull = 0.8, albedo = 0.9) => dotMesh(mesh, { spacing: S * f, albedo, rim: 0.3, hull });
    const page = (mesh: THREE.Mesh, art: BookPage, seed: string) =>
      dotMesh(mesh, { spacing: S * 0.56, map: art.texture, albedo: 1.3, rim: 0, ao: 0, hull: 0, contrast: 1.2, seed });
    const jobs: Promise<Dotted>[] = [
      prop(n.monitor, 1, 0.9),
      prop(n.keyboard, 0.8, 0.7, 0.95),
      prop(n.mouse, 0.8, 0.7),
      prop(n.book_L, 0.85, 0.6),
      prop(n.book_R, 0.85, 0.6),
      page(sheetL, pageL, 'pageL'),
      page(sheetR, pageR, 'pageR'),
      prop(n.stack, 0.9, 0.7),
      prop(n.notes, 0.8, 0.6),
      prop(n.timer, 0.8, 0.7),
      prop(n.cardbox, 0.85, 0.7),
    ];
    const [done, tech] = await Promise.all([Promise.all(jobs), TechObjects.create('note', TECH, this.ctx.camera)]);
    for (const d of done) {
      this.parts.push(d);
      this.points += d.count;
    }
    this.book = [done[3], done[4], done[5], done[6]];
    this.tech = tech;
    this.group.add(tech.group);

    this.letter = createLetterMaterial();
    this.emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], spec: 0.3 });
    this.keyMat = () =>
      createSolidMaterial({ face: [ENV.dark.letter, ENV.light.letter], side: [ENV.dark.letterSide, ENV.light.letterSide], faceAxis: [0, 1, 0], spec: 0.05 });

    this.anchors();
    this.buildScreen();
    this.buildDisplay();
    this.buildItems();
    this.buildQuiz();
    this.buildKeys();
    this.buildCursor();
    this.buildOwl();
    this.buildCards();
    this.buildRings();
    this.beats = [
      { t: T.pop + 0.05, k: 'pop' },
      { t: T.click, k: 'click' },
      { t: T.green, k: 'correct' },
      { t: T.over, k: 'land' },
      { t: T.dropped, k: 'thud' },
      ...[0, 1, 2, 3, 4, 5].map((i): Beat => ({ t: TR.ring + i * 0.27, k: 'ring', every: 0 })),
    ];

    this.pickables = [
      this.owl.torso,
      ...this.keys.map((k) => k.cap),
      this.cursor.mesh,
      n.timer,
      n.book_L,
      n.book_R,
      sheetL,
      sheetR,
      n.notes,
      n.cardbox,
      n.monitor,
      n.mouse,
      ...tech.pickables,
    ];
    this.enter('still');
  }

  /** where things are, from the model (in the desk's frame) */
  private anchors() {
    const n = this.node;
    const mon = n.monitor;
    const [sw, sh] = (mon.userData.screen as number[]) ?? [0.94, 0.52];
    this.at.screenSize = [sw, sh];
    this.at.screen.copy(mon.position);
    const box = n.cardbox;
    const slot = (box.userData.slot as number[]) ?? [0, 0.067, 0.06];
    const [cw] = (box.userData.card as number[]) ?? [0.228, 0.12];
    const tilt = (box.userData.tilt as number) ?? 0.14;
    // a finished card has the folded window's proportions; it stands with its top among the pack's
    this.at.cardSize = [cw, (cw * QH) / 2 / QW];
    const top = 0.124;
    this.at.slot.set(slot[0], top - this.at.cardSize[1] / 2, slot[2]).applyMatrix4(box.matrix);
    this.at.slotQ.copy(box.quaternion).multiply(Q1.setFromAxisAngle(XA, -tilt));
    this.at.slotStep.set(0, 0, -0.017).applyQuaternion(box.quaternion);
    this.at.mouse.copy(n.mouse.position);
    const disp = (n.timer.userData.display as number[]) ?? [0, 0.065, 0.05];
    this.at.timer.set(disp[0], disp[1], disp[2]).applyMatrix4(n.timer.matrix);
    this.at.notes.set(0, 0.02, 0).applyMatrix4(n.notes.matrix);
    this.at.bookR.set(0.16, 0.004, 0.04).applyMatrix4(n.book_R.matrix);
  }

  /** a point on the screen (its own units from its centre), lifted toward the viewer */
  private onScreen(x: number, y: number, lift: number, out: THREE.Vector3) {
    return out.copy(this.at.screen).add(V3.set(x, y, lift));
  }

  private buildScreen() {
    const mon = this.node.monitor;
    const [sw, sh] = this.at.screenSize;
    const canvas = canvasOf(SCREEN_PX[0], SCREEN_PX[1]);
    const texture = textureOf(canvas);
    this.textures.push(texture);
    const mat = createLabelMaterial(texture, false);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw * 0.985, sh * 0.985), mat);
    plane.position.set(0, 0, 0.0018);
    plane.renderOrder = 4;
    mon.add(plane);
    this.screen = { canvas, pen: penOf(canvas, this.fam), texture, mat, key: '', since: 9 };
  }

  private buildDisplay() {
    const canvas = canvasOf(256, 104);
    const texture = textureOf(canvas);
    this.textures.push(texture);
    const mat = createLabelMaterial(texture, false);
    const t = this.node.timer;
    const [dw, dh] = (t.userData.display_size as number[]) ?? [0.08, 0.0325];
    const d = (t.userData.display as number[]) ?? [0, 0.065, 0.05];
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(dw * 0.92, dh * 0.92), mat);
    plane.position.set(d[0], d[1], d[2] + 0.0012);
    plane.renderOrder = 4;
    t.add(plane);
    this.display = { canvas, pen: penOf(canvas, this.fam), texture, mat, key: '' };
  }

  /** the crisp copies of what lifts off the pages */
  private buildItems() {
    ITEMS.forEach((name, i) => {
      const side = SIDE[name];
      const pg = this.pages[side];
      const art = pg.art;
      const [u0, v0, u1, v1] = art.fields[name];
      const W = art.ink.width;
      const H = art.ink.height;
      const px = [Math.floor(u0 * W), Math.floor((1 - v1) * H), Math.ceil(u1 * W), Math.ceil((1 - v0) * H)];
      const c = canvasOf(px[2] - px[0], px[3] - px[1]);
      c.getContext('2d')!.drawImage(art.ink, px[0], px[1], c.width, c.height, 0, 0, c.width, c.height);
      const tex = textureOf(c);
      this.textures.push(tex);
      const half = this.node[`book_${side}`];
      const [pw, pd] = (half.userData.page as number[]) ?? [0.28, 0.38];
      const x0 = (half.userData.x0 as number) ?? 0.004;
      const w = (u1 - u0) * pw;
      const h = (v1 - v0) * pd;
      const mat = createLabelMaterial(tex, true);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.name = `item:${name}`;
      mesh.renderOrder = 5;
      mesh.visible = false;
      this.solids.add(mesh);
      // its place on the (open) page, in the desk's frame
      const uc = (u0 + u1) / 2;
      const vc = (v0 + v1) / 2;
      const lx = side === 'R' ? x0 + uc * pw : -(x0 + pw) + uc * pw;
      const on = vec(lx, 0.0022, -(vc - 0.5) * pd).applyMatrix4(half.matrix);
      const flat = new THREE.Quaternion().setFromAxisAngle(XA, -Math.PI / 2);
      const up = on.clone().add(vec(0, 0.1, 0.03));
      const into = this.onScreen(INTO[i][0], INTO[i][1], 0.02, new THREE.Vector3());
      const via = up.clone().lerp(into, 0.5).add(vec(0, 0.2, 0.2));
      const it: Item = { name, mesh, mat, trail: new DotTrail(160, 1.7, 'ink'), along: [], on, flat, up, via, into, t0: T.lift0 + i * T.liftDt };
      // the path it will take, sampled evenly in time
      const N = 48;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= N; k++) pts.push(this.itemAt(it, it.t0 + (k / N) * (T.rise + T.fly), new THREE.Vector3()));
      let L = 0;
      const lens = [0];
      for (let k = 1; k <= N; k++) lens.push((L += pts[k].distanceTo(pts[k - 1])));
      it.along = lens.map((x) => x / Math.max(1e-6, L));
      it.trail.set([pts], 0.012);
      it.trail.fade = 0;
      this.solids.add(it.trail.points);
      this.items.push(it);
    });
  }

  private buildQuiz() {
    const mat = createLetterMaterial();
    const root = new THREE.Group();
    root.name = 'quiz';
    const bottomBody = new THREE.Mesh(roundedBlock(QW, QH / 2, QD, 0.022, 0.006), mat);
    bottomBody.position.y = -QH / 4;
    root.add(bottomBody);
    // the top half turns about the front edge of the fold
    const hinge = new THREE.Group();
    hinge.position.set(0, 0, QD / 2);
    root.add(hinge);
    const topMat = createLetterMaterial();
    const topBody = new THREE.Mesh(roundedBlock(QW, QH / 2, QD, 0.022, 0.006), topMat);
    topBody.position.set(0, QH / 4, -QD / 2);
    hinge.add(topBody);
    const face = (parent: THREE.Object3D, y: number, z: number, back: boolean) => {
      const canvas = canvasOf(CARD_PX[0], CARD_PX[1]);
      const texture = textureOf(canvas);
      this.textures.push(texture);
      const m = createLabelMaterial(texture, true);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(QW - 0.03, QH / 2 - 0.02), m);
      plane.position.set(0, y, z);
      if (back) plane.rotation.x = Math.PI;
      plane.renderOrder = 4;
      parent.add(plane);
      return { pen: penOf(canvas, this.fam), texture, mat: m, key: '', plane };
    };
    const bottom = face(root, -QH / 4, QD / 2 + 0.0015, false);
    const top = face(hinge, QH / 4, 0.0015, false);
    const back = face(hinge, QH / 4, -QD - 0.0015, true);
    paintCard(back.pen, 'F = m a', "Newton's second law", true);
    back.texture.needsUpdate = true;
    this.solids.add(root);

    const scr = this.at.screen;
    const hide = vec(0.2, scr.y - 0.16, scr.z - 0.18);
    const peek = vec(0.22, scr.y + 0.31, scr.z - 0.18);
    const crouch = vec(0.22, scr.y + 0.27, scr.z - 0.18);
    const front = vec(0.16, scr.y + 0.03, scr.z + 0.25);
    const over = vec(0.2, scr.y + 0.84, scr.z + 0.02);
    // key rotations are [x, y, z]: tipped back a little to face the viewer above
    const facing = [-0.2, 0, 0] as const;
    const track = [
      key(T.pop, hide.toArray(), [0, 0, 0]),
      key(T.peek, peek.toArray(), [0, 0, -0.06], (x) => backOut(x, 2.2)),
      key(T.leap, crouch.toArray(), [0, 0, -0.03]),
      key(T.landed, front.toArray(), facing, inOut, over.toArray()),
    ];
    // after the fold: the finished card, shrinking, then off to the box
    const qf = new THREE.Quaternion().setFromEuler(E1.set(facing[0], facing[1], facing[2], 'YXZ'));
    const card0 = front.clone().add(vec(0, -QH / 4, QD).applyQuaternion(qf));
    const lifted = card0.clone().add(vec(0.08, 0.12, 0.08));
    const above = this.at.slot.clone().add(vec(0, 0.2, 0));
    const fq = new THREE.Euler().setFromQuaternion(this.at.slotQ, 'YXZ');
    const fly = [
      key(T.folded, card0.toArray(), facing),
      key(T.shrink, lifted.toArray(), [0.1, -0.25, 0.06]),
      key(T.over, above.toArray(), [fq.x, fq.y, fq.z], inOut, lifted.clone().lerp(above, 0.5).add(vec(0, 0.24, 0.1)).toArray()),
      key(T.dropped, this.at.slot.toArray(), [fq.x, fq.y, fq.z], easeIn),
    ];
    this.quiz = { root, hinge, mat, topMat, top, bottom, back, track, fly };
  }

  private buildKeys() {
    const kb = this.node.keyboard;
    const answers = (kb.userData.answers as number[][]) ?? [
      [-0.17, 0.039, 0.03],
      [0, 0.039, 0.03],
      [0.17, 0.039, 0.03],
    ];
    const geo = new THREE.ExtrudeGeometry(rrect(KEY_W - 0.016, KEY_L - 0.016, 0.016), {
      depth: KEY_H - 0.016,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 6,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.008, 0);
    ANSWERS.forEach((s, i) => {
      const mat = this.keyMat();
      const cap = new THREE.Mesh(geo, mat);
      cap.name = `answer:${s}`;
      const tex = legendTexture(this.fam, s);
      this.textures.push(tex);
      const legend = createLabelMaterial(tex, true);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(KEY_W * 0.8, KEY_W * 0.5), legend);
      plane.rotation.x = -Math.PI / 2;
      plane.position.y = KEY_H + 0.0016;
      plane.renderOrder = 4;
      const group = new THREE.Group();
      group.add(cap, plane);
      group.visible = false;
      this.solids.add(group);
      const at = vec(answers[i][0], answers[i][1], answers[i][2]).applyMatrix4(kb.matrix);
      this.keys.push({ group, cap, mat, legend, at, poke: -9, hover: 0, want: 0 });
    });
    const check = new THREE.Mesh(checkGeometry(0.075, 0.018), this.emerald);
    check.name = 'check';
    check.visible = false;
    this.solids.add(check);
    this.check = check;
  }

  private buildCursor() {
    const group = new THREE.Group();
    group.name = 'pointer';
    const mesh = new THREE.Mesh(pointerGeometry(0.085), createLetterMaterial());
    mesh.name = 'pointer:arrow';
    group.add(mesh);
    this.solids.add(group);
    const rest = this.onScreen(0.27, -0.11, 0.04, new THREE.Vector3());
    const hover = (k: AnswerKey) => k.at.clone().add(vec(0.048, KEY_RISE + KEY_H + 0.03, 0.035));
    const k1 = hover(this.keys[RIGHT]);
    const k2 = hover(this.keys[2]);
    const track = [
      key(T.leave, rest.toArray()),
      key(T.hover, k2.toArray(), [0, 0, 0], inOut, rest.clone().lerp(k2, 0.5).add(vec(0.1, 0.12, 0.12)).toArray()),
      key(T.move, k2.toArray()),
      key(T.pick, k1.toArray(), [0, 0, 0], inOut, k1.clone().lerp(k2, 0.5).add(vec(0, 0.04, 0)).toArray()),
      key(T.fold, k1.toArray()),
      key(T.home, rest.toArray(), [0, 0, 0], inOut, k1.clone().lerp(rest, 0.5).add(vec(0.12, 0.05, 0.1)).toArray()),
    ];
    this.cursor = { group, mesh, track, rest };
  }

  private buildOwl() {
    const mat = createLetterMaterial();
    const root = new THREE.Group();
    root.name = 'owl';
    const body = new THREE.Group();
    root.add(body);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.06, 32, 24), mat);
    torso.name = 'owl:body';
    torso.scale.set(1, 1.12, 0.92);
    torso.position.y = 0.067;
    body.add(torso);
    const wings: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.042, 14), mat);
      tuft.position.set(s * 0.032, 0.128, -0.006);
      tuft.rotation.z = -s * 0.42;
      body.add(tuft);
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.054, 0.096, -0.006);
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.034, 18, 12), mat);
      wing.scale.set(0.34, 1, 0.72);
      wing.position.set(s * 0.006, -0.03, 0);
      pivot.add(wing);
      body.add(pivot);
      wings.push(pivot);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), mat);
      foot.scale.set(1, 0.55, 1.3);
      foot.position.set(s * 0.022, 0.004, 0.032);
      body.add(foot);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.0095, 0.024, 10), mat);
    beak.position.set(0, 0.073, 0.056);
    beak.rotation.x = 2.5;
    body.add(beak);
    const kinds: Eyes[] = ['open', 'down', 'side', 'wide', 'blink', 'happy'];
    const eyeTex = {} as Record<Eyes, THREE.Texture>;
    for (const k of kinds) eyeTex[k] = eyeTexture(k);
    this.textures.push(...Object.values(eyeTex));
    const eyeMat = createLabelMaterial(eyeTex.open, true);
    const eyes: THREE.Mesh[] = [];
    // each eye sits on the body's surface, facing out along it
    const a = 0.06;
    const b = 0.06 * 1.12;
    const c = 0.06 * 0.92;
    for (const s of [-1, 1]) {
      const x = s * 0.027;
      const y = 0.02;
      const z = c * Math.sqrt(Math.max(0, 1 - (x / a) ** 2 - (y / b) ** 2));
      const nrm = vec(x / (a * a), y / (b * b), z / (c * c)).normalize();
      const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.04), eyeMat);
      eye.position.set(x, 0.067 + y, z).addScaledVector(nrm, 0.0025);
      eye.quaternion.setFromUnitVectors(vec(0, 0, 1), nrm);
      eye.renderOrder = 4;
      body.add(eye);
      eyes.push(eye);
    }
    this.solids.add(root);
    const mon = this.node.monitor;
    const top = (mon.userData.top as number) ?? 0.285;
    const perch = vec(-0.3, mon.position.y + top, mon.position.z - 0.016);
    root.position.copy(perch);
    this.owl = { root, body, torso, wings, eyes, eyeMat, eyeTex, perch };
  }

  private buildCards() {
    const [cw, ch] = this.at.cardSize;
    const geo = roundedBlock(cw, ch, 0.006, 0.01, 0.002);
    const make = (tex: THREE.Texture) => {
      const mat = createLetterMaterial();
      const body = new THREE.Mesh(geo, mat);
      const label = createLabelMaterial(tex, true);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.94, ch * 0.88), label);
      plane.position.z = 0.0042;
      plane.renderOrder = 4;
      const root = new THREE.Group();
      root.add(body, plane);
      root.visible = false;
      this.solids.add(root);
      return { root, body, label };
    };
    for (let i = 0; i < 4; i++) this.slots.push(make(this.quiz.back.texture));
    const bc = canvasOf(CARD_PX[0], CARD_PX[1]);
    paintCard(penOf(bc, this.fam), 'acceleration', 'a = Δv / Δt', false);
    const bt = textureOf(bc);
    this.textures.push(bt);
    this.bookCard = make(bt);
    this.bookCard.body.name = 'card:book';
    const qc = canvasOf(512, 384);
    const qp = penOf(qc, this.fam);
    qp.txt('?', 256, 300, qp.font(800, 300), 1, 'center');
    const qt = textureOf(qc);
    this.textures.push(qt);
    const mat = createLetterMaterial();
    const body = new THREE.Mesh(roundedBlock(0.1, 0.075, 0.006, 0.01, 0.002), mat);
    const label = createLabelMaterial(qt, true);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.0675), label);
    plane.position.z = 0.0042;
    plane.renderOrder = 4;
    const root = new THREE.Group();
    root.add(body, plane);
    root.visible = false;
    this.solids.add(root);
    this.noteCard = { root, body, label };
  }

  private buildRings() {
    const circle = circlePath();
    for (let i = 0; i < 8; i++) {
      const accent = i >= 5;
      const trail = new DotTrail(56, accent ? 2.4 : 2.0, accent ? 'accent' : 'ink');
      trail.set([circle], 0.12);
      trail.draw = 1;
      trail.fade = 0;
      this.solids.add(trail.points);
      this.rings.push({ trail, accent, t: -9, p: new THREE.Vector3(), r: 0.1, dur: 0.5, face: false });
    }
  }

  // -------------------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? T.still : 0;
    if (mode === 'still') {
      this.round = 0;
      this.cards = 2;
    }
    this.prev = this.seq - 1e-3;
    this.landT = -9;
    for (const r of this.rings) r.t = -9;
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.tech.hover(o && this.tech.owns(o) ? o : null);
    for (const k of this.keys) k.want = o === k.cap ? 1 : 0;
  }

  pick(o: THREE.Object3D) {
    if (this.tech.owns(o)) {
      this.tech.poke(o);
      return;
    }
    const n = this.node;
    const now = this.clock;
    if (o === this.owl.torso) this.poke.owl = now;
    else if (o === n.timer) this.poke.timer = now;
    else if (o === n.cardbox) this.poke.box = now;
    else if (o === n.monitor) this.poke.monitor = now;
    else if (o === n.mouse) this.poke.mouse = now;
    else if (o === this.cursor.mesh) {
      this.poke.cursor = now;
      this.ring(true, this.tip, 0.05, true);
    } else if (o === n.notes) {
      if (now - this.poke.notes > 2.6) this.poke.notes = now;
    } else if (o === n.book_L || o === n.book_R || o === this.pages.L.mesh || o === this.pages.R.mesh) {
      if (this.bookK > 0.95 && now - this.poke.book > 1.9) this.poke.book = now;
    } else {
      const k = this.keys.find((x) => x.cap === o);
      if (k) {
        k.poke = now;
        if (this.keys.indexOf(k) === RIGHT) this.ring(true, V1.copy(k.group.position).add(V2.set(0, KEY_H, 0)), 0.09, false);
      }
    }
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
    this.bookState(t);
    this.flight(t);
    this.quizState(t);
    this.answerKeys(t, dt);
    this.pointer(t);
    this.companion(t, dt);
    this.variations(t);
    this.box();
    this.paint(t, dt);
    this.effects();
  }

  private every(b: Beat) {
    return b.every === undefined || this.round % 4 === b.every;
  }

  private events(a: number, b: number) {
    if (a === b || this.reduced) return;
    for (const e of this.beats) if (e.t > a && e.t <= b && this.every(e)) this.fire(e);
  }

  private fire(e: Beat) {
    switch (e.k) {
      case 'pop':
        this.ring(false, this.owl.perch, 0.09, true, 0.45);
        break;
      case 'click':
        this.ring(true, this.tip, 0.05, true, 0.4);
        break;
      case 'correct': {
        const k = this.keys[RIGHT];
        this.ring(true, V1.copy(k.group.position).add(V2.set(0, KEY_H, 0)), 0.11, false, 0.6);
        break;
      }
      case 'land':
        this.landed();
        break;
      case 'thud':
        this.ring(false, V1.copy(this.at.slot).add(V2.set(0, 0.05, 0)), 0.12, false, 0.5);
        break;
      case 'ring':
        this.ring(false, V1.copy(this.at.timer).add(V2.set(0, 0.02, 0)), 0.12, true, 0.6);
        break;
    }
  }

  /** a card is on its way down into the box: the others make room */
  private landed() {
    this.cards++;
    this.landT = this.clock;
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

  // --- the book --------------------------------------------------------------

  private bookState(t: number) {
    const gather = win(t, T.bookIn, T.open);
    const leave = win(t, T.closed, T.gone);
    this.bookK = t < T.bookIn || t >= T.gone ? 0 : smooth(gather) * (1 - smooth(leave));
    const shut = t < T.open ? 1 : t < T.opened ? 1 - inOut(win(t, T.open, T.opened)) : t < T.close ? 0 : inOut(win(t, T.close, T.closed));
    this.node.book_L.rotation.z = -Math.PI * shut;
    this.node.book_L.visible = this.node.book_R.visible = this.bookK > 0.001;
    const a = this.appear * this.bookK;
    for (const d of this.book) {
      d.material.uniforms.uAppear.value = a;
      d.material.uniforms.uScatter.value = this.bookK < 0.999 ? 0.22 : this.scatter;
      if (d.paper) d.paper.visible = a > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = a > 0.95;
    }
    // the pages lose what has lifted off them; they are printed again while the book is away
    for (const side of ['L', 'R'] as const) {
      let mask = 0;
      if (this.bookK > 0) {
        this.items.forEach((it, i) => {
          if (SIDE[it.name] === side && t >= it.t0) mask |= 1 << i;
        });
      }
      this.printPage(side, mask);
    }
  }

  private printPage(side: 'L' | 'R', mask: number) {
    const pg = this.pages[side];
    if (pg.mask === mask) return;
    pg.mask = mask;
    const c = pg.art.canvas;
    const g = c.getContext('2d')!;
    g.globalAlpha = 1;
    g.drawImage(pg.art.pristine, 0, 0);
    g.fillStyle = '#fff';
    this.items.forEach((it, i) => {
      if (!(mask & (1 << i))) return;
      const [u0, v0, u1, v1] = pg.art.fields[it.name];
      g.fillRect(u0 * c.width, (1 - v1) * c.height, (u1 - u0) * c.width, (v1 - v0) * c.height);
    });
    pg.art.texture.needsUpdate = true;
  }

  /** where an item is at time t (rising off its page, then flying) */
  private itemAt(it: Item, t: number, out: THREE.Vector3) {
    const up = it.t0 + T.rise;
    if (t < up) return out.lerpVectors(it.on, it.up, easeOut(win(t, it.t0, up)));
    return quadratic(it.up, it.via, it.into, inOut(win(t, up, up + T.fly)), out);
  }

  /** the words, the formula and the figure on their way into the screen */
  private flight(t: number) {
    const camQ = this.ctx.camera.quaternion;
    const lk = this.labelK();
    for (const it of this.items) {
      const up = it.t0 + T.rise;
      const end = up + T.fly;
      const on = t >= it.t0 && t < end && this.bookK > 0.5;
      it.mesh.visible = on;
      // its trail draws itself behind it and fades once it is in
      const tau = clamp01((t - it.t0) / (T.rise + T.fly));
      const f = tau * (it.along.length - 1);
      const k0 = Math.floor(f);
      const k1 = Math.min(it.along.length - 1, k0 + 1);
      it.trail.draw = it.along[k0] + (it.along[k1] - it.along[k0]) * (f - k0);
      const after = t - end;
      it.trail.fade = t < it.t0 || this.reduced || this.bookK <= 0.5 ? 0 : (after < 0 ? 0.5 : Math.max(0, 0.5 * (1 - after / 0.6))) * lk;
      if (!on) continue;
      const g = GROW[it.name];
      if (t < up) {
        const u = win(t, it.t0, up);
        it.mesh.position.lerpVectors(it.on, it.up, easeOut(u));
        it.mesh.quaternion.slerpQuaternions(it.flat, camQ, smooth(u));
        it.mesh.scale.setScalar(1 + (g - 1) * easeOut(u));
        it.mat.uniforms.uOnLight.value = 1 - smooth(clamp01(u * 2.5));
        it.mat.uniforms.uOpacity.value = lk;
      } else {
        const u = win(t, up, end);
        const e = inOut(u);
        quadratic(it.up, it.via, it.into, e, it.mesh.position);
        it.mesh.quaternion.copy(camQ);
        it.mesh.scale.setScalar(g * (1 - 0.78 * easeIn(u)));
        it.mat.uniforms.uOnLight.value = 0;
        it.mat.uniforms.uOpacity.value = lk * (1 - smooth(win(u, 0.82, 1)));
      }
    }
  }

  // --- the quiz ----------------------------------------------------------------

  private quizState(t: number) {
    const q = this.quiz;
    const on = t >= T.pop && t < T.dropped;
    q.root.visible = on;
    this.dropping = within(t, T.over, T.dropped);
    if (!on) return;
    const fold = inOut(win(t, T.fold, T.folded));
    q.hinge.rotation.x = Math.PI * fold;
    q.back.plane.visible = t >= T.fold;
    // once it has turned over, the top half's back is the face we see
    (q.topMat.uniforms.uFaceAxis.value as THREE.Vector3).set(0, 0, fold > 0.5 ? -1 : 1);
    if (t < T.folded) {
      sampleTrack(q.track, t, q.root.position, q.root.quaternion);
      // a somersault over the monitor, and a bounce on landing
      if (t >= T.leap && t < T.landed) q.root.quaternion.multiply(Q1.setFromAxisAngle(XA, Math.PI * 2 * inOut(win(t, T.leap, T.landed))));
      const s = t - T.landed;
      if (s > 0 && s < 0.6) q.root.position.y += -Math.exp(-s * 9) * Math.sin(s * 22) * 0.02;
      // a little shiver when it first appears
      const p = t - T.pop;
      if (p < 0.5) q.root.rotation.z += Math.sin(p * 40) * 0.03 * (1 - p / 0.5);
      q.root.scale.setScalar(1);
    } else {
      // the finished card: placed by its own centre, which is below and in front of the fold
      sampleTrack(q.fly, t, V1, q.root.quaternion);
      const k = 1 - (1 - this.at.cardSize[0] / QW) * smooth(win(t, T.folded, T.shrink + 0.2));
      q.root.scale.setScalar(k);
      V2.set(0, -QH / 4, QD).multiplyScalar(k).applyQuaternion(q.root.quaternion);
      q.root.position.copy(V1).sub(V2);
    }
  }

  private answerKeys(t: number, dt: number) {
    const camQ = this.ctx.camera.quaternion;
    const hoverAt = (i: number) => (i === 2 ? within(t, T.hover - 0.1, T.move + 0.1) : i === RIGHT ? within(t, T.pick - 0.1, T.click) : false);
    this.keys.forEach((k, i) => {
      const p0 = T.keys + i * 0.15;
      const rise = backOut(win(t, p0, p0 + 0.45), 1.6);
      const down = i === RIGHT ? smooth(win(t, T.fold + 0.25, T.fold + 0.65)) : smooth(win(t, T.sink, T.sink + 0.35));
      const up = t < T.dropped ? rise * (1 - down) : 0;
      k.hover += (k.want - k.hover) * Math.min(1, dt * 10);
      const auto = hoverAt(i) ? 1 : 0;
      const lift = 0.012 * Math.max(auto, k.hover);
      const pk = (this.clock - k.poke) / 0.22;
      const press = pk >= 0 && pk < 1 ? Math.sin(Math.PI * pk) : 0;
      const click = i === RIGHT ? Math.sin(Math.PI * win(t, T.click, T.click + 0.16)) : 0;
      const y = -KEY_H - 0.006 + (KEY_H + 0.006 + KEY_RISE) * up + lift * up - 0.022 * Math.max(press, click) * up;
      k.group.visible = up > 0.001;
      k.group.position.copy(k.at).add(V1.set(0, y, 0));
      // they tip toward the viewer as they come up
      k.group.rotation.set(0.5 * smooth(clamp01(up)), 0, 0);
      k.group.scale.setScalar(0.6 + 0.4 * clamp01(up));
      const right = i === RIGHT && t >= T.green && t < T.dropped;
      // a wrong key shakes when the visitor presses it
      if (i !== RIGHT && press > 0) k.group.rotation.z = Math.sin(pk * Math.PI * 6) * 0.08;
      else k.group.rotation.z = 0;
      k.cap.material = right ? this.emerald : k.mat;
      k.mat.uniforms.uTint.value = Math.max(k.hover * 0.15, i === RIGHT ? press * 0.6 : 0);
      k.legend.uniforms.uHover.value = 0;
      k.legend.uniforms.uOpacity.value = this.labelK();
    });
    // the check pops above the right answer, faces the viewer, and goes as the window folds
    const kr = this.keys[RIGHT];
    const pop = backOut(win(t, T.green + 0.04, T.green + 0.4), 2.2);
    const gone = smooth(win(t, T.fold, T.fold + 0.3));
    const s = pop * (1 - gone);
    this.check.visible = s > 0.002 && t < T.dropped;
    if (this.check.visible) {
      this.check.position.copy(kr.group.position).add(V1.set(0.0, KEY_H + 0.075 + Math.sin(this.clock * 3) * 0.006, 0.03));
      this.check.quaternion.copy(camQ);
      this.check.scale.setScalar(s);
    }
  }

  private pointer(t: number) {
    const c = this.cursor;
    sampleTrack(c.track, t, this.tip, Q1);
    // a little drift while it waits on the screen
    const rest = clamp01(1 - this.tip.distanceTo(c.rest) / 0.04);
    const wig = (this.clock - this.poke.mouse) / 0.9;
    const w = wig >= 0 && wig < 1 ? Math.sin(Math.PI * wig) : 0;
    V1.set(Math.sin(this.clock * 0.8) * 0.012 * rest + Math.cos(wig * Math.PI * 4) * 0.03 * w, Math.sin(this.clock * 1.1 + 1) * 0.008 * rest + Math.sin(wig * Math.PI * 4) * 0.03 * w, 0);
    c.group.position.copy(this.tip).add(V1);
    c.group.quaternion.copy(this.ctx.camera.quaternion);
    c.group.rotateZ(0.1);
    const click = Math.sin(Math.PI * win(t, T.click, T.click + 0.16));
    const pk = (this.clock - this.poke.cursor) / 0.25;
    const dip = Math.max(click, pk >= 0 && pk < 1 ? Math.sin(Math.PI * pk) : 0);
    c.group.scale.setScalar(1 - 0.16 * dip);
    // the mouse on the desk follows the pointer, a little
    const m = this.node.mouse;
    const dx = c.group.position.x - c.rest.x;
    const dy = c.group.position.y - c.rest.y;
    m.position.set(this.at.mouse.x + dx * 0.16, this.at.mouse.y, this.at.mouse.z - dy * 0.1);
    m.scale.set(1, 1 - 0.06 * dip, 1);
  }

  // --- the owl -------------------------------------------------------------------

  private companion(t: number, dt: number) {
    const o = this.owl;
    const r = this.round % 4;
    const now = this.clock;
    const pk = (now - this.poke.owl) / 0.9;
    const poked = pk >= 0 && pk < 1;
    const ringing = r === 0 && within(t, TR.ring, TR.end);
    const dozing = r === 3 && within(t, T.vary + 0.5, T.len - 0.6);
    // hops: startled by the quiz, happy at the answer, at the timer, and when clicked
    const hop = (a: number, len: number, h: number) => {
      const u = (t - a) / len;
      return u >= 0 && u < 1 ? Math.sin(Math.PI * u) * h : 0;
    };
    let y = hop(T.pop + 0.05, 0.42, 0.07) + hop(T.green + 0.1, 0.4, 0.05) + hop(T.green + 0.55, 0.36, 0.035);
    if (r === 0) y += hop(TR.ring + 0.05, 0.36, 0.05);
    if (poked) y += Math.sin(Math.PI * pk) * 0.06;
    if (this.reduced) y = 0;
    o.root.position.copy(o.perch).add(V1.set(0, y, 0));
    // where it looks
    let eyes: Eyes = 'open';
    let yaw = 0;
    let lean = 0;
    if (within(t, T.bookIn + 0.4, T.lift0 + 2.6)) {
      eyes = 'down';
      lean = 0.22;
    }
    if (within(t, T.pop, T.pop + 0.6)) eyes = 'wide';
    else if (within(t, T.leap, T.green)) {
      eyes = 'side';
      yaw = 0.55;
      lean = 0.15;
    } else if (within(t, T.green, T.green + 1.3)) eyes = 'happy';
    if (ringing && t < TR.ring + 0.7) eyes = 'wide';
    if (dozing) eyes = 'blink';
    if (poked) eyes = 'happy';
    // a blink now and then
    if (eyes === 'open' && now % 3.7 < 0.13) eyes = 'blink';
    if (this.reduced) eyes = 'happy';
    o.eyeMat.uniforms.uMap.value = o.eyeTex[eyes];
    o.eyeMat.uniforms.uOpacity.value = this.labelK();
    const ease = 1 - Math.exp(-dt * 6);
    o.body.rotation.y += (yaw - o.body.rotation.y) * ease;
    o.body.rotation.x += (lean - o.body.rotation.x) * ease;
    if (this.reduced) o.body.rotation.set(0.1, 0.3, 0);
    // breathing; slower and deeper asleep
    o.body.scale.set(1, 1 + Math.sin(now * (dozing ? 1.4 : 2.6)) * (dozing ? 0.03 : 0.012), 1);
    // wings flap when happy or startled
    const flap = within(t, T.green, T.green + 1.0) || within(t, T.pop, T.pop + 0.45) || poked || (ringing && t < TR.ring + 0.5);
    const f = flap && !this.reduced ? 0.6 + Math.sin(now * 28) * 0.45 : 0.05;
    const wk = 1 - Math.exp(-dt * 25);
    o.wings.forEach((w, i) => {
      const s = i === 0 ? -1 : 1;
      w.rotation.z += (s * f - w.rotation.z) * (dt === 0 ? 1 : wk);
    });
  }

  // --- the card box ----------------------------------------------------------------

  private box() {
    const shift = easeOut(clamp01((this.clock - this.landT) / 0.32));
    const n = Math.min(3, this.cards);
    const riffle = (this.clock - this.poke.box) / 0.9;
    this.slots.forEach((c, i) => {
      // the fourth only shows while it slides back into the pack
      const show = (i < n && !(i === 0 && this.dropping)) || (i === 3 && this.cards > 3 && shift < 1);
      c.root.visible = show;
      if (!show) return;
      const back = i - (1 - shift);
      c.root.position.copy(this.at.slot).addScaledVector(this.at.slotStep, Math.max(0, back));
      if (i === 3) c.root.position.y -= 0.05 * shift;
      c.root.quaternion.copy(this.at.slotQ);
      const rr = riffle * 3 - i * 0.5;
      if (rr > 0 && rr < 1) c.root.position.y += Math.sin(Math.PI * rr) * 0.04;
      c.label.uniforms.uOpacity.value = this.labelK();
    });
  }

  // --- the variations --------------------------------------------------------------

  private variations(t: number) {
    const r = this.round % 4;
    const now = this.clock;
    // a flashcard jumps out of the book (every fourth loop, or when the book is clicked)
    const pb = now - this.poke.book;
    let u = -1;
    if (pb >= 0 && pb < BC.dropped - BC.jump) u = pb;
    else if (r === 3 && !this.reduced) u = t - BC.jump;
    this.flyCard(this.bookCard, u, this.at.bookR, BC.dropped - BC.jump);
    const down = BC.over - BC.jump;
    if (this.bookCardU < down && u >= down && u < BC.dropped - BC.jump) this.landed();
    if (this.bookCardU >= 0 && this.bookCardU < BC.dropped - BC.jump && (u >= BC.dropped - BC.jump || u < 0)) {
      this.ring(false, V1.copy(this.at.slot).add(V2.set(0, 0.05, 0)), 0.12, false, 0.5);
    }
    this.bookCardU = u;
    if (u >= down && u < BC.dropped - BC.jump) this.dropping = true;
    // a question slides out of the notes and goes into the screen
    const pn = now - this.poke.notes;
    let v = -1;
    if (pn >= 0 && pn < NQ.in - NQ.out) v = pn;
    else if (r === 2 && !this.reduced) v = t - NQ.out;
    this.question(v);
    // the timer: running down in real time; once in a while it runs out and rings
    const tm = this.display;
    let left = 1500 - ((now - this.timerStart) % 1500);
    let blink = false;
    let shake = 0;
    if (r === 0 && !this.reduced && within(t, TR.ff, TR.end)) {
      if (t < TR.ring) left *= 1 - easeIn(win(t, TR.ff, TR.ring));
      else {
        left = 0;
        blink = (t - TR.ring) % 0.4 < 0.2;
        shake = 1 - win(t, TR.end - 0.3, TR.end);
      }
    } else if (r === 0 && t >= TR.end && this.timerRound !== this.round) {
      // it starts again
      this.timerStart = now;
      this.timerRound = this.round;
    }
    const pt = (now - this.poke.timer) / 1.2;
    if (pt >= 0 && pt < 1) {
      shake = Math.max(shake, 1 - pt);
      blink = blink || pt % 0.33 < 0.17;
      if (Math.floor(pt * 4) !== Math.floor((pt - 1 / 60 / 1.2) * 4)) this.ring(false, V1.copy(this.at.timer).add(V2.set(0, 0.02, 0)), 0.1, true, 0.5);
    }
    if (this.reduced) left = 1500;
    const mm = Math.floor(left / 60);
    const ss = Math.floor(left % 60);
    const digits = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    this.timerDigits = digits;
    const keyStr = `${digits}${blink ? '_' : ''}`;
    if (keyStr !== tm.key) {
      tm.key = keyStr;
      const { g, txt, font } = tm.pen;
      g.clearRect(0, 0, tm.canvas.width, tm.canvas.height);
      if (!blink) txt(digits, 128, 80, font(600, 76, true), 1, 'center');
      tm.texture.needsUpdate = true;
    }
    tm.mat.uniforms.uOpacity.value = this.labelK();
    const tn = this.node.timer;
    tn.rotation.z = shake > 0 ? Math.sin(now * 46) * 0.05 * shake : 0;
    tn.position.y = shake > 0 ? Math.abs(Math.sin(now * 23)) * 0.01 * shake : 0;
  }

  /** a finished card flying from somewhere into the box */
  private flyCard(c: Card, u: number, from: THREE.Vector3, len: number) {
    const on = u >= 0 && u < len;
    c.root.visible = on;
    if (!on) return;
    const camQ = this.ctx.camera.quaternion;
    const jump = BC.top - BC.jump;
    const over = BC.over - BC.jump;
    if (u < jump) {
      const k = u / jump;
      c.root.position.copy(from).add(V1.set(0, 0.2 * easeOut(k), 0.04 * k));
      // from lying in the book to upright, with a flip
      Q1.setFromAxisAngle(XA, -Math.PI / 2);
      c.root.quaternion.slerpQuaternions(Q1, camQ, smooth(k)).multiply(Q2.setFromAxisAngle(XA, Math.PI * 2 * inOut(k)));
      c.root.scale.setScalar(0.5 + 0.5 * easeOut(k));
    } else if (u < over) {
      const k = inOut((u - jump) / (over - jump));
      const a = V1.copy(from).add(V2.set(0, 0.2, 0.04));
      const b = V3.copy(this.at.slot).add(V2.set(0, 0.2, 0));
      const mid = a.clone().lerp(b, 0.5).add(V2.set(0, 0.22, 0.05));
      quadratic(a, mid, b, k, c.root.position);
      c.root.quaternion.slerpQuaternions(camQ, this.at.slotQ, k);
      c.root.scale.setScalar(1);
    } else {
      const k = easeIn(clamp01((u - over) / (len - over)));
      c.root.position.copy(this.at.slot).add(V1.set(0, 0.2 * (1 - k), 0));
      c.root.quaternion.copy(this.at.slotQ);
      c.root.scale.setScalar(1);
    }
    c.label.uniforms.uOpacity.value = this.labelK();
  }

  /** a question card out of the notes, into the screen */
  private question(u: number) {
    const c = this.noteCard;
    const len = NQ.in - NQ.out;
    const on = u >= 0 && u < len;
    c.root.visible = on;
    if (!on) return;
    const camQ = this.ctx.camera.quaternion;
    const a = this.at.notes;
    const slide = NQ.up - NQ.out;
    const rise = NQ.fly - NQ.out;
    if (u < slide) {
      const k = easeOut(u / slide);
      c.root.position.copy(a).add(V1.set(0.04 + 0.08 * k, 0.004, 0.02 + 0.03 * k));
      c.root.quaternion.setFromAxisAngle(XA, -Math.PI / 2);
      c.root.scale.setScalar(1);
    } else if (u < rise) {
      const k = (u - slide) / (rise - slide);
      c.root.position.copy(a).add(V1.set(0.12, 0.004 + 0.2 * easeOut(k), 0.05));
      Q1.setFromAxisAngle(XA, -Math.PI / 2);
      c.root.quaternion.slerpQuaternions(Q1, camQ, smooth(k)).multiply(Q2.setFromAxisAngle(UP, Math.PI * 2 * inOut(k)));
      c.root.scale.setScalar(1 + 0.4 * easeOut(k));
    } else {
      const k = inOut((u - rise) / (len - rise));
      const from = V1.copy(a).add(V2.set(0.12, 0.204, 0.05));
      const to = this.onScreen(-0.1, -0.02, 0.02, V3);
      const mid = from.clone().lerp(to, 0.5).add(V2.set(0, 0.2, 0.15));
      quadratic(from, mid, to, k, c.root.position);
      c.root.quaternion.copy(camQ);
      c.root.scale.setScalar(1.4 * (1 - 0.75 * easeIn(k)));
    }
    c.label.uniforms.uOpacity.value = this.labelK() * (u > len - 0.15 ? (len - u) / 0.15 : 1);
  }

  // --- the screen ------------------------------------------------------------------

  private paint(t: number, dt: number) {
    const r = this.round % 4;
    const now = this.clock;
    const got = this.items.filter((it) => t >= it.t0 + T.rise + T.fly).length;
    const reading = within(t, T.lift0 + 0.15, T.desk) && !this.reduced;
    const planning = r === 1 && within(t, T.vary + 0.2, T.len - 0.3) && !this.reduced;
    const view: ScreenState['view'] = reading ? 'import' : planning ? 'plan' : 'desk';
    const phase = t >= T.ready ? 2 : t >= T.think ? 1 : 0;
    const rows = planning ? Math.min(5, (t - (T.vary + 0.4)) / 0.42) : 0;
    let toast = 0;
    if ((r === 2 && within(t, NQ.in - 0.1, NQ.toast)) || within(now - this.poke.notes, NQ.in - NQ.out - 0.1, NQ.in - NQ.out + 2)) toast = 1;
    else if (within(now - this.poke.monitor, 0, 2.4)) toast = 2;
    const state: ScreenState = {
      view,
      got,
      phase,
      spin: phase === 1 ? Math.floor(now * 10) * 0.6 : 0,
      rows,
      toast,
      now: within(t, T.pop, T.dropped),
      timer: this.timerDigits,
    };
    const k = `${view}|${got}|${phase}|${state.spin.toFixed(1)}|${rows.toFixed(2)}|${toast}|${state.now}|${state.timer}`;
    const sc = this.screen;
    sc.since += dt;
    if (k !== sc.key && (sc.since > 0.045 || !this.playing)) {
      sc.key = k;
      sc.since = 0;
      paintScreen(sc.pen, state);
      sc.texture.needsUpdate = true;
    }
    sc.mat.uniforms.uOpacity.value = this.labelK();
    // the quiz window's faces
    const q = this.quiz;
    const shown = Math.round(QUESTION.length * win(t, T.type0, T.type1));
    const caret = t < T.type1 + 0.4 && t >= T.type0 && now % 0.5 < 0.3;
    const tk = `${shown}|${caret}`;
    if (q.root.visible && tk !== q.top.key) {
      q.top.key = tk;
      paintQuizTop(q.top.pen, shown, caret);
      q.top.texture.needsUpdate = true;
    }
    const done = t >= T.green;
    const xp = 0.55 + 0.2 * easeOut(win(t, T.green + 0.2, T.green + 0.9));
    const bk = `${done}|${done ? xp.toFixed(2) : ''}`;
    if (q.root.visible && bk !== q.bottom.key) {
      q.bottom.key = bk;
      paintQuizBottom(q.bottom.pen, done, xp);
      q.bottom.texture.needsUpdate = true;
    }
    const lk = this.labelK();
    q.top.mat.uniforms.uOpacity.value = lk;
    q.bottom.mat.uniforms.uOpacity.value = lk;
    q.back.mat.uniforms.uOpacity.value = lk;
    // the answer, in emerald
    q.bottom.mat.uniforms.uHover.value = done ? 1 : 0;
  }

  private effects() {
    const mk = this.labelK();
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
      if (this.book.includes(d)) continue;
      d.material.uniforms.uAppear.value = appear;
      d.material.uniforms.uScatter.value = scatter;
      if (d.paper) d.paper.visible = appear > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = appear > 0.95;
    }
    this.bookState(this.seq);
    this.tech.setPresence(appear);
    this.solids.visible = appear > 0.75;
    const lk = this.labelK();
    this.screen.mat.uniforms.uOpacity.value = lk;
    this.display.mat.uniforms.uOpacity.value = lk;
    this.owl.eyeMat.uniforms.uOpacity.value = lk;
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const at = (x: number) => WX + x * WS;
    const z = (v: number) => WZ + v * WS;
    const n = this.node;
    sh[0].set(at(0), z(n.monitor.position.z - 0.1), 0.24 * WS, 0.42 * strength);
    sh[1].set(at(0), z(n.keyboard.position.z), 0.36 * WS, 0.32 * strength);
    sh[2].set(at(-0.78), z(-0.24), 0.24 * WS, 0.36 * strength);
    sh[3].set(at(0.74), z(-0.18), 0.22 * WS, 0.34 * strength);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    for (const k of this.keys) k.mat.dispose();
    for (const t of this.textures) t.dispose();
    this.pages.L.art.texture.dispose();
    this.pages.R.art.texture.dispose();
    this.tech.dispose();
  }
}
