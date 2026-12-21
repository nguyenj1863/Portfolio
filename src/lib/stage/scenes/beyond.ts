import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { PLINTH_SHADOWS } from '../type';
import { DotTrail } from '../annotate';
import { clamp01, inOut, lerp, smooth, win } from './motion';
import { canvasOf, penOf, textureOf, type Pen } from './canvas';
import { createLabelMaterial, fontFamilies, type LabelMaterial } from '../label';
import { peekMusic } from '../../useNowPlaying';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Beyond coding: a still life of what John does off the clock, as he puts it
 * himself: sketching, flipping through records, too many playlists and
 * matcha. Four things float over the plinth, each in its own time, and turn a
 * little toward the pointer.
 *
 * A record slides out of its sleeve and turns. The sleeve carries one of his
 * favourite albums (the list his old site kept), its cover printed in dots of
 * its own colours, and turns over to the next at the end of each round; a
 * click turns it now. When Last.fm says what he has been listening to, that
 * record comes up next. The headphones keep the beat while the record turns.
 * A pencil sketches one of the other things in the open sketchbook, and the
 * page turns for the next. A bamboo whisk whisks the matcha until it foams.
 *
 * Nothing makes a sound. The motion is a function of the round's time; the
 * covers, the page turns and the clicks are events on top of it.
 */

const URL = '/models/stage/beyond.glb';
const ALBUMS = '/data/albums.json';
/** covers the browser may print in dots must come with CORS headers: Wikimedia's do (so do Last.fm's) */
const SAFE_COVERS = /^https:\/\/upload\.wikimedia\.org\//;
/** never on the sleeve: a cover of drawn band characters */
const SKIP = /gorillaz/i;
/** Last.fm's grey star, sent for a track without art */
const NO_ART = '2a96cbd8b46e442fc41c2b86b821562f';

const POSE_WIDE: CameraPose = { target: [0.08, 0.62, -0.1], az: 0, el: 16, fov: 26, fit: [3.15, 2.78], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.06, 0.74, -0.02], az: 0, el: 18, fov: 32, fit: [2.4, 2.85], frac: [0.98, 0.42], shift: [0, 0.4] };

/** the round (seconds) */
const T = {
  len: 24,
  // the record slides out, turns, and goes back in before the sleeve turns over
  out: 0.6,
  outed: 1.9,
  back: 16.8,
  backed: 17.9,
  flip: 18.3,
  // the pencil sketches
  draw: 2.2,
  drawn: 12.8,
  // the whisk
  dip: 4.0,
  whisk: 4.9,
  whisked: 10.6,
  lift: 11.5,
  // the foam settles and the page turns
  settle: 19.4,
  turn: 20.4,
  again: 6.4,
  still: 14.2,
};
/** the sleeve's turn and a page's turn (seconds) */
const FLIP = 1.3;
const TURN = 1.4;
/** how far the record comes out of its sleeve */
const SLIDE = 0.33;
/** radians a second; 33⅓ rpm while Last.fm says the record is playing */
const SPIN = 2.2;
const SPIN_LIVE = (100 / 3 / 60) * Math.PI * 2;

type Obj = 'records' | 'phones' | 'book' | 'tea';
const OBJS: Obj[] = ['records', 'phones', 'book', 'tea'];
interface Spot {
  at: [number, number, number];
  rot: [number, number, number];
  scale: number;
}
const WIDE: Record<Obj, Spot> = {
  records: { at: [-0.44, 1.3, -0.52], rot: [0, 0.18, 0], scale: 1.5 },
  phones: { at: [0.98, 1.36, -0.42], rot: [0.14, -0.5, 0.1], scale: 1.7 },
  book: { at: [-0.64, 0.42, 0.38], rot: [0.64, 0.26, -0.03], scale: 1.72 },
  tea: { at: [0.62, 0.26, 0.48], rot: [0.08, 0.3, 0], scale: 2.1 },
};
const COMPACT: Record<Obj, Spot> = {
  records: { at: [-0.3, 1.36, -0.5], rot: [0, 0.18, 0], scale: 1.14 },
  phones: { at: [0.6, 1.66, -0.4], rot: [0.14, -0.5, 0.1], scale: 1.28 },
  book: { at: [-0.44, 0.42, 0.36], rot: [0.64, 0.26, -0.03], scale: 1.34 },
  tea: { at: [0.54, 0.3, 0.48], rot: [0.08, 0.3, 0], scale: 1.62 },
};
/** each floats in its own time: bob and sway cycles a round (whole numbers, so the round loops), a phase,
 * and how far it turns toward the pointer (yaw, pitch) */
const FLOAT: Record<Obj, { bob: number; sway: number; ph: number; yaw: number; pitch: number }> = {
  records: { bob: 3, sway: 2, ph: 0.0, yaw: 0.2, pitch: 0.08 },
  phones: { bob: 4, sway: 3, ph: 1.9, yaw: 0.34, pitch: 0.16 },
  book: { bob: 2, sway: 1, ph: 3.7, yaw: 0.12, pitch: 0.06 },
  tea: { bob: 3, sway: 2, ph: 5.1, yaw: 0.22, pitch: 0.1 },
};

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const ZERO2 = new THREE.Vector2();
const Q1 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------
// sketches: line drawings in page units (u across, v down the page, both in page widths)
// ---------------------------------------------------------------------------

type P2 = [number, number];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** a smooth line through the points (Catmull-Rom), a point every `step` */
function curve(pts: P2[], step = 0.008): P2[] {
  const n = pts.length;
  if (n < 2) return pts.slice();
  const ext: P2[] = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]]];
  const out: P2[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [p0, p1, p2, p3] = [ext[i], ext[i + 1], ext[i + 2], ext[i + 3]];
    const k = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, e: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, step = 0.008): P2[] {
  const k = Math.max(6, Math.ceil((Math.abs(a1 - a0) * Math.max(rx, ry)) / step));
  const out: P2[] = [];
  for (let i = 0; i <= k; i++) {
    const a = a0 + ((a1 - a0) * i) / k;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

/** a hand's waver along a stroke, and a little overshoot at its ends */
function hand(s: P2[], r: () => number, amp = 0.0032): P2[] {
  if (s.length < 2) return s;
  const ph1 = r() * 6.28;
  const ph2 = r() * 6.28;
  const f1 = 9 + r() * 6;
  const f2 = 23 + r() * 9;
  const out: P2[] = [];
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    if (i) run += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    const a = s[Math.max(0, i - 1)];
    const b = s[Math.min(s.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = amp * (0.65 * Math.sin(run * f1 + ph1) + 0.35 * Math.sin(run * f2 + ph2));
    out.push([s[i][0] - ((b[1] - a[1]) / l) * w, s[i][1] + ((b[0] - a[0]) / l) * w]);
  }
  const ext = (p: P2, q: P2, d: number): P2 => {
    const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    return [p[0] + ((p[0] - q[0]) / l) * d, p[1] + ((p[1] - q[1]) / l) * d];
  };
  out.unshift(ext(out[0], out[1], 0.004 + 0.006 * r()));
  out.push(ext(out[out.length - 1], out[out.length - 2], 0.004 + 0.008 * r()));
  return out;
}

const line = (a: P2, b: P2): P2[] => curve([a, b]);
function rrect(cx: number, cy: number, w: number, h: number, rad: number): P2[] {
  const x0 = cx - w / 2 + rad;
  const x1 = cx + w / 2 - rad;
  const y0 = cy - h / 2 + rad;
  const y1 = cy + h / 2 - rad;
  return [
    ...ellipse(x0, y0, rad, rad, Math.PI, Math.PI * 1.5),
    ...ellipse(x1, y0, rad, rad, Math.PI * 1.5, Math.PI * 2),
    ...ellipse(x1, y1, rad, rad, 0, Math.PI * 0.5),
    ...ellipse(x0, y1, rad, rad, Math.PI * 0.5, Math.PI),
    [x0 - rad, y0],
  ];
}

/** the tea bowl's outside, from the rim to the foot (r, height), as Blender lathes it */
const BOWL_OUT: P2[] = [[0.123, 0.117], [0.128, 0.112], [0.126, 0.095], [0.118, 0.07], [0.1, 0.045], [0.076, 0.026], [0.061, 0.019], [0.065, 0.012], [0.062, 0]];
function bowlR(z: number) {
  for (let i = 1; i < BOWL_OUT.length; i++) {
    const [r0, z0] = BOWL_OUT[i - 1];
    const [r1, z1] = BOWL_OUT[i];
    if (z <= z0 && z >= z1) return lerp(r0, r1, (z0 - z) / (z0 - z1 || 1));
  }
  return 0.1;
}

function sketchTea(): P2[][] {
  const cx = 0.39;
  const rim = 0.7;
  const k = 0.27 / 0.128;
  const V = (z: number) => rim + (0.117 - z) * k;
  const side = (sg: number) => BOWL_OUT.map(([r, z]) => [cx + sg * r * k, V(z)] as P2);
  const out: P2[][] = [];
  out.push(ellipse(cx, rim, 0.123 * k, 0.058, Math.PI, Math.PI * 3.04));
  out.push(curve([...side(-1), ...side(1).reverse()]));
  out.push(ellipse(cx, rim + 0.034, 0.104 * k, 0.04, 0.14 * Math.PI, 0.86 * Math.PI));
  // it is hot
  for (const [x, h] of [[-0.07, 0.2], [0.03, 0.26], [0.12, 0.18]] as P2[]) {
    out.push(curve([[cx + x, rim - 0.05], [cx + x + 0.03, rim - 0.05 - h * 0.35], [cx + x - 0.02, rim - 0.05 - h * 0.7], [cx + x + 0.015, rim - 0.05 - h]], 0.006));
  }
  // shading down the right of the bowl
  for (let i = 0; i < 7; i++) {
    const z = 0.098 - i * 0.0115;
    const ro = bowlR(z) * k;
    out.push(line([cx + ro * 0.6, V(z) + 0.02], [cx + ro * 0.93, V(z) - 0.026]));
  }
  // the whisk standing beside it
  const wx = 0.83;
  const top = 0.42;
  const neck = 0.66;
  const foot = V(0) - 0.004;
  out.push(curve([[wx - 0.03, neck], [wx - 0.028, top], [wx + 0.028, top], [wx + 0.03, neck]], 0.006));
  out.push(curve([[wx - 0.03, neck], [wx - 0.068, neck + 0.09], [wx - 0.074, neck + 0.17], [wx - 0.048, foot - 0.03], [wx, foot], [wx + 0.048, foot - 0.03], [wx + 0.074, neck + 0.17], [wx + 0.068, neck + 0.09], [wx + 0.03, neck]]));
  for (const d of [-1, 0, 1]) out.push(curve([[wx + d * 0.012, neck + 0.01], [wx + d * 0.034, neck + 0.13], [wx + d * 0.022, foot - 0.012]]));
  out.push(line([wx - 0.028, top + 0.075], [wx + 0.028, top + 0.072]));
  // the table
  out.push(line([0.04, foot + 0.018], [0.62, foot + 0.014]));
  out.push(line([0.68, foot + 0.014], [0.95, foot + 0.016]));
  return out;
}

function sketchPhones(): P2[][] {
  const cy = 0.9;
  const out: P2[][] = [];
  out.push(ellipse(0.5, cy - 0.07, 0.335, 0.45, Math.PI * 1.02, Math.PI * 1.98));
  out.push(ellipse(0.5, cy - 0.07, 0.29, 0.39, Math.PI * 1.06, Math.PI * 1.94));
  for (const cx of [0.17, 0.83]) out.push(rrect(cx, cy, 0.13, 0.29, 0.055));
  for (const sg of [-1, 1]) {
    const cx = 0.5 + sg * 0.33;
    out.push(curve([[cx - sg * 0.065, cy - 0.12], [cx - sg * 0.095, cy], [cx - sg * 0.065, cy + 0.12]]));
  }
  // shading on the right cup and under the band
  for (let i = 0; i < 6; i++) out.push(line([0.79 + i * 0.012, cy + 0.11], [0.81 + i * 0.012, cy - 0.04]));
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (1.3 + i * 0.1);
    out.push(line([0.5 + 0.29 * Math.cos(a), cy - 0.07 + 0.39 * Math.sin(a)], [0.5 + 0.31 * Math.cos(a + 0.05), cy - 0.07 + 0.42 * Math.sin(a + 0.05)]));
  }
  return out;
}

function sketchRecord(): P2[][] {
  const out: P2[][] = [];
  const x0 = 0.07;
  const y0 = 0.5;
  const s = 0.5;
  const cx = x0 + s;
  const cy = y0 + s / 2;
  out.push(line([x0, y0], [x0 + s, y0]));
  out.push(line([x0 + s, y0], [x0 + s, y0 + s]));
  out.push(line([x0 + s, y0 + s], [x0, y0 + s]));
  out.push(line([x0, y0 + s], [x0, y0]));
  out.push(ellipse(cx, cy, 0.24, 0.24, -Math.PI / 2 + 0.06, Math.PI / 2 - 0.06));
  out.push(ellipse(cx, cy, 0.19, 0.19, -1.25, 1.25));
  out.push(ellipse(cx, cy, 0.145, 0.145, -1.15, 1.15));
  out.push(ellipse(cx, cy, 0.075, 0.075, -Math.PI / 2 + 0.1, Math.PI / 2 - 0.1));
  // the sleeve's own picture: a sun over a line, shaded
  out.push(ellipse(x0 + 0.21, y0 + 0.22, 0.1, 0.1, -Math.PI / 2, Math.PI * 1.52));
  out.push(line([x0 + 0.05, y0 + 0.38], [x0 + 0.42, y0 + 0.38]));
  for (let i = 0; i < 5; i++) out.push(line([x0 + 0.2 + i * 0.022, y0 + 0.3], [x0 + 0.24 + i * 0.022, y0 + 0.19]));
  return out;
}

/** a sketch laid out in time: strokes at drawing speed, the pencil lifted between them */
interface Sketch {
  strokes: P2[][];
  /** cumulative length along each stroke */
  cum: number[][];
  segs: { a: number; b: number; i: number; draw: boolean; len0: number }[];
  total: number;
  dur: number;
}

/** the page's height in page widths (its drawing area is 0.22 by 0.32) */
const PAGE_H = 0.32 / 0.22;

/** scale a drawing to fill the page (with a margin) and centre it */
function fitted(raw: P2[][]): P2[][] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of raw)
    for (const [u, v] of s) {
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
  const k = Math.min(0.96 / (x1 - x0), (PAGE_H * 0.86) / (y1 - y0));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return raw.map((s) => s.map(([u, v]) => [0.5 + (u - cx) * k, PAGE_H * 0.5 + (v - cy) * k] as P2));
}

function laidOut(raw: P2[][], seed: number): Sketch {
  const r = rng(seed);
  const strokes = fitted(raw).map((s) => hand(s, r));
  const cum = strokes.map((s) => {
    const c = [0];
    for (let i = 1; i < s.length; i++) c.push(c[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
    return c;
  });
  const segs: Sketch['segs'] = [];
  let t = 0;
  let len0 = 0;
  strokes.forEach((s, i) => {
    if (i > 0) {
      const p = strokes[i - 1][strokes[i - 1].length - 1];
      const d = Math.hypot(s[0][0] - p[0], s[0][1] - p[1]);
      const dt = 0.14 + d / 1.1;
      segs.push({ a: t, b: t + dt, i, draw: false, len0 });
      t += dt;
    }
    const L = cum[i][cum[i].length - 1];
    const dt = 0.05 + L / 0.34;
    segs.push({ a: t, b: t + dt, i, draw: true, len0 });
    t += dt;
    len0 += L;
  });
  return { strokes, cum, segs, total: len0, dur: t };
}

/** where the pencil is at progress p (0..1 of the sketch's time): drawn length (0..1), point, lift (0..1) */
function penAt(sk: Sketch, p: number, out: { drawn: number; u: number; v: number; up: number }) {
  const t = clamp01(p) * sk.dur;
  let seg = sk.segs[sk.segs.length - 1];
  for (const s of sk.segs) {
    if (t < s.b) {
      seg = s;
      break;
    }
  }
  const f = clamp01((t - seg.a) / (seg.b - seg.a));
  const st = sk.strokes[seg.i];
  if (seg.draw) {
    const c = sk.cum[seg.i];
    const want = f * c[c.length - 1];
    let j = 1;
    while (j < c.length - 1 && c[j] < want) j++;
    const g = clamp01((want - c[j - 1]) / (c[j] - c[j - 1] || 1));
    out.u = lerp(st[j - 1][0], st[j][0], g);
    out.v = lerp(st[j - 1][1], st[j][1], g);
    out.drawn = (seg.len0 + want) / sk.total;
    out.up = 0;
  } else {
    const prev = sk.strokes[seg.i - 1];
    const a = prev[prev.length - 1];
    const e = smooth(f);
    out.u = lerp(a[0], st[0][0], e);
    out.v = lerp(a[1], st[0][1], e);
    out.drawn = seg.len0 / sk.total;
    out.up = Math.sin(f * Math.PI);
  }
  return out;
}

// ---------------------------------------------------------------------------
// albums
// ---------------------------------------------------------------------------

interface Album {
  title: string;
  artist: string;
  image: string;
  kind: 'fav' | 'now' | 'last';
}

/** "Take Care (Deluxe)" -> "Take Care" */
const tidy = (s: string) => s.replace(/\s*[([][^)\]]*(deluxe|edition|expanded|remaster)[^)\]]*[)\]]?\s*$/i, '').trim();

function loadImage(src: string, ms = 9000): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    const timer = setTimeout(() => reject(new Error('slow')), ms);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('failed'));
    };
    img.src = src;
  });
}

const COVER_PX = 128;

interface Prepared {
  album: Album;
  canvas: HTMLCanvasElement;
  color: THREE.Color;
}

/** the cover drawn square into a small canvas, and the colour the record's label takes from it */
async function prepare(album: Album): Promise<Prepared> {
  const img = await loadImage(album.image);
  const canvas = canvasOf(COVER_PX, COVER_PX);
  const g = canvas.getContext('2d')!;
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, COVER_PX, COVER_PX);
  // reading it back fails for a cover served without CORS: then it cannot go on the sleeve either
  const small = canvasOf(12, 12);
  const sg = small.getContext('2d', { willReadFrequently: true })!;
  sg.drawImage(canvas, 0, 0, 12, 12);
  const px = sg.getImageData(0, 0, 12, 12).data;
  let r = 0;
  let gr = 0;
  let b = 0;
  let w = 0;
  for (let i = 0; i < px.length; i += 4) {
    const R = px[i] / 255;
    const G = px[i + 1] / 255;
    const B = px[i + 2] / 255;
    const mx = Math.max(R, G, B);
    const mn = Math.min(R, G, B);
    // the label takes the cover's strongest colour, not its average grey
    const k = 0.05 + (mx - mn) * mx;
    r += R * k;
    gr += G * k;
    b += B * k;
    w += k;
  }
  const color = new THREE.Color().setRGB(r / w, gr / w, b / w, THREE.SRGBColorSpace);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  color.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.max(0.45, hsl.l));
  return { album, canvas, color };
}

function placeholderCover(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  g.fillStyle = '#8d8b86';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#c9c6bf';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(c.width / 2, c.height / 2, c.width * 0.4, 0, Math.PI * 2);
  g.stroke();
}

const dayOfYear = () => {
  const now = new Date();
  return Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000);
};

// ---------------------------------------------------------------------------

export async function createBeyond(ctx: SceneContext): Promise<StageScene> {
  const s = new BeyondScene(ctx);
  await s.build();
  return s;
}

interface Leaf {
  mesh: THREE.Mesh;
  dots: Dotted;
}

interface Page {
  /** loop: follows the round; next: blank until the next round; catch: drawn quickly after a click */
  mode: 'loop' | 'next' | 'catch';
  born: number;
  round: number;
}

class BeyondScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private node: Record<string, THREE.Mesh> = {};
  private dotted: Record<string, Dotted> = {};
  private g = {} as Record<Obj, THREE.Group>;
  private owner = new Map<THREE.Object3D, Obj>();
  private mats: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private fam = fontFamilies();
  private dead = false;

  // records
  private spin = new THREE.Group();
  private disc = new THREE.Group();
  private coverCanvas = canvasOf(COVER_PX, COVER_PX);
  private coverTex!: THREE.CanvasTexture;
  private caption!: { mesh: THREE.Mesh; pen: Pen; tex: THREE.CanvasTexture; mat: LabelMaterial };
  private favs: Album[] = [];
  private favAt = 0;
  private album: Album | null = null;
  private next: Prepared | null = null;
  private loading = false;
  private liveSeen = '';
  private livePoll = 0;
  private flipAt = -99;
  private flipPoke = -99;
  private flipPending = false;
  private swapped = true;
  private angle = 0;

  // headphones
  private arcs: { trail: DotTrail; side: number; k: number }[] = [];
  private cups: THREE.Vector3[] = [];

  // sketchbook
  private leaves: Leaf[] = [];
  private sheet!: THREE.ShaderMaterial;
  private leafY = 0;
  private turns = 0;
  private turnAt = -99;
  private turnPoke = false;
  private page: Page = { mode: 'loop', born: 0, round: 0 };
  private sketches: Sketch[] = [];
  private trail!: DotTrail;
  private pageBox = [0.052, 0.001, -0.16, 0.22, 0.32];
  private pen = { drawn: 0, u: 0, v: 0, up: 0 };
  private penOn = 0;
  private qRest = new THREE.Quaternion();
  private qDraw = new THREE.Quaternion();

  // tea
  private foam!: DotTrail;
  private teaY = 0.084;
  private whiskPoke = -99;
  private extraFoam = 0;

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private poke: Record<string, number> = {};
  private hot: Record<Obj, number> = { records: 0, phones: 0, book: 0, tea: 0 };
  private hovered: Obj | null = null;
  private ptr = new THREE.Vector2();
  private ptrS = new THREE.Vector2();
  /** the next apply puts everything straight where it belongs (after enter) */
  private snap = true;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  private onMove = (e: PointerEvent) => {
    this.ptr.set((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
  };

  async build() {
    const S = this.ctx.spacing;
    this.group.name = 'scene:beyond';
    try {
      await Promise.all([document.fonts.load(`600 44px ${this.fam.sans}`), document.fonts.load(`500 44px ${this.fam.mono}`)]);
    } catch {
      // fallback fonts still draw
    }
    const [gltf, favs] = await Promise.all([loadGLB(URL), this.loadFavourites()]);
    this.favs = favs;
    this.favAt = favs.length ? dayOfYear() % favs.length : 0;
    const n = meshesOf(gltf.scene);
    const get = (name: string) => {
      const x = n.get(name);
      if (!x) throw new Error(`beyond.glb: no ${name}`);
      this.node[name] = x;
      return x;
    };
    for (const k of OBJS) {
      const g = new THREE.Group();
      g.name = `beyond:${k}`;
      this.g[k] = g;
      this.group.add(g);
    }

    // the cover: a plane over the sleeve's open front, printed in dots from the album art
    const sleeve = get('sleeve');
    const [cz, cw, ch] = (sleeve.userData.cover as number[]) ?? [0.008, 0.612, 0.612];
    placeholderCover(this.coverCanvas);
    this.coverTex = textureOf(this.coverCanvas);
    this.coverTex.colorSpace = THREE.SRGBColorSpace;
    this.coverTex.anisotropy = 1;
    this.textures.push(this.coverTex);
    const cover = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), new THREE.MeshBasicMaterial());
    cover.name = 'cover';
    cover.position.set(0, 0, cz + 0.0004);
    this.node.cover = cover;

    const hp = get('headphones');
    const rec = get('record');
    const lab = get('label');
    const book = get('sketchbook');
    const leaf = get('leaf');
    const pencil = get('pencil');
    const bowl = get('bowl');
    const tea = get('matcha');
    const whisk = get('whisk');
    const leafMeshes = [leaf, leaf.clone(), leaf.clone()];
    leafMeshes.forEach((m, i) => (m.name = `leaf${i}`));

    const spec = (spacing: number, more: Partial<Parameters<typeof dotMesh>[1]> = {}) => ({ spacing, albedo: 0.86, rim: 0.32, hull: 0.85, ...more });
    const jobs: [string, THREE.Mesh, Parameters<typeof dotMesh>[1]][] = [
      ['headphones', hp, spec(S * 0.62, { albedo: 0.9 })],
      ['sleeve', sleeve, spec(S * 0.8, { albedo: 0.78 })],
      ['cover', cover, { spacing: S * 0.62, map: this.coverTex, mapColor: true, albedo: 1.45, rim: 0, contrast: 0.6, ao: 0, hull: 0 }],
      ['record', rec, spec(S * 0.66, { albedo: 0.92 })],
      ['label', lab, spec(S * 0.5, { albedo: 0.95, rim: 0, hull: 0 })],
      ['sketchbook', book, spec(S * 0.7, { albedo: 0.84 })],
      ['pencil', pencil, spec(S * 0.45, { albedo: 0.9, hull: 0.7 })],
      ['bowl', bowl, spec(S * 0.5, { albedo: 0.92, rim: 0.36 })],
      ['matcha', tea, { spacing: S * 0.42, albedo: 0.9, accent: 1, rim: 0, contrast: 0.9 }],
      ['whisk', whisk, spec(S * 0.36, { albedo: 0.95, rim: 0.28, hull: 0.6 })],
      // a sheet is evenly lit (its few corners carry no useful occlusion) and too thin for an ink hull,
      // which would show through it
      ...leafMeshes.map((m, i) => [m.name, m, { spacing: S * 0.66, albedo: 1.0, contrast: 0.5, rim: 0, size: 0.9, hull: 0, ao: 0, seed: `leaf${i}` }] as [string, THREE.Mesh, Parameters<typeof dotMesh>[1]]),
    ];
    const done = await Promise.all(jobs.map(([, m, sp]) => dotMesh(m, sp)));
    jobs.forEach(([name], i) => {
      this.dotted[name] = done[i];
      this.parts.push(done[i]);
    });
    this.points = this.parts.reduce((s, d) => s + d.count, 0);
    const cov = this.dotted.cover.material.uniforms;
    if (cov.uMapLod) cov.uMapLod.value = 1.1;

    // records: the sleeve turns over with the record inside; the caption stays
    this.disc.add(rec, lab);
    rec.position.set(0, 0, 0);
    lab.position.set(0, 0, 0);
    sleeve.position.set(0, 0, 0);
    sleeve.add(cover);
    this.spin.add(sleeve, this.disc);
    this.g.records.add(this.spin);
    this.buildCaption(cw, ch);

    // headphones and their beat
    hp.position.set(0, 0, 0);
    this.g.phones.add(hp);
    this.cups = ((hp.userData.cups as number[][]) ?? [[-0.227, -0.085, 0], [0.227, -0.085, 0]]).map((c) => new THREE.Vector3(c[0], c[1], c[2]));
    this.cups.forEach((c, side) => {
      for (let k = 0; k < 3; k++) {
        const trail = new DotTrail(48, 2.2, 'ink');
        const sg = c.x < 0 ? -1 : 1;
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 24; i++) {
          const a = -0.9 + (1.8 * i) / 24;
          pts.push(new THREE.Vector3(sg * Math.cos(a), Math.sin(a), 0));
        }
        trail.set([pts], 0.05);
        trail.draw = 1;
        trail.fade = 0;
        trail.points.position.copy(c);
        hp.add(trail.points);
        this.arcs.push({ trail, side, k });
      }
    });

    // the sketchbook: three leaves take turns as the top of the right page, the one under it, and the top of the left
    book.position.set(0, 0, 0);
    this.g.book.add(book);
    this.leafY = leaf.position.y;
    this.pageBox = (leaf.userData.page as number[]) ?? this.pageBox;
    // the sheets are paper toned grey under their dots: on a black ground a white sheet of dots is all noise,
    // and the pencil needs something lighter than itself to show on
    this.sheet = createSolidMaterial({ face: ['#6b6964', '#F4F2EC'], side: ['#6b6964', '#F4F2EC'], faceAxis: [0, 1, 0], spec: 0 });
    this.mats.push(this.sheet);
    for (const m of leafMeshes) {
      m.material = this.sheet;
      m.position.set(0, this.leafY, 0);
      m.rotation.set(0, 0, 0);
      this.g.book.add(m);
      this.leaves.push({ mesh: m, dots: this.dotted[m.name] });
    }
    this.sketches = [laidOut(sketchTea(), 7), laidOut(sketchPhones(), 19), laidOut(sketchRecord(), 31)];
    this.trail = new DotTrail(3000, 2.7, 'graphite');
    this.trail.fade = 0;
    this.layPage();
    this.g.book.add(pencil);
    this.qDraw.setFromUnitVectors(UP, V1.set(0.42, 1, 0.3).normalize());
    this.qRest.setFromUnitVectors(UP, V1.set(-0.5, 0.16, -1).normalize());

    // the tea, its foam and the whisk
    bowl.position.set(0, 0, 0);
    tea.position.set(0, 0, 0);
    this.teaY = (tea.userData.y as number) ?? 0.084;
    const teaR = (tea.userData.r as number) ?? 0.107;
    whisk.scale.setScalar(1.3);
    this.g.tea.add(bowl, tea, whisk);
    const rnd = rng(5);
    const bubbles: THREE.Vector3[][] = [];
    for (let i = 0; i < 520; i++) {
      const r = Math.sqrt(rnd()) * teaR * 0.9;
      const a = rnd() * Math.PI * 2;
      const p = new THREE.Vector3(Math.cos(a) * r, this.teaY + 0.0014, Math.sin(a) * r);
      bubbles.push([p, p.clone().add(new THREE.Vector3(0.0016, 0, 0))]);
    }
    this.foam = new DotTrail(560, 1.3, 'ink');
    this.foam.set(bubbles, 0.0016);
    this.foam.fade = 0;
    this.g.tea.add(this.foam.points);

    for (const k of OBJS) this.g[k].traverse((o) => this.owner.set(o, k));
    this.pickables = [sleeve, cover, rec, lab, hp, book, pencil, ...leafMeshes, bowl, tea, whisk];

    window.addEventListener('pointermove', this.onMove, { passive: true });

    // the first cover, if it comes quickly; otherwise it arrives with the first turn of the sleeve
    await Promise.race([this.prepareNext(), new Promise((r) => setTimeout(r, 2500))]);
    if (this.next) this.swapCover();
    this.enter('still');
  }

  // --- albums -----------------------------------------------------------------

  private async loadFavourites(): Promise<Album[]> {
    try {
      const res = await fetch(ALBUMS);
      const list = (await res.json()) as { title?: string; artist?: string; image?: string }[];
      return list
        .filter((a) => a.title && a.artist && a.image && SAFE_COVERS.test(a.image) && !SKIP.test(a.artist))
        .map((a) => ({ title: tidy(a.title!), artist: a.artist!, image: a.image!, kind: 'fav' as const }));
    } catch {
      return [];
    }
  }

  /** what he has been listening to, if Last.fm has said and it has not been on the sleeve yet */
  private live(): Album | null {
    const t = peekMusic()?.track;
    if (!t || !t.image || t.image.includes(NO_ART)) return null;
    const image = t.image.replace(/\/i\/u\/(34s|64s|174s)\//, '/i/u/300x300/');
    if (image === this.liveSeen) return null;
    return { title: t.album || t.track, artist: t.artist, image, kind: t.nowplaying ? 'now' : 'last' };
  }

  private async prepareNext() {
    if (this.loading || this.next) return;
    this.loading = true;
    try {
      for (let tries = 0; tries < 4 && !this.dead; tries++) {
        const live = this.live();
        let album: Album | null = live;
        if (live) this.liveSeen = live.image;
        else if (this.favs.length) album = this.favs[this.favAt++ % this.favs.length];
        if (!album) break;
        try {
          const p = await prepare(album);
          if (!this.dead) this.next = p;
          break;
        } catch {
          // a cover that cannot be printed: try the next
        }
      }
    } finally {
      this.loading = false;
    }
  }

  /** put the prepared cover on the sleeve (while its back is to the viewer, or before it is seen) */
  private swapCover() {
    const nx = this.next;
    if (!nx) return;
    this.next = null;
    this.album = nx.album;
    const g = this.coverCanvas.getContext('2d')!;
    g.clearRect(0, 0, COVER_PX, COVER_PX);
    g.drawImage(nx.canvas, 0, 0);
    this.coverTex.needsUpdate = true;
    const lab = this.dotted.label.material.uniforms;
    (lab.uColor.value as THREE.Color).copy(nx.color);
    lab.uUseColor.value = 1;
    this.drawCaption();
    void this.prepareNext();
  }

  private buildCaption(cw: number, ch: number) {
    const W = 1024;
    const H = 168;
    const canvas = canvasOf(W, H);
    const tex = textureOf(canvas);
    this.textures.push(tex);
    const mat = createLabelMaterial(tex, false);
    const w = cw;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * H) / W), mat);
    mesh.position.set(0, -ch / 2 - 0.075, 0.01);
    mesh.renderOrder = 3;
    this.g.records.add(mesh);
    this.caption = { mesh, pen: penOf(canvas, this.fam), tex, mat };
    this.drawCaption();
  }

  private drawCaption() {
    const { pen, tex } = this.caption;
    const W = 1024;
    pen.g.clearRect(0, 0, W, 168);
    const a = this.album;
    const kicker = !a ? 'RECORDS' : a.kind === 'now' ? 'LISTENING NOW · LAST.FM' : a.kind === 'last' ? 'LAST PLAYED · LAST.FM' : 'A FAVOURITE ALBUM';
    pen.txt(kicker, 6, 34, pen.font(500, 34, true), 0.6);
    // a long line is set smaller before it is cut short
    const line = (text: string, y: number, weight: number, size: number, alpha: number) => {
      const room = W - 12;
      pen.g.font = pen.font(weight, size);
      const px = Math.max(size * 0.72, Math.min(size, (size * room) / pen.g.measureText(text).width));
      const font = pen.font(weight, px);
      pen.g.font = font;
      let s = text;
      if (pen.g.measureText(s).width > room + 1) {
        while (s.length > 4 && pen.g.measureText(s + '…').width > room) s = s.slice(0, -1);
        s = s.trimEnd() + '…';
      }
      pen.txt(s, 6, y, font, alpha);
    };
    if (a) {
      line(a.title, 97, 600, 58, 1);
      line(a.artist, 153, 500, 46, 0.72);
    }
    tex.needsUpdate = true;
  }

  // --- the sketchbook ----------------------------------------------------------

  private role(r: 0 | 1 | 2) {
    return this.leaves[(this.turns + r) % 3];
  }

  /** the current page's sketch on the top right leaf, not yet drawn */
  private layPage() {
    const sk = this.sketches[this.turns % this.sketches.length];
    const [x0, y, z0, w] = this.pageBox;
    const paths = sk.strokes.map((s) => s.map(([u, v]) => new THREE.Vector3(x0 + u * w, y, z0 + v * w)));
    this.trail.set(paths, 0.0012);
    this.trail.draw = -1;
    this.role(0).mesh.add(this.trail.points);
  }

  private commitTurn() {
    this.turnAt = -99;
    this.turns++;
    const t = this.seq;
    if (this.reduced) this.page = { mode: 'loop', born: this.clock, round: this.round };
    else if (!this.turnPoke) this.page = { mode: 'next', born: this.clock, round: this.round };
    else if (t < T.draw - 0.3) this.page = { mode: 'loop', born: this.clock, round: this.round };
    else this.page = { mode: 'catch', born: this.clock, round: this.round };
    this.layPage();
  }

  /** how far the current page's sketch has got (0..1 of its time) */
  private pageP(t: number) {
    const loopP = this.reduced ? 1 : clamp01((t - T.draw) / (T.drawn - T.draw));
    const pg = this.page;
    if (pg.mode === 'next') return this.round > pg.round ? loopP : 0;
    if (pg.mode === 'catch') {
      const c = clamp01((this.clock - pg.born - 0.35) / 2.8);
      const cap = this.round === pg.round && t < T.drawn ? loopP : 1;
      return Math.min(c, cap);
    }
    return loopP;
  }

  // --- the contract -------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? T.still : mode === 'again' ? T.again : 0;
    if (mode === 'still') this.round = 0;
    this.prev = this.seq - 1e-3;
    // anything half done finishes at once
    if (this.turnAt > -99) this.commitTurn();
    this.page = { mode: 'loop', born: this.clock, round: this.round };
    if (this.flipAt > -99 && !this.swapped) this.swapCover();
    this.flipAt = -99;
    this.flipPoke = -99;
    this.swapped = true;
    this.flipPending = false;
    this.whiskPoke = -99;
    this.extraFoam = 0;
    this.snap = true;
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.hovered = o ? (this.owner.get(o) ?? null) : null;
  }

  pick(o: THREE.Object3D) {
    const k = this.owner.get(o);
    const now = this.clock;
    if (k === 'records') {
      if (this.flipAt > -99 || this.flipPoke > now - 2.4) return;
      if (this.reduced) {
        if (this.next) this.swapCover();
        return;
      }
      this.flipPoke = now;
      this.flipPending = true;
    } else if (k === 'book') {
      if (this.turnAt > -99) return;
      if (this.reduced) {
        this.turnPoke = true;
        this.commitTurn();
        return;
      }
      this.turnAt = now;
      this.turnPoke = true;
    } else if (this.reduced) return;
    else if (k === 'phones') this.poke.phones = now;
    else if (k === 'tea') {
      if (now - this.whiskPoke > 1.2) this.whiskPoke = now;
    }
  }

  update(dt: number) {
    if (this.playing) {
      this.seq += dt;
      if (this.seq >= T.len) {
        this.seq -= T.len;
        this.prev -= T.len;
        this.round++;
        this.extraFoam = 0;
        // a page left blank at the end of the last round is drawn in this one
        if (this.page.mode === 'next') this.page = { ...this.page, mode: 'loop' };
      }
    }
    this.clock += dt;
    const t = this.seq;
    const crossed = (a: number) => this.prev < a && t >= a;
    if (this.playing) {
      // the sleeve turns over at the end of the round, the page turns if it has a drawing on it
      if (crossed(T.flip) && this.flipAt === -99 && this.flipPoke < this.clock - 2.4) {
        this.flipAt = this.clock;
        this.swapped = false;
      }
      if (crossed(T.turn) && this.turnAt === -99 && this.pageP(t) > 0.5) {
        this.turnAt = this.clock;
        this.turnPoke = false;
      }
    }
    // a click on the sleeve: the record goes in, then the sleeve turns
    if (this.flipPending && this.clock - this.flipPoke >= 0.35) {
      this.flipPending = false;
      if (this.flipAt === -99) {
        this.flipAt = this.clock;
        this.swapped = false;
      }
    }
    if (this.turnAt > -99 && this.clock - this.turnAt >= TURN) this.commitTurn();
    // Last.fm: while the panel shows music, its poll keeps this fresh; the cover waits for the next turn
    this.livePoll -= dt;
    if (this.livePoll <= 0) {
      this.livePoll = 2;
      if (!this.next && !this.loading && this.live()) {
        // a new record from Last.fm jumps the queue: drop the favourite waiting and prepare it
        void this.prepareNext();
      } else if (this.next && this.next.album.kind === 'fav' && this.live()) {
        this.favAt = Math.max(0, this.favAt - 1);
        this.next = null;
        void this.prepareNext();
      }
      if (this.album && this.album.kind !== 'fav') {
        const tr = peekMusic()?.track;
        const kind = tr && tr.nowplaying ? 'now' : 'last';
        if (kind !== this.album.kind) {
          this.album.kind = kind;
          this.drawCaption();
        }
      }
    }
    const k = 1 - Math.exp(-dt * 3.2);
    this.ptrS.lerp(this.reduced ? ZERO2 : this.ptr, k);
    for (const o of OBJS) this.hot[o] += ((this.hovered === o ? 1 : 0) - this.hot[o]) * (1 - Math.exp(-dt * 8));
    this.apply(dt);
  }

  // -------------------------------------------------------------------------

  private apply(dt: number) {
    const t = this.reduced ? T.still : this.seq;
    for (const o of OBJS) this.place(o, t);
    this.records(t, dt);
    this.phones();
    this.book(t, dt);
    this.tea(t, dt);
    this.presence();
    this.prev = this.seq;
    this.snap = false;
  }

  private place(o: Obj, t: number) {
    const s = (this.ctx.compact() ? COMPACT : WIDE)[o];
    const f = FLOAT[o];
    const g = this.g[o];
    const still = this.reduced;
    const u = (t / T.len) * Math.PI * 2;
    const bob = still ? 0 : Math.sin(u * f.bob + f.ph) * 0.02;
    const sway = still ? 0 : Math.sin(u * f.sway + f.ph * 1.7) * 0.06;
    // under the pointer it swells a little where it is (it must not move out from under the click)
    const hot = still ? 0 : this.hot[o];
    g.position.set(s.at[0], s.at[1] + bob, s.at[2]);
    g.rotation.set(s.rot[0] + this.ptrS.y * f.pitch, s.rot[1] + sway + this.ptrS.x * f.yaw, s.rot[2], 'YXZ');
    g.scale.setScalar(s.scale * (1 + 0.035 * hot));
  }

  /** the record out of its sleeve and turning, the sleeve turning over to the next album */
  private records(t: number, dt: number) {
    const still = this.reduced;
    const now = this.clock;
    const pk = now - this.flipPoke;
    const hold = smooth(win(pk, 0, 0.35)) * (1 - smooth(win(pk, 0.35 + FLIP, 0.35 + FLIP + 0.6)));
    const loopOut = still ? 1 : smooth(win(t, T.out, T.outed)) * (1 - smooth(win(t, T.back, T.backed)));
    const out = loopOut * (1 - hold);
    this.disc.position.x = SLIDE * out;
    // turning while it is out: 33⅓ when Last.fm says this is the record playing
    const live = this.album?.kind === 'now';
    if (!still && out > 0.02) this.angle = (this.angle + (live ? SPIN_LIVE : SPIN) * dt * smooth(out)) % (Math.PI * 2);
    this.disc.rotation.z = -this.angle;
    // the sleeve turns over; the cover changes while its back is to the viewer
    let flip = 0;
    if (this.flipAt > -99) {
      const f = clamp01((now - this.flipAt) / FLIP);
      flip = inOut(f) * Math.PI * 2;
      if (!this.swapped && flip > Math.PI) {
        this.swapped = true;
        this.swapCover();
      }
      if (f >= 1) {
        this.flipAt = -99;
        flip = 0;
      }
    }
    this.spin.rotation.y = flip;
    // the caption steps aside while the sleeve turns
    const away = this.flipAt > -99 ? Math.sin(clamp01((now - this.flipAt) / FLIP) * Math.PI) : 0;
    this.caption.mat.uniforms.uOpacity.value = this.labelK() * (1 - away);
    this.caption.mesh.visible = this.labelK() * (1 - away) > 0.01;
    this.caption.mesh.scale.setScalar(this.ctx.compact() ? 1.3 : 1);
  }

  /** the beat: rings off the cups while a record turns, stronger when Last.fm says he is listening */
  private phones() {
    const still = this.reduced;
    const now = this.clock;
    const hp = this.node.headphones;
    const pk = still ? 99 : now - (this.poke.phones ?? -99);
    hp.position.set(0, pk < 0.9 ? 0.05 * Math.sin((pk / 0.9) * Math.PI) : 0, 0);
    hp.rotation.set(0, pk < 1.0 ? Math.PI * 2 * inOut(clamp01(pk / 1.0)) : 0, 0);
    const playing = this.disc.position.x / SLIDE;
    const live = this.album?.kind === 'now';
    const burst = pk < 1.6 ? 1 - pk / 1.6 : 0;
    const on = still ? 0 : Math.max(smooth(clamp01((playing - 0.6) / 0.4)) * (live ? 1 : 0.7), burst);
    const bpm = live ? 92 : 84;
    const lk = this.labelK();
    for (const a of this.arcs) {
      const u = (((now * bpm) / 60 / 2 + a.k / 3) % 1 + 1) % 1;
      a.trail.points.scale.setScalar(0.07 + 0.15 * u);
      a.trail.fade = on * Math.pow(Math.sin(u * Math.PI), 1.4) * 0.85 * lk;
    }
  }

  /** the pencil sketches on the right-hand page; the page turns when the drawing is done */
  private book(t: number, dt: number) {
    const now = this.clock;
    const th = this.turnAt > -99 ? Math.PI * inOut(clamp01((now - this.turnAt) / TURN)) : 0;
    const f = th / Math.PI;
    const [R, R2, L] = [this.role(0), this.role(1), this.role(2)];
    const y = this.leafY;
    R.mesh.position.set(0, y + 0.0013, 0);
    R.mesh.rotation.set(0, 0, th);
    R2.mesh.position.set(0, y, 0);
    R2.mesh.rotation.set(0, 0, 0);
    L.mesh.position.set(0, y + 0.0013, 0);
    L.mesh.rotation.set(0, 0, Math.PI);
    // only the top leaves show their dots: the one underneath fades in as the page lifts, the left one out as it lands
    this.leafFade(R, 1);
    this.leafFade(R2, this.turnAt > -99 ? smooth(win(f, 0.0, 0.3)) : 0);
    this.leafFade(L, this.turnAt > -99 ? 1 - smooth(win(f, 0.7, 0.97)) : 1);

    // the sketch and the pencil drawing it
    const p = this.pageP(t);
    const sk = this.sketches[this.turns % this.sketches.length];
    penAt(sk, p, this.pen);
    this.trail.draw = p > 0 ? this.pen.drawn : -1;
    this.trail.fade = (p > 0 ? 0.95 : 0) * this.labelK();
    const drawing = !this.reduced && this.turnAt === -99 && p > 0 && p < 1;
    const coming = !this.reduced && this.turnAt === -99 && ((this.page.mode === 'loop' && t > T.draw - 0.8 && t < T.draw) || (this.page.mode === 'catch' && now - this.page.born < 0.4));
    const want = drawing || coming ? 1 : 0;
    this.penOn += (want - this.penOn) * (1 - Math.exp(-dt * 7));
    if (this.snap) this.penOn = want;
    const e = smooth(clamp01(this.penOn));
    const pencil = this.node.pencil;
    const [x0, py, z0, w] = this.pageBox;
    // drawing: the point on the page, lifted between strokes, the pencil leaning right and toward the viewer
    V1.set(x0 + this.pen.u * w, y + 0.0013 + py + 0.0006 + this.pen.up * 0.012, z0 + this.pen.v * w);
    // resting: lying across the book's near right-hand corner
    V2.set(0.43, 0.035, 0.2);
    pencil.position.lerpVectors(V2, V1, e);
    pencil.position.y += Math.sin(e * Math.PI) * 0.07;
    Q1.copy(this.qRest).slerp(this.qDraw, e);
    pencil.quaternion.copy(Q1);
    if (drawing) pencil.rotateZ(Math.sin(now * 11) * 0.025 * (1 - this.pen.up));
  }

  private leafFade(l: Leaf, k: number) {
    const a = this.appear * k;
    l.dots.material.uniforms.uFade.value = k;
    l.dots.points.visible = a > 0.003;
    if (l.dots.hull) (l.dots.hull.material as THREE.Material).visible = this.appear > 0.95 && k > 0.5;
  }

  /** the whisk dips in, whisks a zigzag until the tea foams, and lifts out; the foam settles before the round ends */
  private tea(t: number, dt: number) {
    const still = this.reduced;
    const now = this.clock;
    const whisk = this.node.whisk;
    const pk = now - this.whiskPoke;
    const poked = pk < 1.9 ? smooth(win(pk, 0, 0.35)) * (1 - smooth(win(pk, 1.45, 1.9))) : 0;
    const loopIn = still ? 0 : smooth(win(t, T.dip, T.whisk)) * (1 - smooth(win(t, T.whisked, T.lift)));
    const into = Math.max(loopIn, poked);
    const busy = Math.max(still ? 0 : win(t, T.whisk - 0.2, T.whisk + 0.3) * (1 - win(t, T.whisked - 0.3, T.whisked)), poked);
    // resting beside the bowl, leaning a little
    const rest = V1.set(0.21, 0.04 + 0.006 * Math.sin(now * 1.3), -0.03);
    // whisking: a quick zigzag across the bowl, wandering front to back
    const fast = pk < 1.9 ? 6.5 : 5;
    const zx = 0.034 * Math.sin(now * Math.PI * 2 * fast) * busy;
    const zz = 0.022 * Math.sin(now * 1.7) * busy;
    const work = V2.set(zx, this.teaY - 0.011, zz);
    whisk.position.lerpVectors(rest, work, into);
    whisk.position.y += Math.sin(into * Math.PI) * 0.09;
    whisk.rotation.set(zz * 2.4 * into, 0, lerp(-0.16, -zx * 2.6, into));
    // the foam
    if (pk < 1.9 && pk > 0.35) this.extraFoam = Math.min(1, this.extraFoam + dt * 0.3);
    const built = still ? 0.9 : smooth(win(t, T.whisk + 0.4, T.whisked)) * 0.88;
    const level = Math.min(1, built + this.extraFoam);
    const settle = still ? 1 : 1 - smooth(win(t, T.settle, T.len - 0.3));
    this.foam.draw = level > 0.001 ? level : -1;
    this.foam.fade = level > 0.001 ? 0.85 * settle * this.labelK() : 0;
  }

  private presence() {
    for (const d of this.parts) {
      const a = this.appear;
      d.material.uniforms.uAppear.value = a;
      d.material.uniforms.uScatter.value = a < 0.999 ? this.scatter : 0;
      if (d.paper) d.paper.visible = a > 0.9;
    }
    this.sheet.visible = this.appear > 0.9;
    for (const name of ['headphones', 'sleeve', 'record', 'sketchbook', 'pencil', 'bowl', 'whisk']) {
      const d = this.dotted[name];
      if (d.hull) (d.hull.material as THREE.Material).visible = this.appear > 0.95;
    }
  }

  private labelK() {
    return clamp01((this.appear - 0.6) / 0.4);
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    // update() follows in the same frame and lays everything out
    this.appear = appear;
    this.scatter = scatter;
    this.presence();
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const R: Record<Obj, number> = { records: 0.4, phones: 0.3, book: 0.36, tea: 0.17 };
    const K: Record<Obj, number> = { records: 0.12, phones: 0.1, book: 0.26, tea: 0.3 };
    const a = clamp01((this.appear - 0.5) / 0.5);
    OBJS.forEach((o, i) => {
      const g = this.g[o];
      const lift = 1 / (1 + 1.6 * g.position.y);
      sh[i].set(g.position.x + 0.03, g.position.z + 0.04, R[o] * g.scale.x * (1.3 - 0.3 * lift), K[o] * lift * strength * a);
    });
  }

  dispose() {
    this.dead = true;
    window.removeEventListener('pointermove', this.onMove);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    for (const m of this.mats) m.dispose();
    for (const t of this.textures) t.dispose();
    this.trail.dispose();
    this.foam.dispose();
    for (const a of this.arcs) a.trail.dispose();
  }
}
