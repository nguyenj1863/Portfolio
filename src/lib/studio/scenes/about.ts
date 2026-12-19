import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Actor, Clip } from '../actor';
import type { Pose } from '../rig';
import type { Studio } from '../studio';
import type { CameraPose } from '../camera';
import type { LabelSpec } from '../deck';
import { part, instancedPart, createMaterial, withMap, STYLES, type StudioMaterial } from '../materials';
import { Set, canvasTexture } from './set';
import { DOWN, curve, env, placeHand, v3 } from './common';
import { peekMusic } from '@/lib/useNowPlaying';
import FAVOURITES from '../../../../public/data/albums.json';

/**
 * Track 04, about me: crate digging.
 *
 * A crate of small records stands at the back right of the deck, the
 * records in a row across it, covers turned to John and backs (grey: a
 * tracklist, a barcode, a ring worn into the card) away from him. Each loop:
 *
 *   DIG    he flicks through it with his left hand, nodding to the record
 *          that is playing; the edge under his fingers lights orange
 *   PULL   he finds the one he wants and pulls it out
 *   SHOW   he turns it round beside his face: the cover is the first full
 *          colour in the scene. The record on the deck runs out: the needle
 *          lifts, the platter stops, its label goes grey
 *   SLIDE  he slides the record out of the sleeve: a picture disc, the same
 *   LOOK   art, small. He looks at it, at the giant record on the deck, at
 *          it again, and at you; meanwhile he stands the sleeve against
 *          the crate, cover out
 *   TOSS   he flicks it at the deck. It lands on the spindle and wobbles,
 *   LAND   and the giant record takes its label; the needle drops, the
 *          platter spins up, notes come off it, and he closes his eyes and
 *          nods
 *   FILE   the empty sleeve goes back where it was, and the records he
 *          flicked forward fall back upright one after another
 *
 * The records are the favourites listed further down the page, in a new
 * order each visit; the first one is what he is listening to, when Last.fm
 * can say (and has art for it). Covers load with CORS from the same
 * addresses as the sleeves on the page; one that does not load is replaced
 * by a typeset sleeve, without colour.
 */

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const LABEL: LabelSpec = { title: 'ABOUT ME', side: 'TRACK 04 · LINER NOTES', color: '#ff681c', ink: '#0b0b0b' };

// ------------------------------------------------------------------ layout
/** the plinth's top */
const TOP = 0.403;
/** the crate stands on the strip of controls along the back of the deck */
const BASE = 0.409;
const CRATE = v3(0.225, BASE, -0.235);
/** turned a little so the backs of the records face you */
const CRATE_YAW = -0.35;
const CRATE_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), CRATE_YAW);
/** across (the row of records) and deep (a record's width) */
const CW = 0.15;
const CD = 0.195;
const CH = 0.07;
const WALL = 0.008;
const FLOOR = 0.007;
const GAP = 0.009;
const SLAT = (CH - FLOOR - GAP) / 2;

/**
 * The records: square sleeves standing in a row across the crate, 0 nearest
 * John, covers to the left (towards him). Flicked, one tips over to the left,
 * in the picture plane, like a page turning.
 */
const SL = 0.17;
const ST = 0.005;
const N = 12;
const PITCH = 0.0082;
const XL_RIGHT = CW / 2 - WALL - ST / 2 - 0.002;
const xl = (i: number) => XL_RIGHT - (N - 1 - i) * PITCH;
/** a record in the crate faces left */
const YAW_IN = -Math.PI / 2;
/** how far a record leans once flicked forward (towards him, onto its cover) */
const LEAN = 0.5;
/** high enough to clear the others */
const LIFT = SL + 0.016;

/** the record turned to you (the camera's own angle) */
const FACE_YAW = (9 * Math.PI) / 180;
/** where the sleeve is: beside his face; in front of him; stood against the crate (bottom centres) */
const BESIDE = v3(0.35, 0.615, -0.335);
const FRONT_P = v3(0.01, 0.47, -0.272);
const SHELF = v3(0.05, TOP + 0.0005 - BASE, CD / 2 + 0.037).applyQuaternion(CRATE_Q).add(CRATE);
const SHELF_YAW = CRATE_YAW + 0.15;
const SHELF_LEAN = -0.3;

/** the small record and the label it lands on */
const DISC_R = 0.073;
const DISC_H = 0.0035;
const LABEL_R = 0.098;
const LABEL_TOP = 0.4526;
const OUT_X = SL / 2 + DISC_R + 0.006;
const D_LOOK = v3(-0.19, 0.625, -0.285);
const D_WIND = v3(0.02, 0.53, -0.33);
const D_CTRL = v3(-0.16, 0.54, -0.335);
const D_REL = v3(-0.17, 0.555, -0.245);
const FOLLOW = v3(-0.2, 0.55, -0.215);

// ------------------------------------------------------------------ timing
/** one flick, and when in it his fingers pull */
const FL = 0.42;
const GRAB = 0.12;
const T_APPROACH = 0.35;
const T_PULL = 0.9;
const T_SHOW = 1.9;
const T_SLIDE = 1.5;
const T_LOOK = 1.8;
const T_TOSS = 1.1;
const T_RELEASE = 0.6;
const T_MERGE = 0.7;
const T_LAND = 3.2;
const T_BACK = 1.1;
const T_FILE = 1.6;
/** the small record's spin in the air (rad/s) */
const SPIN = 16;

export const ABOUT_WIDE: CameraPose = {
  target: [-0.06, 0.62, -0.18],
  az: 9,
  el: 20,
  fov: 28,
  fit: [1.73, 1.31],
  frac: [0.55, 0.82],
  // the words are long here: the deck keeps right of their column
  shift: [0.55, 0.113],
  panelEdge: -0.136,
};

export const ABOUT_COMPACT: CameraPose = {
  target: [0.06, 0.6, -0.18],
  az: 7,
  el: 20,
  fov: 28,
  // the deck runs off both sides; the platter, the crate and his hands stay in
  fit: [1.12, 0.9],
  frac: [0.98, 0.5],
  shift: [0, 0.18],
};

type Phase = 'wait' | 'dig' | 'pull' | 'show' | 'slide' | 'look' | 'toss' | 'land' | 'file';

// ----------------------------------------------------------------- helpers

/** one geometry out of several parts (one draw, one outline, one shadow) */
function fuse(geos: THREE.BufferGeometry[]) {
  const flat = geos.some((g) => !g.index) ? geos.map((g) => (g.index ? g.toNonIndexed() : g)) : geos;
  return mergeGeometries(flat)!;
}

/** a small seeded generator, so the crate is the same on every visit */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the page's own fonts (next/font names them) */
function fontVar(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback;
  const v =
    getComputedStyle(document.body).getPropertyValue(name).trim() ||
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

function tone(m: THREE.Mesh, color: string, shade: string) {
  const u = (m.material as StudioMaterial).uniforms;
  u.uColor.value.set(color);
  u.uShade.value.set(shade);
  return m;
}

function bez2(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number, out: THREE.Vector3) {
  const u = 1 - t;
  return out.set(
    u * u * a.x + 2 * u * t * b.x + t * t * c.x,
    u * u * a.y + 2 * u * t * b.y + t * t * c.y,
    u * u * a.z + 2 * u * t * b.z + t * t * c.z,
  );
}

function bez3(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, out: THREE.Vector3) {
  const u = 1 - t;
  const k0 = u * u * u;
  const k1 = 3 * u * u * t;
  const k2 = 3 * u * t * t;
  const k3 = t * t * t;
  return out.set(
    k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x,
    k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y,
    k0 * a.z + k1 * b.z + k2 * c.z + k3 * d.z,
  );
}

// ------------------------------------------------------------------ albums

interface Album {
  title: string;
  artist: string;
  url: string | null;
  img: HTMLImageElement | null;
  state: 'idle' | 'loading' | 'ready' | 'failed';
}

/** Last.fm's grey star, sent for a track it has no art for */
const LASTFM_BLANK = '2a96cbd8b46e442fc41c2b86b821562f';
/** a texture can only use a picture whose host allows it (CORS); others get the typeset sleeve, unasked */
const CORS_OK = /^(data:image\/|https:\/\/(upload\.wikimedia\.org|lastfm\.freetls\.fastly\.net)\/)/;

let favs: Album[] | null = null;
function favourites() {
  if (!favs)
    favs = (FAVOURITES as { title: string; artist: string; image?: string }[]).map((a) => ({
      title: a.title,
      artist: a.artist,
      url: a.image || null,
      img: null,
      state: 'idle',
    }));
  return favs;
}

function shuffled<T>(xs: T[]) {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** fetch a cover with CORS so it can go into a texture; one that fails or takes too long stays without */
function load(al: Album, done: (al: Album) => void) {
  if (al.state !== 'idle') return;
  if (!al.url || !CORS_OK.test(al.url) || typeof Image === 'undefined') {
    al.state = 'failed';
    return;
  }
  al.state = 'loading';
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  let timer = 0;
  const finish = (ok: boolean) => {
    if (al.state !== 'loading') return;
    window.clearTimeout(timer);
    al.state = ok ? 'ready' : 'failed';
    al.img = ok ? img : null;
    done(al);
  };
  timer = window.setTimeout(() => finish(false), 9000);
  img.onload = () => finish(img.naturalWidth > 0);
  img.onerror = () => finish(false);
  img.src = al.url;
}

// ----------------------------------------------------------------- drawing

/** the back of a sleeve: a tracklist, a barcode, and a ring worn in by the record */
function drawBack(g: CanvasRenderingContext2D, w: number, h: number, note: boolean) {
  g.fillStyle = '#efeeea';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(28,28,32,0.12)';
  g.lineWidth = w * 0.035;
  g.beginPath();
  g.arc(w * 0.5, h * 0.5, w * 0.4, 0, TAU);
  g.stroke();
  g.fillStyle = '#26262a';
  g.fillRect(w * 0.08, h * 0.08, w * 0.52, h * 0.06);
  g.fillStyle = '#8a8a8f';
  for (let c = 0; c < 2; c++)
    for (let r = 0; r < 6; r++) {
      const x = w * (0.08 + c * 0.45);
      const y = h * (0.22 + r * 0.075);
      g.fillRect(x, y, w * 0.035, h * 0.026);
      g.fillRect(x + w * 0.055, y, w * (0.2 + ((r * 37 + c * 17) % 13) / 100), h * 0.026);
    }
  g.fillStyle = '#17171a';
  let x = w * 0.62;
  for (let i = 0; x < w * 0.92; i++) {
    const bw = 1 + ((i * 7) % 3);
    g.fillRect(x, h * 0.76, bw, h * 0.13);
    x += bw + 1 + (i % 2);
  }
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = `600 ${Math.round(h * 0.045)}px ${fontVar('--font-plex-mono', 'ui-monospace, monospace')}`;
  g.fillText('JN · 04', w * 0.08, h * 0.88);
  if (!note) return;
  // a note stuck on the back, for whoever turns it over
  g.save();
  g.translate(w * 0.66, h * 0.43);
  g.rotate(-0.08);
  g.shadowColor = 'rgba(0,0,0,0.25)';
  g.shadowBlur = 4;
  g.shadowOffsetY = 2;
  g.fillStyle = '#f7f6f1';
  g.fillRect(-w * 0.21, -h * 0.13, w * 0.42, h * 0.26);
  g.shadowColor = 'transparent';
  g.fillStyle = '#1c1c1f';
  g.textAlign = 'center';
  g.font = `italic 700 ${Math.round(h * 0.062)}px ${fontVar('--font-archivo', 'Arial, sans-serif')}`;
  g.fillText('rec me', 0, -h * 0.02);
  g.fillText('something \u2193', 0, h * 0.075);
  g.restore();
}

/** the card on the crate's front */
function drawCrateLabel(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#e8e7e2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#0b0b0b';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${Math.round(h * 0.52)}px ${fontVar('--font-archivo', '"Arial Black", Arial, sans-serif')}`;
  g.fillText('FAVES', w * 0.5, h * 0.4);
  g.font = `500 ${Math.round(h * 0.16)}px ${fontVar('--font-plex-mono', 'ui-monospace, monospace')}`;
  g.fillText('do not alphabetize', w * 0.5, h * 0.82);
}

/** a cover: the album's art, or a typeset sleeve in greys when there is none */
function drawCover(g: CanvasRenderingContext2D, S: number, al: Album) {
  g.clearRect(0, 0, S, S);
  if (al.img) {
    const iw = al.img.naturalWidth;
    const ih = al.img.naturalHeight;
    const m = Math.min(iw, ih);
    g.drawImage(al.img, (iw - m) / 2, (ih - m) / 2, m, m, 0, 0, S, S);
    return;
  }
  g.fillStyle = '#d6d6d6';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#0b0b0b';
  g.lineWidth = S * 0.012;
  g.beginPath();
  g.arc(S * 0.5, S * 0.38, S * 0.25, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(S * 0.5, S * 0.38, S * 0.05, 0, TAU);
  g.stroke();
  g.fillStyle = '#0b0b0b';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = `800 ${Math.round(S * 0.085)}px ${fontVar('--font-archivo', 'Arial, sans-serif')}`;
  const lines: string[] = [];
  let line = '';
  for (const word of al.title.toUpperCase().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > S * 0.84) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  shown.forEach((l, i) => g.fillText(l, S * 0.08, S * (0.8 - (shown.length - 1 - i) * 0.09)));
  g.font = `500 ${Math.round(S * 0.05)}px ${fontVar('--font-plex-mono', 'ui-monospace, monospace')}`;
  g.fillText(al.artist.toUpperCase(), S * 0.08, S * 0.92);
}

/** the small record: a picture disc of the same art, with grooves, a lip and a hole */
function drawDisc(g: CanvasRenderingContext2D, S: number, cover: HTMLCanvasElement) {
  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2, 0, TAU);
  g.clip();
  g.drawImage(cover, 0, 0, S, S);
  g.strokeStyle = 'rgba(0,0,0,0.14)';
  g.lineWidth = Math.max(1, S / 256);
  for (let r = S * 0.3; r < S * 0.46; r += S * 0.02) {
    g.beginPath();
    g.arc(S / 2, S / 2, r, 0, TAU);
    g.stroke();
  }
  g.strokeStyle = '#111113';
  g.lineWidth = S * 0.05;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - S * 0.025, 0, TAU);
  g.stroke();
  g.fillStyle = '#0b0b0b';
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.065, 0, TAU);
  g.fill();
  g.restore();
}

// ---------------------------------------------------------------- geometry

function crateGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  slab(CW - 0.004, FLOOR, CD - 0.004, 0, FLOOR / 2, 0);
  const y1 = FLOOR + SLAT / 2;
  const y2 = FLOOR + SLAT * 1.5 + GAP;
  for (const z of [CD / 2 - WALL / 2, -CD / 2 + WALL / 2]) {
    slab(CW, SLAT, WALL, 0, y1, z);
    slab(CW, SLAT, WALL, 0, y2, z);
  }
  for (const x of [CW / 2 - WALL / 2, -CW / 2 + WALL / 2]) {
    slab(WALL, SLAT, CD - 2 * WALL, x, y1, 0);
    slab(WALL, SLAT, CD - 2 * WALL, x, y2, 0);
  }
  for (const x of [CW / 2 - 0.008, -CW / 2 + 0.008])
    for (const z of [CD / 2 - 0.008, -CD / 2 + 0.008]) slab(0.016, CH, 0.016, x, CH / 2, z);
  return fuse(parts);
}

/** the strip along a record's top edge that lights while his hand is on it */
const tabGeometry = () => new THREE.BoxGeometry(SL * 0.96, 0.0055, ST + 0.003);

// ------------------------------------------------------------------ the set

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);
/** a flat record (face up) turned to face the way its sleeve faces */
const X_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

const PULL_UP = curve([
  [0.16, 0],
  [0.52, 1.05, 'out'],
  [0.68, 1, 'inOut'],
]);
const SHOW_K = curve([
  [0, 0],
  [0.85, 1.03, 'inOut'],
  [1.05, 1, 'inOut'],
]);

class Digging extends Set {
  s!: Studio;
  phase: Phase = 'wait';
  t = 0;
  private prevT = 0;
  cycle = 0;
  private lastFace = '';
  /** reduced motion: the record out and on show, held */
  stillPose = false;
  private stilled = false;
  private rand = rng(404);

  // the crate and its records (0 nearest John)
  private box!: THREE.Group;
  private sleevesA!: THREE.InstancedMesh;
  private sleevesB!: THREE.InstancedMesh;
  private readonly tilt = new Float32Array(N);
  private readonly tiltV = new Float32Array(N);
  private readonly tiltTo = new Float32Array(N);
  private readonly zo = new Float32Array(N);
  private readonly yo = new Float32Array(N);
  private crateTab!: THREE.Mesh;
  /** the record he wants this time, and how far through the crate he is */
  pick = 4;
  private lastPick = -1;
  private flicked = 0;
  flick = 0;
  flickT = -1;
  pinch = 0;
  private out = -1;
  private cascadeT = -1;
  private bump = 0;
  private bumpV = 0;
  readonly digAt = new THREE.Vector3();

  // the sleeve he pulls out, and the record in it
  private hero!: THREE.Group;
  private heroFront!: StudioMaterial;
  private heroTab!: THREE.Mesh;
  readonly heroP = new THREE.Vector3();
  readonly heroQ = new THREE.Quaternion();
  private disc!: THREE.Group;
  readonly discP = new THREE.Vector3();
  readonly discQ = new THREE.Quaternion();
  private coverCanvas!: HTMLCanvasElement;
  private coverTex!: THREE.CanvasTexture;
  private discCanvas!: HTMLCanvasElement;
  private discTex!: THREE.CanvasTexture;
  private painted: Album | null = null;
  private paintedBare = false;

  // the albums
  private queue: Album[] = [];
  private qi = 0;
  private askedNow = 0;
  album: Album | null = null;
  private upcoming: Album | null = null;
  private onLabel: Album | null = null;
  private labelRot = 0;
  private labelBare = false;
  private playing = true;

  // where he looks
  readonly crateLook = new THREE.Vector3();
  readonly heroLook = new THREE.Vector3();
  readonly discLook = new THREE.Vector3();
  readonly recordLook = v3(-0.16, LABEL_TOP + 0.01, 0.01);
  private readonly landAt = new THREE.Vector3();
  readonly lookQ = new THREE.Quaternion();

  protected build(s: Studio) {
    this.s = s;
    for (let i = 0; i < N; i++) {
      this.zo[i] = (this.rand() - 0.5) * 0.008;
      this.yo[i] = (this.rand() - 0.5) * 0.05;
    }
    // held up to look at: face to you, tipped up towards him
    _e.set(Math.PI / 2 - 0.4, FACE_YAW + 0.12, 0, 'YXZ');
    this.lookQ.setFromEuler(_e);
    this.buildCrate();
    this.buildHero();
    this.buildDisc();
  }

  // ---------------------------------------------------------------- build

  private buildCrate() {
    const g = new THREE.Group();
    g.position.copy(CRATE);
    g.rotation.y = CRATE_YAW;
    g.add(tone(part(crateGeometry(), 'Plastic', { outline: 1.1 }), '#8b8b90', '#323236'));
    const card = canvasTexture(256, 80, drawCrateLabel);
    const cg = new THREE.PlaneGeometry(CW * 0.78, CW * 0.78 * (80 / 256));
    const label = part(cg, 'Paper', { outline: 0, map: card, cast: false });
    label.position.set(-0.004, FLOOR + SLAT * 1.5 + GAP, CD / 2 + 0.0006);
    label.rotation.z = 0.035;
    g.add(label);
    // two greys of sleeve, alternating
    const back = canvasTexture(256, 256, (c, w, h) => drawBack(c, w, h, false));
    const sg = new THREE.BoxGeometry(SL, SL, ST);
    sg.translate(0, SL / 2, 0);
    this.sleevesA = instancedPart(sg, 'Paper', Math.ceil(N / 2), { outline: 1, look: { color: '#f2f1ed', shade: '#a2a19e', halftone: 0.5 } });
    this.sleevesB = instancedPart(sg, 'Paper', Math.floor(N / 2), { outline: 1, look: { color: '#5a5a5f', shade: '#202023', halftone: 0.5 } });
    for (const m of [this.sleevesA, this.sleevesB]) {
      withMap(m.material as StudioMaterial, back);
      g.add(m);
    }
    this.sleevesA.count = Math.ceil(N / 2);
    this.sleevesB.count = Math.floor(N / 2);
    this.crateTab = part(tabGeometry(), 'Accent', { outline: 0, cast: false });
    this.crateTab.visible = false;
    g.add(this.crateTab);
    this.box = g;
    this.placeSleeves();
    this.piece(g, CRATE, 'up', 0);
  }

  private buildHero() {
    const g = new THREE.Group();
    const body = new THREE.BoxGeometry(SL, SL, ST);
    body.translate(0, SL / 2, 0);
    g.add(tone(part(body, 'Paper', { outline: 1.1 }), '#efeeea', '#9e9d9a'));
    this.coverTex = canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = '#d6d6d6';
      c.fillRect(0, 0, w, h);
    });
    this.coverCanvas = this.coverTex.image as HTMLCanvasElement;
    const fg = new THREE.PlaneGeometry(SL * 0.986, SL * 0.986);
    fg.translate(0, SL / 2, ST / 2 + 0.0004);
    this.heroFront = createMaterial('Paper', { style: { ...STYLES.Paper, color: '#ffffff', shade: '#a9a9a9', halftone: 0.35 } });
    withMap(this.heroFront, this.coverTex);
    const front = new THREE.Mesh(fg, this.heroFront);
    front.receiveShadow = true;
    g.add(front);
    const back = canvasTexture(256, 256, (c, w, h) => drawBack(c, w, h, true));
    const bg = new THREE.PlaneGeometry(SL * 0.986, SL * 0.986);
    bg.rotateY(Math.PI);
    bg.translate(0, SL / 2, -ST / 2 - 0.0004);
    g.add(part(bg, 'Paper', { outline: 0, map: back, cast: false }));
    this.heroTab = part(tabGeometry(), 'Accent', { outline: 0, cast: false });
    this.heroTab.position.set(0, SL - 0.0015, 0);
    this.heroTab.visible = false;
    g.add(this.heroTab);
    g.visible = false;
    this.hero = g;
    this.dynamic.add(g);
  }

  private buildDisc() {
    const g = new THREE.Group();
    g.add(part(new THREE.CylinderGeometry(DISC_R, DISC_R, DISC_H, 48), 'Dark', { outline: 1 }));
    this.discTex = canvasTexture(256, 256, (c, w, h) => c.clearRect(0, 0, w, h));
    this.discCanvas = this.discTex.image as HTMLCanvasElement;
    const fg = new THREE.CircleGeometry(DISC_R - 0.0005, 48);
    fg.rotateX(-Math.PI / 2);
    fg.translate(0, DISC_H / 2 + 0.0003, 0);
    const mat = createMaterial('Label', { style: { ...STYLES.Label, color: '#ffffff', shade: '#b5b5b5' } });
    withMap(mat, this.discTex);
    const face = new THREE.Mesh(fg, mat);
    face.receiveShadow = true;
    g.add(face);
    g.visible = false;
    this.disc = g;
    this.dynamic.add(g);
  }

  // --------------------------------------------------------------- albums

  /** the first record or two of a visit: what he is listening to, if Last.fm has answered and has art */
  private nowAlbum(): Album | null {
    if (this.askedNow >= 2) return null;
    const m = peekMusic();
    this.askedNow = m === undefined ? this.askedNow + 1 : 2;
    const tr = m?.track;
    if (!tr?.image || tr.image.includes(LASTFM_BLANK)) return null;
    return { title: tr.album || tr.track, artist: tr.artist, url: tr.image, img: null, state: 'idle' };
  }

  private nextFav(): Album {
    if (this.qi >= this.queue.length) {
      this.queue = shuffled(favourites());
      this.qi = 0;
    }
    return this.queue[this.qi++];
  }

  /** a cover arrived after its sleeve was drawn without it */
  private ready = (al: Album) => {
    if (this.painted !== al || !this.paintedBare || !al.img) return;
    this.paintHero(al);
    if (this.onLabel === al && this.labelBare && !this.isLeaving) this.paintLabel(al, this.labelRot);
  };

  private paintHero(al: Album) {
    drawCover(this.coverCanvas.getContext('2d')!, this.coverCanvas.width, al);
    this.coverTex.needsUpdate = true;
    drawDisc(this.discCanvas.getContext('2d')!, this.discCanvas.width, this.coverCanvas);
    this.discTex.needsUpdate = true;
    this.painted = al;
    this.paintedBare = !al.img;
  }

  /** the deck's label becomes the small record's art, turned `rot` so the two line up */
  private paintLabel(al: Album, rot: number) {
    const disc = this.discCanvas;
    this.s.deck!.drawLabel((g, S) => {
      g.fillStyle = '#111113';
      g.fillRect(0, 0, S, S);
      g.translate(S / 2, S / 2);
      g.rotate(rot);
      g.scale(1, -1);
      g.drawImage(disc, -S / 2, -S / 2, S, S);
    });
    this.onLabel = al;
    this.labelRot = rot;
    this.labelBare = !al.img;
  }

  // ---------------------------------------------------------------- state

  protected reset(s: Studio) {
    this.s = s;
    this.cycle = 0;
    this.lastFace = '';
    this.stillPose = false;
    this.stilled = false;
    this.phase = 'wait';
    this.t = this.prevT = 0;
    this.tilt.fill(0);
    this.tiltV.fill(0);
    this.tiltTo.fill(0);
    this.flicked = 0;
    this.flick = 0;
    this.flickT = -1;
    this.pinch = 0;
    this.out = -1;
    this.cascadeT = -1;
    this.bump = this.bumpV = 0;
    this.hero.visible = false;
    this.disc.visible = false;
    this.heroTab.visible = false;
    this.crateTab.visible = false;
    this.playing = true;
    this.onLabel = null;
    this.placeSleeves();
  }

  face(name: string) {
    if (name === this.lastFace) return;
    this.lastFace = name;
    this.s.actor!.express(name);
  }

  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
    this.prevT = -1e-6;
    const a = this.s.actor!;
    switch (p) {
      case 'dig': {
        this.flicked = 0;
        this.flick = 0;
        this.flickT = -1;
        this.tiltTo.fill(0);
        let k = 3 + Math.floor(this.rand() * 4);
        if (k === this.lastPick) k = 3 + ((k - 2) % 4);
        this.pick = this.lastPick = k;
        const now = this.nowAlbum();
        if (now) this.album = now;
        else {
          this.album = this.upcoming ?? this.nextFav();
          this.upcoming = null;
        }
        if (!this.upcoming) this.upcoming = this.nextFav();
        load(this.album, this.ready);
        load(this.upcoming, this.ready);
        a.play(DIG_CLIP, { restart: true });
        a.nod.target = this.playing ? 0.55 : 0;
        break;
      }
      case 'pull':
        this.out = this.pick;
        if (this.album) this.paintHero(this.album);
        this.tiltV[Math.min(N - 1, this.pick + 1)] += 0.9;
        this.bumpV += 0.12;
        a.play(PULL_CLIP, { restart: true });
        break;
      case 'show':
        a.play(SHOW_CLIP, { restart: true });
        break;
      case 'slide':
        a.play(SLIDE_CLIP, { restart: true });
        break;
      case 'look':
        a.play(LOOK_CLIP, { restart: true });
        break;
      case 'toss':
        a.play(TOSS_CLIP, { restart: true });
        break;
      case 'land':
        a.play(LAND_CLIP, { restart: true });
        break;
      case 'file':
        a.play(FILE_CLIP, { restart: true });
        break;
      default:
        break;
    }
  }

  private at(x: number) {
    return this.prevT < x && this.t >= x;
  }

  protected tick(s: Studio, dt: number) {
    this.s = s;
    if (s.reduced) {
      this.still(s);
      this.stepSleeves(dt);
      return;
    }
    if (this.stilled) this.unstill();
    this.prevT = this.t;
    this.t += dt;
    switch (this.phase) {
      case 'wait':
        if (this.live) this.go('dig');
        break;
      case 'dig':
        this.dig();
        break;
      case 'pull':
        if (this.t > T_PULL) this.go('show');
        break;
      case 'show':
        if (this.t > T_SHOW) this.go('slide');
        break;
      case 'slide':
        if (this.t > T_SLIDE) this.go('look');
        break;
      case 'look':
        if (this.t > T_LOOK) this.go('toss');
        break;
      case 'toss':
        if (this.t > T_TOSS) this.go('land');
        break;
      case 'land':
        if (this.t > T_LAND) this.go('file');
        break;
      case 'file':
        if (this.at(T_BACK)) this.putBack();
        if (this.t > T_FILE) {
          this.cycle++;
          this.go('dig');
        }
        break;
    }
    this.beats(s);
    this.placeHero(s);
    this.placeDisc(s);
    this.stepSleeves(dt);
    this.placeTabs();
    this.looks();
  }

  /** flicking through: forward one at a time until the one he wants faces him */
  private dig() {
    const t = this.t;
    if (t < T_APPROACH) {
      this.flick = 0;
      this.flickT = -1;
    } else {
      const i = Math.floor((t - T_APPROACH) / FL);
      if (i < this.pick) {
        const f = t - T_APPROACH - i * FL;
        this.flick = i;
        this.flickT = f;
        if (f >= GRAB && this.flicked <= i) {
          this.flicked = i + 1;
          this.tiltTo[i] = LEAN + 0.025 * (((i * 7) % 3) - 1);
          this.tiltV[i] += 2.2;
        }
      } else {
        this.flick = this.pick;
        this.flickT = -1;
        // found it; if its cover is still on its way, he looks a moment longer
        const end = T_APPROACH + this.pick * FL;
        const waiting = this.album?.state === 'loading' && t < end + 1.6;
        if (t > end + 0.25 && !waiting) this.go('pull');
      }
    }
    // his fingers: on the top edge of the record he is on, then up and on to the next
    this.topOf(this.flick, _p);
    if (this.flickT >= 0) {
      const f = this.flickT;
      const k = smooth((f - 0.27) / 0.15);
      if (k > 0) _p.lerp(this.topOf(Math.min(this.flick + 1, N - 1), _v), k);
      _p.y += 0.014 * Math.sin(Math.PI * clamp01((f - 0.27) / 0.15));
      this.pinch = env(f, 0.07, GRAB, 0.24, 0.3);
    } else this.pinch = 0;
    this.digAt.copy(_p);
  }

  /** the deck: the old record runs out while he shows the new one; the new one starts when it lands */
  private beats(s: Studio) {
    const d = s.deck!;
    const a = s.actor!;
    if (this.phase === 'show') {
      // the needle comes up where it is (swung home, the arm would lie across the crate)
      if (this.at(0.45)) d.armLift.target = 0.09;
      if (this.at(0.6)) {
        this.playing = false;
        d.labelColor.target = 0;
        if (!this.isLeaving) a.nod.target = 0;
      }
    } else if (this.phase === 'land') {
      if (this.at(0)) s.engine.cam.kick(0.1);
      if (this.at(T_MERGE)) this.merge(s);
      if (this.at(1.2)) {
        d.armLift.target = 0;
        this.playing = true;
        s.letters?.bounce(0.55, false, 0.15);
        if (!this.isLeaving) a.nod.target = 0.8;
      }
      if (this.at(1.9) || this.at(2.4)) this.note(s);
    }
    if (this.playing) {
      d.motor = true;
      d.pitch = 1;
      d.hold = 0;
    } else {
      d.motor = false;
      d.hold = 0.5;
    }
    d.scratch = 0;
  }

  /** the small record sinks into the label, which takes its art (and its colour) */
  private merge(s: Studio) {
    this.disc.visible = false;
    if (this.isLeaving || !this.album) return;
    const d = s.deck!;
    this.paintLabel(this.album, FACE_YAW + d.angle);
    d.labelColor.snap(1);
  }

  private note(s: Studio) {
    if (this.isLeaving) return;
    s.deck!.socket('socket_stylus', _p);
    _p.y += 0.03;
    s.notes?.spawn(_p, _v.set((Math.random() - 0.5) * 0.1, 0.18 + Math.random() * 0.06, 0.05), { orange: false, life: 2 });
  }

  /** the sleeve goes back in; the ones he flicked forward fall back after it */
  private putBack() {
    this.out = -1;
    this.tilt[this.pick] = 0;
    this.tiltTo[this.pick] = 0;
    this.tiltV[this.pick] = 0.6;
    this.tiltV[Math.min(N - 1, this.pick + 1)] += 0.8;
    this.bumpV -= 0.22;
    this.cascadeT = 0;
  }

  /** a point in the crate's own frame, in the world */
  private inCrate(x: number, y: number, z: number, out: THREE.Vector3) {
    out.set(x, y, z).applyQuaternion(CRATE_Q).add(CRATE);
    out.y += this.bump;
    return out;
  }

  /** bottom centre of record i standing in the crate (world) */
  private slot(i: number, out: THREE.Vector3) {
    return this.inCrate(xl(i), FLOOR, this.zo[i], out);
  }

  /** the top edge of record i as it leans now, where his fingers go: towards the back, over its far side */
  private topOf(i: number, out: THREE.Vector3) {
    const a = this.tilt[i];
    return this.inCrate(xl(i) - SL * Math.sin(a) + 0.004, FLOOR + SL * Math.cos(a) + 0.004, this.zo[i] - 0.04, out);
  }

  heroPoint(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyQuaternion(this.heroQ).add(this.heroP);
  }

  heroDir(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyQuaternion(this.heroQ);
  }

  discPoint(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyQuaternion(this.discQ).add(this.discP);
  }

  discDir(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyQuaternion(this.discQ);
  }

  /** where the sleeve is: out of the crate, beside his face, in front of him, on show, and back */
  private placeHero(s: Studio) {
    const t = this.t;
    let show = true;
    const yawIn = YAW_IN + CRATE_YAW + this.yo[this.pick];
    switch (this.phase) {
      case 'pull': {
        this.slot(this.pick, _a);
        const up = PULL_UP(t);
        const dip = -0.006 * env(t, 0.04, 0.12, 0.14, 0.22);
        _a.addScaledVector(_v.set(-1, 0, 0).applyQuaternion(CRATE_Q), 0.012 * up);
        this.heroP.set(_a.x, _a.y + dip + LIFT * up, _a.z);
        _e.set(0, yawIn, 0, 'YXZ');
        break;
      }
      case 'show': {
        this.slot(this.pick, _a).add(_v.set(-0.012, 0, 0).applyQuaternion(CRATE_Q));
        _a.y += LIFT;
        _b.copy(_a).lerp(BESIDE, 0.5).add(_v.set(0.04, 0.07, -0.03));
        bez2(_a, _b, BESIDE, SHOW_K(t), this.heroP);
        const wig = env(t, 1.05, 1.2, 1.45, 1.65);
        _e.set(-0.05, mix(yawIn, FACE_YAW, smooth((t - 0.08) / 0.8)), 0.07 * Math.sin((t - 1.05) * 14) * wig, 'YXZ');
        break;
      }
      case 'slide': {
        _b.copy(BESIDE).lerp(FRONT_P, 0.5).add(_v.set(0, 0.03, 0.03));
        bez2(BESIDE, _b, FRONT_P, smooth(t / 0.55), this.heroP);
        _e.set(-0.05, FACE_YAW, 0, 'YXZ');
        break;
      }
      case 'look': {
        _b.set(mix(FRONT_P.x, SHELF.x, 0.45), 0.6, -0.2);
        bez2(FRONT_P, _b, SHELF, smooth((t - 0.2) / 0.85), this.heroP);
        const k = smooth((t - 0.6) / 0.45);
        _e.set(mix(-0.05, SHELF_LEAN, k), mix(FACE_YAW, SHELF_YAW, k), 0, 'YXZ');
        break;
      }
      case 'toss':
      case 'land':
        this.heroP.copy(SHELF);
        _e.set(SHELF_LEAN, SHELF_YAW, 0, 'YXZ');
        break;
      case 'file': {
        this.slot(this.pick, _a);
        _b.copy(_a).add(_v.set(0, LIFT, 0));
        if (t < 0.75) {
          const k = smooth(t / 0.75);
          _w.set(mix(SHELF.x, _b.x, 0.5), _b.y + 0.04, mix(SHELF.z, _b.z, 0.5));
          bez2(SHELF, _w, _b, k, this.heroP);
          _e.set(SHELF_LEAN * (1 - k), mix(SHELF_YAW, yawIn, k), 0, 'YXZ');
        } else {
          const k = clamp01((t - 0.75) / (T_BACK - 0.75));
          this.heroP.copy(_b).lerp(_a, k * k);
          _e.set(0, yawIn, 0, 'YXZ');
        }
        if (t >= T_BACK) show = false;
        break;
      }
      default:
        show = false;
    }
    if (this.stillPose) {
      this.heroP.copy(FRONT_P);
      _e.set(-0.05, FACE_YAW, 0, 'YXZ');
      show = true;
    }
    this.heroQ.setFromEuler(_e);
    const h = this.hero;
    h.visible = show;
    if (!show) return;
    h.position.copy(this.heroP);
    h.quaternion.copy(this.heroQ);
    h.scale.setScalar(Math.max(0.001, this.fade));
    // the cover's colour arrives as it turns to you
    this.heroPoint(0, SL / 2, 0, _a);
    const facing = this.heroDir(0, 0, 1, _v).dot(_w.copy(s.visitor).sub(_a).normalize());
    this.heroFront.uniforms.uSat.value = smooth((facing - 0.25) / 0.5);
  }

  /** the small record: out of the sleeve, held up, thrown, landed, and merged into the label */
  private placeDisc(s: Studio) {
    const t = this.t;
    let on = false;
    let sx = 1;
    let sy = 1;
    const psi = (tt: number) => FACE_YAW - SPIN * (T_TOSS - tt);
    switch (this.phase) {
      case 'slide': {
        // (placed even before it shows, so his hand can go to it)
        const k = smooth((t - 0.6) / 0.6);
        on = t >= 0.6;
        this.heroPoint(-OUT_X * k, SL / 2, 0, this.discP);
        this.discQ.copy(this.heroQ).multiply(X_UP);
        const k2 = smooth((t - 1.2) / 0.3);
        if (k2 > 0) {
          this.discP.lerp(D_LOOK, k2);
          this.discQ.slerp(this.lookQ, k2);
        }
        break;
      }
      case 'look':
        on = true;
        this.discP.copy(D_LOOK);
        this.discP.y += 0.004 * Math.sin(t * 3.1);
        this.discQ.copy(this.lookQ);
        break;
      case 'toss':
        on = true;
        if (t < 0.45) {
          // flat in his hand, wound up across him
          const k = smooth(t / 0.45);
          _b.copy(D_LOOK).lerp(D_WIND, 0.5).add(_v.set(0.02, -0.03, -0.02));
          bez2(D_LOOK, _b, D_WIND, k, this.discP);
          _e.set(0, psi(0.45), 0, 'YXZ');
          _q.setFromEuler(_e);
          this.discQ.copy(this.lookQ).slerp(_q, k);
        } else if (t < T_RELEASE) {
          // the flick
          const k = (t - 0.45) / (T_RELEASE - 0.45);
          bez2(D_WIND, D_CTRL, D_REL, k * k, this.discP);
          _e.set(-0.1 * k, psi(t), 0.12 * k, 'YXZ');
          this.discQ.setFromEuler(_e);
        } else {
          // in the air, down onto the spindle
          const u = clamp01((t - T_RELEASE) / (T_TOSS - T_RELEASE));
          this.landing(s, this.landAt);
          _a.copy(D_REL).add(_v.set(0, 0.09, 0.12));
          _b.copy(this.landAt).add(_v.set(0, 0.1, 0));
          bez3(D_REL, _a, _b, this.landAt, u, this.discP);
          _e.set(-0.1 * (1 - u), psi(t), 0.12 * (1 - u), 'YXZ');
          this.discQ.setFromEuler(_e);
        }
        break;
      case 'land':
        if (t < T_MERGE) {
          on = true;
          this.landing(s, this.landAt);
          // a wobble, like a coin settling, and a little hop
          const wob = (1 - Math.exp(-40 * t)) * Math.exp(-6 * t);
          const hop = 0.007 * Math.abs(Math.sin(t * 16)) * Math.exp(-11 * t);
          const k = smooth((t - 0.45) / (T_MERGE - 0.45));
          this.discP.copy(this.landAt);
          this.discP.y += hop - 0.0013 * k;
          _e.set(0.12 * wob * Math.sin(t * 34), FACE_YAW, 0.12 * wob * Math.cos(t * 34), 'YXZ');
          this.discQ.setFromEuler(_e);
          sx = mix(1, LABEL_R / DISC_R, k);
          sy = mix(1, 0.3, k);
        }
        break;
      default:
        break;
    }
    if (this.stillPose) {
      on = true;
      this.heroPoint(-OUT_X * 0.55, SL / 2, 0, this.discP);
      this.discQ.copy(this.heroQ).multiply(X_UP);
    }
    const g = this.disc;
    g.visible = on;
    if (!on) return;
    g.position.copy(this.discP);
    g.quaternion.copy(this.discQ);
    const f = Math.max(0.001, this.fade);
    g.scale.set(sx * f, sy * f, sx * f);
  }

  /** the small record resting on the label, on the spindle */
  private landing(s: Studio, out: THREE.Vector3) {
    return s.deck!.toWorld(-0.16, LABEL_TOP + DISC_H / 2 + 0.0004, 0.01, out);
  }

  /** the records lean on springs: flicked forward, jostled, and back upright in a cascade */
  private stepSleeves(dt: number) {
    const h = Math.min(dt, 1 / 30);
    if (this.cascadeT >= 0) {
      this.cascadeT += dt;
      for (let i = this.pick - 1, n = 0; i >= 0; i--, n++) {
        if (this.tiltTo[i] !== 0 && this.cascadeT > 0.05 + n * 0.065) {
          this.tiltTo[i] = 0;
          this.tiltV[i] -= 3.4;
        }
      }
      if (this.cascadeT > 0.05 + this.pick * 0.065 + 0.6) this.cascadeT = -1;
    }
    for (let i = 0; i < N; i++) {
      const x = this.tilt[i] - this.tiltTo[i];
      this.tiltV[i] += (-240 * x - 15 * this.tiltV[i]) * h;
      this.tilt[i] += this.tiltV[i] * h;
    }
    this.bumpV += (-this.bump * 900 - this.bumpV * 30) * h;
    this.bump += this.bumpV * h;
    this.box.position.y = this.bump;
    this.placeSleeves();
  }

  private placeSleeves() {
    let a = 0;
    let b = 0;
    for (let i = 0; i < N; i++) {
      if (i === this.out) _m.makeScale(0.0001, 0.0001, 0.0001);
      else {
        _e.set(this.tilt[i], YAW_IN + this.yo[i], 0, 'YXZ');
        _q.setFromEuler(_e);
        _m.compose(_p.set(xl(i), FLOOR, this.zo[i]), _q, ONE);
      }
      if (i % 2 === 0) this.sleevesA.setMatrixAt(a++, _m);
      else this.sleevesB.setMatrixAt(b++, _m);
    }
    this.sleevesA.instanceMatrix.needsUpdate = true;
    this.sleevesB.instanceMatrix.needsUpdate = true;
  }

  /** orange on the edge his hand is on: it moves from record to record, then rides out on the one he pulls */
  private placeTabs() {
    let on = -1;
    let k = 0;
    if (this.phase === 'dig' && this.t >= T_APPROACH) {
      if (this.flickT >= 0) {
        on = this.flickT < 0.32 ? this.flick : Math.min(this.flick + 1, N - 1);
        k = 1 - 0.92 * env(this.flickT, 0.27, 0.31, 0.33, 0.38);
      } else {
        on = this.pick;
        k = 1;
      }
    }
    const tab = this.crateTab;
    tab.visible = on >= 0 && k > 0.01;
    if (tab.visible) {
      _e.set(this.tilt[on], YAW_IN + this.yo[on], 0, 'YXZ');
      _q.setFromEuler(_e);
      tab.position.set(xl(on), FLOOR, this.zo[on]).add(_v.set(0, SL - 0.0015, 0).applyQuaternion(_q));
      tab.quaternion.copy(_q);
      tab.scale.set(1, k, 1);
    }
    let kh = 0;
    if (this.phase === 'pull') kh = 1;
    else if (this.phase === 'show') kh = 1 - smooth((this.t - 0.2) / 0.4);
    this.heroTab.visible = kh > 0.01 && this.hero.visible;
    this.heroTab.scale.set(1, Math.max(0.01, kh), 1);
  }

  private looks() {
    const i = Math.min(this.flicked, N - 1);
    this.inCrate(xl(i) - 0.02, FLOOR + SL * 0.55, 0, this.crateLook);
    this.heroPoint(0, SL * 0.5, 0, this.heroLook);
    this.discLook.copy(this.discP);
  }

  /** reduced motion: everything at once and held: the record out of its sleeve, on show, its art on the deck */
  private still(s: Studio) {
    const d = s.deck!;
    if (!this.stilled) {
      this.stilled = true;
      this.stillPose = true;
      this.phase = 'wait';
      this.tilt.fill(0);
      this.tiltV.fill(0);
      this.tiltTo.fill(0);
      this.flicked = 0;
      this.cascadeT = -1;
      if (!this.album) this.album = this.nowAlbum() ?? this.nextFav();
      load(this.album, this.ready);
      this.pick = 5;
      this.out = this.pick;
      this.paintHero(this.album);
      if (!this.isLeaving) {
        this.paintLabel(this.album, FACE_YAW + d.angle);
        d.labelColor.snap(1);
        // the needle on the new record (home, the arm would lie across the crate)
        d.armYaw.snap(d.playYaw(0.27));
        d.armLift.snap(0);
        const a = s.actor!;
        a.stop();
        a.lookAt(s.visitor, 9, Infinity, 1);
        this.face('delighted');
        a.nod.target = 0;
      }
      this.playing = false;
    }
    d.motor = false;
    d.speed = 0;
    d.hold = 0;
    this.placeHero(s);
    this.placeDisc(s);
    this.placeTabs();
    this.looks();
  }

  private unstill() {
    this.stilled = false;
    this.stillPose = false;
    this.out = -1;
    this.phase = 'wait';
    this.t = 0;
    this.playing = true;
    const d = this.s.deck!;
    d.armYaw.target = d.playYaw(0.27);
    d.labelColor.target = 0;
  }

  protected onGone() {
    this.pinch = 0;
    this.hero.visible = false;
    this.disc.visible = false;
  }
}

export const crate = new Digging();

// ------------------------------------------------------------- his motion

const _h = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const _pole = new THREE.Vector3();
const pole = (a: Actor, x: number, y: number, z: number) => _pole.set(a.root.position.x + x, y, a.root.position.z + z);
const UP = v3(0, 1, 0);

/** hands at rest on the back of the deck, either side of the record */
function restLeft(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.set(0.075, TOP + 0.002, -0.335);
  placeHand(p, a, 'L', _h, _f.set(-0.15, -0.1, 1), DOWN, pole(a, 0.75, 0.55, -0.9), w, 0.024);
  p.grip('L', 0.2, 0.3, 0.12, w);
}

function restRight(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.set(-0.1, TOP + 0.002, -0.338);
  placeHand(p, a, 'R', _h, _f.set(0.15, -0.1, 1), DOWN, pole(a, -0.75, 0.55, -0.9), w, 0.024);
  p.grip('R', 0.2, 0.3, 0.12, w);
}

/** his left hand in the crate, fingertips on the top edge of the record he is on */
function digHand(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  placeHand(p, a, 'L', crate.digAt, _f.set(0.55, -0.75, 0.35), DOWN, pole(a, 0.85, 0.5, -0.75), w, 0.018);
  const k = crate.pinch;
  p.grip('L', 0.4 + 0.4 * k, 0.5 + 0.35 * k, 0.3 + 0.3 * k, w);
}

/** pinching the sleeve's top edge from above */
function topGrip(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  crate.heroPoint(0.012, SL + 0.003, 0, _h);
  placeHand(p, a, 'L', _h, _f.set(0.1, -0.6, 1), DOWN, pole(a, 0.85, 0.5, -0.75), w, 0.014);
  p.grip('L', 0.55, 0.75, 0.6, w);
}

/** holding the sleeve from behind by an edge: `u` 0 the edge by his face, 1 the far one */
function sideGrip(p: Pose, a: Actor, u: number, w: number) {
  if (w <= 0.0001) return;
  crate.heroPoint(mix(-SL / 2 + 0.03, SL / 2 - 0.03, u), SL * mix(0.3, 0.42, u), -ST / 2 - 0.004, _h);
  crate.heroDir(mix(0.25, 0.6, u), 1, 0, _f);
  crate.heroDir(0, 0, 1, _n);
  placeHand(p, a, 'L', _h, _f, _n, pole(a, 0.9, 0.45, -0.7), w, 0.014);
  p.grip('L', 0.35, 0.5, 0.45, w);
}

/** his right hand on the small record's rim, from behind */
function discGrip(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  crate.discPoint(-DISC_R + 0.012, -DISC_H / 2 - 0.003, 0, _h);
  crate.discDir(1, 0, 0, _f);
  crate.discDir(0, 1, 0, _n);
  placeHand(p, a, 'R', _h, _f, _n, pole(a, -0.85, 0.45, -0.7), w, 0.012);
  p.grip('R', 0.45, 0.6, 0.5, w);
}

/** flat in his hand for the throw: fingers under the rim nearest him, thumb on top */
function throwGrip(p: Pose, a: Actor, w: number) {
  if (w <= 0.0001) return;
  _h.copy(crate.discP).add(_f.set(0.006, -DISC_H / 2 - 0.002, -DISC_R + 0.016));
  placeHand(p, a, 'R', _h, _f.set(0.1, 0, 1), UP, pole(a, -0.85, 0.4, -0.7), w, 0.012);
  p.grip('R', 0.4, 0.55, 0.65, w);
}

/** after letting go: the arm follows through, the hand turning over and opening */
function flingHand(p: Pose, a: Actor, k: number, w: number) {
  if (w <= 0.0001) return;
  _h.copy(D_REL).add(_f.set(0.006, -DISC_H / 2 - 0.002, -DISC_R + 0.016)).lerp(FOLLOW, k);
  _f.set(mix(0.1, 0.05, k), mix(0, -0.25, k), 1);
  _n.set(0, 1, 0).lerp(DOWN, k);
  if (_n.lengthSq() < 0.01) _n.set(-1, 0, 0);
  placeHand(p, a, 'R', _h, _f, _n, pole(a, -0.8, 0.42, -0.62), w, mix(0.012, 0.02, k));
  p.grip('R', mix(0.4, 0.06, k), mix(0.55, 0.1, k), mix(0.65, 0.1, k), w);
}

/** a small fist pump */
function pumpHand(p: Pose, a: Actor, k: number, w: number) {
  if (w <= 0.0001) return;
  _h.set(-0.2, 0.63 - 0.045 * k, -0.37);
  placeHand(p, a, 'R', _h, _f.set(0, 1, 0.25), _n.set(1, 0, 0), pole(a, -0.8, 0.35, -0.6), w, 0.02);
  p.grip('R', 1, 1, 0.9, w);
}

function aboutStance(p: Pose, a: Actor) {
  p.eyeLead = 0.85;
  p.add('spine', 5, 0, 0);
  p.add('chest', 3, 0, 0);
  p.add('neck', -2, 0, 0);
  if (crate.stillPose) {
    // showing you the record, half out of its sleeve
    sideGrip(p, a, 1, 1);
    discGrip(p, a, 1);
    p.add('chest', -3, 4, 0);
    p.add('head', 0, 0, 4);
    return;
  }
  restLeft(p, a, 1);
  restRight(p, a, 1);
}

// -------------------------------------------------------------------- clips

const DIG_CLIP: Clip = {
  name: 'about.dig',
  duration: 9,
  fadeIn: 0.3,
  fadeOut: 0.25,
  secondary: 0.85,
  events(_t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(crate.crateLook, 6, 9, 1);
      crate.face('focus');
    }
  },
  pose(_t, p, w, a) {
    digHand(p, a, w);
    p.root.x += 0.025 * w;
    p.add('spine', 3, 5, 0, w);
    p.add('chest', 3, 4, -2, w);
  },
};

const PULL_CLIP: Clip = {
  name: 'about.pull',
  duration: T_PULL,
  fadeIn: 0.15,
  fadeOut: 0.3,
  secondary: 0.4,
  events(_t, prev, a) {
    if (prev <= 0.0001) {
      a.lookAt(crate.heroLook, 7, 2, 1);
      crate.face('delighted');
    }
  },
  pose(t, p, w, a) {
    const k = smooth(t / 0.12);
    digHand(p, a, w * (1 - k));
    topGrip(p, a, w * k);
    const yank = env(t, 0.14, 0.3, 0.45, 0.75);
    p.add('spine', -3 * yank, 6, 0, w);
    p.add('chest', -4 * yank, 4, 0, w);
    p.root.z -= 0.01 * yank * w;
    p.setFace('wide', 0.3 * env(t, 0, 0.1, 0.3, 0.5), w);
  },
};

const SHOW_CLIP: Clip = {
  name: 'about.show',
  duration: T_SHOW,
  fadeIn: 0.2,
  fadeOut: 0.3,
  secondary: 0.4,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(crate.heroLook, 7, 0.8, 1);
      crate.face('delighted');
    }
    if (at(0.8)) {
      a.lookAt(s.visitor, 8, 0.85, 1);
      crate.face('smug');
    }
    if (at(1.6)) {
      a.lookAt(crate.heroLook, 6, 1, 1);
      crate.face('content');
    }
  },
  pose(t, p, w, a) {
    // turned by its top edge, then held from behind beside his face
    const k = smooth((t - 0.85) / 0.3);
    topGrip(p, a, w * (1 - k));
    sideGrip(p, a, 0, w * k);
    const proud = env(t, 0.4, 0.8, 1.6, 1.9);
    p.add('chest', -4 * proud, 6 * proud, 3 * proud, w);
    p.add('head', 0, 0, 5 * proud, w);
    const shim = env(t, 1.05, 1.15, 1.5, 1.65);
    p.addPair('shoulder', 0, 0, 2.5 * Math.sin((t - 1.05) * 14) * shim, w);
  },
};

const SLIDE_CLIP: Clip = {
  name: 'about.slide',
  duration: T_SLIDE,
  fadeIn: 0.25,
  fadeOut: 0.3,
  secondary: 0.4,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(crate.heroLook, 7, 0.7, 1);
      crate.face('content');
    }
    if (at(0.6)) {
      a.lookAt(crate.discLook, 8, 1.2, 1);
      crate.face('focus');
    }
    if (at(1.15)) crate.face('delighted');
  },
  pose(t, p, w, a) {
    sideGrip(p, a, smooth(t / 0.55), w);
    discGrip(p, a, w * smooth((t - 0.3) / 0.3));
  },
};

/** the small record, the giant one, the small one, the giant one, you */
const LOOK_CLIP: Clip = {
  name: 'about.look',
  duration: T_LOOK,
  fadeIn: 0.2,
  fadeOut: 0.3,
  secondary: 0.35,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(crate.discLook, 8, 0.45, 1);
      crate.face('delighted');
    }
    if (at(0.42)) {
      a.lookAt(crate.recordLook, 8, 0.3, 1);
      crate.face('focus');
    }
    if (at(0.72)) {
      a.lookAt(crate.discLook, 8, 0.25, 1);
      crate.face('surprised');
    }
    if (at(0.95)) {
      a.lookAt(crate.recordLook, 9, 0.35, 1);
      a.blink(true);
    }
    if (at(1.32)) {
      a.lookAt(s.visitor, 9, 0.5, 1);
      crate.face('deadpan');
    }
  },
  pose(t, p, w, a) {
    // the left hand stands the empty sleeve against the crate, cover out
    const g = smooth(t / 0.22);
    const rel = smooth((t - 1.15) / 0.3);
    sideGrip(p, a, 1, w * (1 - g));
    topGrip(p, a, w * g * (1 - rel));
    const lean = env(t, 0.25, 0.7, 1.0, 1.4);
    p.root.z += 0.03 * lean * w;
    p.add('spine', 6 * lean, 6 * lean, 0, w);
    // the right one holds the small record up
    discGrip(p, a, w);
    const take = env(t, 0.95, 1.0, 1.05, 1.2);
    p.add('head', -4 * take, 0, 0, w);
    p.setFace('browUp', 0.6 * env(t, 0.7, 0.8, 1.2, 1.4), w);
  },
};

const TOSS_CLIP: Clip = {
  name: 'about.toss',
  duration: T_TOSS,
  fadeIn: 0.15,
  fadeOut: 0.3,
  secondary: 0.3,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(crate.recordLook, 8, 0.6, 1);
      crate.face('determined');
    }
    if (at(T_RELEASE)) a.lookAt(crate.discLook, 9, 0.8, 1);
  },
  pose(t, p, w, a) {
    if (t < T_RELEASE) {
      const k = smooth((t - 0.05) / 0.3);
      discGrip(p, a, w * (1 - k));
      throwGrip(p, a, w * k);
    } else flingHand(p, a, smooth((t - T_RELEASE) / 0.2), w);
    // wound up towards his left, then unwound into the throw
    const wind = env(t, 0.05, 0.45, 0.47, 0.62);
    const thr = env(t, 0.5, 0.62, 0.75, 1.1);
    p.add('chest', 2 * wind, 10 * wind - 12 * thr, 0, w);
    p.add('spine', 3 * thr, 5 * wind - 6 * thr, 0, w);
    p.root.z += 0.015 * thr * w;
  },
};

const LAND_CLIP: Clip = {
  name: 'about.land',
  duration: T_LAND,
  fadeIn: 0.2,
  fadeOut: 0.5,
  secondary: 0.6,
  events(t, prev, a) {
    const s = a.ctx as Studio;
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(crate.recordLook, 9, 0.85, 1);
      crate.face('surprised');
    }
    if (at(0.85)) {
      a.lookAt(s.visitor, 9, 0.8, 1);
      crate.face('smug');
    }
    if (at(1.75)) {
      crate.face('vibing');
      a.lookAt(crate.recordLook, 4, 1.4, 0.6);
    }
    if (at(3.0)) crate.face('content');
  },
  pose(t, p, w, a) {
    // out from the throw, a small fist pump, then back to the deck
    flingHand(p, a, 1, w * (1 - smooth((t - 0.75) / 0.2)));
    const pump = env(t, 0.75, 0.95, 1.35, 1.6);
    pumpHand(p, a, Math.abs(Math.sin((t - 0.95) * 9)) * smooth((t - 0.95) / 0.1), w * pump);
    const look = env(t, 0, 0.12, 0.6, 0.9);
    p.add('spine', 5 * look, 0, 0, w);
    p.add('chest', 4 * look, 0, 0, w);
    p.setFace('wide', 0.6 * look, w);
    p.setFace('o', 0.6 * look, w);
  },
};

const FILE_CLIP: Clip = {
  name: 'about.file',
  duration: T_FILE,
  fadeIn: 0.25,
  fadeOut: 0.35,
  secondary: 0.5,
  events(t, prev, a) {
    const at = (x: number) => prev < x && t >= x;
    if (prev <= 0.0001) {
      a.lookAt(crate.heroLook, 6, 1.1, 1);
      crate.face('content');
    }
    if (at(T_BACK)) a.lookAt(crate.crateLook, 5, 0.6, 1);
  },
  pose(t, p, w, a) {
    topGrip(p, a, w * (1 - smooth((t - T_BACK) / 0.25)));
    const lean = env(t, 0, 0.3, 0.5, 0.9);
    p.root.z += 0.03 * lean * w;
    p.add('spine', 6 * lean, 6 * lean, 0, w);
  },
};

export const ABOUT_CLIPS: Record<string, Clip> = {
  dig: DIG_CLIP,
  pull: PULL_CLIP,
  show: SHOW_CLIP,
  slide: SLIDE_CLIP,
  look: LOOK_CLIP,
  toss: TOSS_CLIP,
  land: LAND_CLIP,
  file: FILE_CLIP,
};

export function aboutEnter(s: Studio, instant: boolean) {
  const d = s.deck!;
  const a = s.actor!;
  d.motor = true;
  d.pitch = 1;
  d.hold = 0;
  d.scratch = 0;
  d.armYaw.target = d.playYaw(0.27);
  d.armLift.target = 0;
  if (instant) {
    d.armYaw.snap(d.armYaw.target);
    d.armLift.snap(0);
  }
  d.labelColor.target = 0;
  d.stylusColor.target = 0;
  d.paintLabel(LABEL);
  s.letters!.show('ABOUT ME', instant ? { instant: true } : { from: 'center', spin: 0.5, stagger: 0.04, delay: 0.12 });
  a.stop();
  a.stance = (p, a2) => aboutStance(p, a2);
  a.nod.target = 0.5;
  a.tap.target = 0;
  a.sway.target = 0.3;
  a.express('content');
}

export function aboutExit(s: Studio) {
  const d = s.deck!;
  d.pitch = 1;
  d.hold = 0;
  d.motor = true;
  d.scratch = 0;
  d.armYaw.target = 0;
  d.armLift.target = 0;
  d.labelColor.target = 1;
  d.stylusColor.target = 1;
  s.actor!.stop();
  s.actor!.express('content');
}
