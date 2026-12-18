import * as THREE from 'three';
import type { Engine } from './engine';
import { EXPERIENCE } from '@/content/experience';
import { PROJECTS } from '@/content/projects';

/**
 * Things that pass in front of the lens between chapters, drawn in the
 * engine's foreground pass (after the frame, so nothing in the room can cut
 * through them).
 *
 * - The page: from the experience side to the projects side (and back) a
 *   card lifts off the record and flies at the camera. While it covers the
 *   view the chapter changes underneath; then it flies on past the lens. It
 *   is the tracklist of the side you are going to, taken from the content,
 *   cut to the screen's shape so that it can still be read while it covers
 *   it. Two can be in the air at once: one leaving while the next arrives.
 * - The sleeve: from one project to the next, a record sleeve slides across
 *   the frame with the next title on it and its record trailing out. Ahead of
 *   it the old frame still shows (the engine's edge wipe); behind it, the new
 *   scene, already in its own light or dark.
 */

/** the card's long side */
const PAGE = 0.34;
const PAGE_IN = 0.3;
const PAGE_HOLD = 0.08;
const PAGE_OUT = 0.36;
/** how far the card overfills the screen while it covers it */
const COVER_MARGIN = 1.12;

const SLEEVE = 0.17;
/** seconds to cross; the engine's edge wipe takes as long */
const SLEEVE_T = 0.8;
/** the sleeve is as tall as the screen, unless that would make it wider than this share of it */
const SLEEVE_MAX_W = 0.72;
/** the record sits this far towards the trailing edge (in sleeve widths), and is this big */
const DISC_OFFSET = 0.3;
const DISC_R = 0.47;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const easeIn = (x: number) => {
  const t = clamp01(x);
  return t * t * t;
};

function cssFont(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback;
  const f = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return f ? `${f}, ${fallback}` : fallback;
}

/** a point at NDC (nx, ny) and view depth d in front of the camera (lens shift included), in world space */
function lensPoint(cam: THREE.PerspectiveCamera, nx: number, ny: number, d: number, out: THREE.Vector3) {
  const e = cam.projectionMatrix.elements;
  out.set(((nx + e[8]) * d) / e[0], ((ny + e[9]) * d) / e[5], -d);
  return out.applyMatrix4(cam.matrixWorld);
}

/** fit a font size so `text` is at most `max` wide */
function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number, min: number) {
  g.font = `${weight} ${size}px ${family}`;
  while (g.measureText(text).width > max && size > min) {
    size -= 1;
    g.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

export type Side = 'A' | 'B';

/** one tracklist card in flight */
class Card {
  readonly group = new THREE.Group();
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private tex: THREE.CanvasTexture | null = null;
  /** seconds since it left the record; negative when idle */
  t = -1;
  private covered: (() => void) | null = null;
  private readonly from = new THREE.Vector3();
  private coverD = 0.4;
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();
  private readonly _v = new THREE.Vector2();
  private side: Side = 'A';
  private light = true;
  private aspect = 1;

  constructor(private readonly engine: Engine) {
    this.sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
    );
    this.group.add(this.sheet);
    this.group.visible = false;
  }

  get active() {
    return this.t >= 0;
  }

  /** on its way in, not yet covering the view */
  get arriving() {
    return this.covered !== null;
  }

  start(cam: THREE.PerspectiveCamera, record: THREE.Vector3, side: Side, light: boolean, onCover: () => void) {
    // the card has the screen's own shape, so at the lens it just covers it
    const aspect = Math.max(0.4, Math.min(2.6, cam.aspect));
    const w = aspect >= 1 ? PAGE : PAGE * aspect;
    const h = aspect >= 1 ? PAGE / aspect : PAGE;
    this.side = side;
    this.light = light;
    this.aspect = aspect;
    this.draw(side, light, aspect);
    this.sheet.scale.set(w, h, 1);
    const ndc = record.clone().project(cam);
    const depth = -record.clone().applyMatrix4(cam.matrixWorldInverse).z;
    this.from.set(ndc.x, ndc.y, Math.max(0.5, depth));
    this.coverD = ((h / 2) * cam.projectionMatrix.elements[5]) / COVER_MARGIN;
    this.t = 0;
    this.covered = onCover;
    this.group.visible = true;
    this.update(cam, 0);
  }

  /** reprint it for somewhere else (the visitor changed course while it was in the air) */
  restyle(side: Side | null, light: boolean) {
    const to = side ?? this.side;
    if (to === this.side && light === this.light) return;
    this.side = to;
    this.light = light;
    this.draw(to, light, this.aspect);
  }

  stop() {
    this.t = -1;
    this.covered = null;
    this.group.visible = false;
  }

  update(cam: THREE.PerspectiveCamera, dt: number) {
    if (this.t < 0) return;
    this.t += dt;
    const k = clamp01(this.t / PAGE_IN);
    if (k >= 1 && this.covered) {
      const f = this.covered;
      this.covered = null;
      f();
    }
    const out = clamp01((this.t - PAGE_IN - PAGE_HOLD) / PAGE_OUT);
    if (out >= 1) {
      this.t = -1;
      this.group.visible = false;
      return;
    }
    // in: from the record, accelerating at the lens; out: on past it, up and to the left
    const o = easeIn(out);
    const nx = this.from.x * (1 - smooth(k)) - 2.7 * o;
    const ny = this.from.y * (1 - smooth(k)) + 1.3 * o;
    const d = this.from.z * Math.pow(this.coverD / this.from.z, easeIn(k)) * (1 - 0.25 * o);
    lensPoint(cam, nx, ny, d, this._p);
    this.group.position.copy(this._p);
    // it starts lying back (as if lifted off the record), squares up to you, then tumbles off
    this._e.set(-1.25 * (1 - smooth(k)) + 0.45 * o, 0.4 * (1 - k) - 0.6 * o, 0.12 * (1 - k) + 0.03 + 0.6 * o);
    this._q.setFromEuler(this._e);
    this.group.quaternion.copy(cam.quaternion).multiply(this._q);
    this.group.scale.setScalar(0.65 + 0.35 * smooth(k));
  }

  /** a canvas of the card's layout size, at a resolution that stays sharp when it fills the screen */
  private canvas(w: number, h: number) {
    const buf = this.engine.renderer.getDrawingBufferSize(this._v);
    const res = Math.min(1.75, Math.max(1, (buf.x * COVER_MARGIN) / w));
    const cw = Math.round(w * res);
    const ch = Math.round(h * res);
    const old = this.tex?.image as HTMLCanvasElement | undefined;
    if (old && old.width === cw && old.height === ch) return old;
    this.tex?.dispose();
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = Math.min(8, this.engine.renderer.capabilities.getMaxAnisotropy());
    this.sheet.material.map = this.tex;
    this.sheet.material.needsUpdate = true;
    return c;
  }

  /**
   * The tracklist of the side it brings, in the light or dark of the chapter
   * it lands on. The chapter's words (page text, above the canvas) appear while
   * it covers the screen: on the left of a wide screen and the bottom of a tall
   * one, so the list keeps to the rest and the words sit on blank card.
   */
  private draw(side: Side, light: boolean, aspect: number) {
    const land = aspect >= 1;
    const w = land ? Math.round(520 * aspect) : 384;
    const h = land ? 520 : Math.round(384 / aspect);
    const c = this.canvas(w, h);
    const g = c.getContext('2d')!;
    g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
    const display = cssFont('--font-archivo', 'system-ui, sans-serif');
    const mono = cssFont('--font-plex-mono', 'ui-monospace, monospace');
    const ink = light ? '#0b0b0b' : '#f3f2ee';
    const rule = light ? '#d6d6d6' : '#2a2a2a';
    g.fillStyle = light ? '#f3f2ee' : '#111111';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rule;
    g.lineWidth = 2;
    g.strokeRect(12, 12, w - 24, h - 24);
    // where a fraction of the screen falls on the card while it covers it
    const m = (COVER_MARGIN - 1) / 2;
    const cx = (f: number) => ((f + m) / COVER_MARGIN) * w;
    const cy = (f: number) => ((f + m) / COVER_MARGIN) * h;
    const bx = land ? cx(0.46) : cx(0.08);
    const bw = (land ? cx(0.93) : cx(0.92)) - bx;
    const by = land ? cy(0.15) : cy(0.1);
    const bh = (land ? cy(0.84) : cy(0.5)) - by;
    g.textBaseline = 'alphabetic';
    const lab = Math.round(Math.min(20, Math.max(13, bh * 0.05)));
    g.fillStyle = '#777777';
    g.font = `600 ${lab}px ${mono}`;
    g.fillText(side === 'B' ? 'SIDE B' : 'SIDE A', bx, by + lab);
    const word = side === 'B' ? 'PROJECTS' : 'EXPERIENCE';
    g.fillStyle = ink;
    const size = fit(g, word, 900, Math.round(Math.min(64, bh * 0.18)), display, bw, 24);
    const wordY = by + lab + 10 + size * 0.78;
    g.fillText(word, bx - size * 0.03, wordY);
    g.fillStyle = '#ff681c';
    g.fillRect(bx, wordY + 14, Math.min(84, bw * 0.2), 6);
    const rows = side === 'B' ? PROJECTS.map((p) => [p.track, p.name]) : EXPERIENCE.map((x) => [x.track, x.org]);
    const top = wordY + 34;
    const step = (by + bh - top) / rows.length;
    const nameSize = Math.round(Math.min(28, step * 0.46));
    const trackSize = Math.round(Math.min(19, step * 0.32));
    const indent = Math.round(trackSize * 2.6);
    rows.forEach(([track, name], i) => {
      const y = top + i * step + step * 0.62;
      g.fillStyle = '#777777';
      g.font = `600 ${trackSize}px ${mono}`;
      g.fillText(track, bx, y);
      g.fillStyle = ink;
      fit(g, name, 700, nameSize, display, bw - indent, 12);
      g.fillText(name, bx + indent, y);
      g.fillStyle = rule;
      g.fillRect(bx, y + step * 0.26, bw, 2);
    });
    this.tex!.needsUpdate = true;
  }

  dispose() {
    this.tex?.dispose();
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
  }
}

export class Transitions {
  private readonly cards: Card[] = [];
  private readonly sleeve = new THREE.Group();
  private readonly sleeveTex: THREE.CanvasTexture;
  private readonly sleeveSides: THREE.MeshBasicMaterial[];
  private readonly disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private sleeveT = -1;
  private dir = 1;
  private wipeId = -1;
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();

  constructor(private readonly engine: Engine) {
    const sc = document.createElement('canvas');
    sc.width = 512;
    sc.height = 512;
    this.sleeveTex = new THREE.CanvasTexture(sc);
    this.sleeveTex.colorSpace = THREE.SRGBColorSpace;
    this.sleeveTex.anisotropy = 4;
    this.sleeveSides = [0, 1, 2, 3, 5].map(() => new THREE.MeshBasicMaterial({ color: '#0b0b0b', toneMapped: false }));
    const s = this.sleeveSides;
    const cover = new THREE.Mesh(new THREE.BoxGeometry(SLEEVE, SLEEVE, 0.004), [
      s[0],
      s[1],
      s[2],
      s[3],
      new THREE.MeshBasicMaterial({ map: this.sleeveTex, toneMapped: false }),
      s[4],
    ]);
    this.sleeve.add(cover);

    // the record, half out of the sleeve on the side it is leaving from
    const dc = document.createElement('canvas');
    dc.width = 256;
    dc.height = 256;
    const g = dc.getContext('2d')!;
    g.fillStyle = '#0b0b0b';
    g.beginPath();
    g.arc(128, 128, 127, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#3a3a3a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(128, 128, 125, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = '#222222';
    g.lineWidth = 2;
    for (let r = 58; r < 120; r += 5) {
      g.beginPath();
      g.arc(128, 128, r, 0, Math.PI * 2);
      g.stroke();
    }
    // a sheen across the grooves
    g.strokeStyle = 'rgba(214, 214, 214, 0.16)';
    g.lineWidth = 26;
    g.beginPath();
    g.arc(128, 128, 88, -2.5, -1.7);
    g.stroke();
    g.beginPath();
    g.arc(128, 128, 88, 0.64, 1.44);
    g.stroke();
    g.fillStyle = '#ff681c';
    g.beginPath();
    g.arc(128, 128, 44, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0b0b0b';
    g.beginPath();
    g.arc(128, 128, 5, 0, Math.PI * 2);
    g.fill();
    const discTex = new THREE.CanvasTexture(dc);
    discTex.colorSpace = THREE.SRGBColorSpace;
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(SLEEVE * DISC_R, 48),
      new THREE.MeshBasicMaterial({ map: discTex, toneMapped: false }),
    );
    this.disc.position.z = -0.003;
    this.sleeve.add(this.disc);
    this.sleeve.visible = false;
    engine.fore.add(this.sleeve);
  }

  /** a page is on its way in and has not covered the view yet (a new destination should retarget it) */
  get busy() {
    return this.cards.some((c) => c.active && c.arriving);
  }

  /** a sleeve is crossing; the next transition should wait for it */
  get sleeving() {
    return this.sleeveT >= 0;
  }

  /**
   * A page from the record to the lens. `onCover` runs once, while it fills
   * the view; the chapter should change then.
   */
  startPage(record: THREE.Vector3, side: Side, light: boolean, onCover: () => void) {
    let card = this.cards.find((c) => !c.active);
    if (!card) {
      card = new Card(this.engine);
      this.cards.push(card);
      this.engine.fore.add(card.group);
    }
    const cam = this.engine.cam.camera;
    cam.updateMatrixWorld();
    card.start(cam, record, side, light, onCover);
  }

  /** the page on its way in now leads somewhere else; `side` null keeps its side */
  retarget(side: Side | null, light: boolean) {
    for (const c of this.cards) if (c.active && c.arriving) c.restyle(side, light);
  }

  /** drop everything in the air at once (nothing may move: the visitor paused) */
  cancel() {
    for (const c of this.cards) c.stop();
    this.sleeveT = -1;
    this.sleeve.visible = false;
  }

  /**
   * The sleeve across the frame. `dir` 1 crosses right to left, -1 left to
   * right; `light` picks a pale sleeve (for a light chapter) or a black one.
   */
  startSleeve(dir: number, title: string, side: string, light: boolean) {
    this.drawSleeve(title, side, light);
    this.wipeId = this.engine.captureWipe('edge', dir);
    this.dir = dir;
    this.sleeveT = 0;
    this.sleeve.visible = true;
    this.disc.position.x = dir * SLEEVE * DISC_OFFSET;
    this.updateSleeve(this.engine.cam.camera, 0);
  }

  /** after the camera has moved for the frame (the engine's pre-render hook) */
  update(dt: number) {
    const cam = this.engine.cam.camera;
    cam.updateMatrixWorld();
    for (const c of this.cards) c.update(cam, dt);
    if (this.sleeveT >= 0) this.updateSleeve(cam, dt);
  }

  private updateSleeve(cam: THREE.PerspectiveCamera, dt: number) {
    this.sleeveT += dt;
    const k = smooth(this.sleeveT / SLEEVE_T);
    const e = cam.projectionMatrix.elements;
    // as tall as the screen, unless that makes it too wide (a phone held upright)
    const d = Math.max(((SLEEVE / 2) * e[5]) / 1.1, ((SLEEVE / 2) * e[0]) / SLEEVE_MAX_W);
    // screen widths per metre at that depth, then how far it reaches ahead and behind its centre
    const perM = e[0] / d / 2;
    const lead = 0.5 * SLEEVE * perM;
    const trail = (DISC_OFFSET + DISC_R) * SLEEVE * perM;
    // the seam runs down its middle, from just off one side to just off the other
    const edge = 1 + lead - (1 + lead + trail) * k;
    if (this.engine.wipeId === this.wipeId) this.engine.setWipeEdge(edge);
    if (this.sleeveT >= SLEEVE_T) {
      this.sleeveT = -1;
      this.sleeve.visible = false;
      return;
    }
    const nx = this.dir > 0 ? 2 * edge - 1 : 1 - 2 * edge;
    lensPoint(cam, nx, 0, d, this._p);
    this.sleeve.position.copy(this._p);
    // turned a little towards where it is going, with a slight rock as it passes
    this._e.set(0.05, -0.18 * this.dir, -0.06 * this.dir + Math.sin(k * Math.PI) * 0.04 * this.dir);
    this._q.setFromEuler(this._e);
    this.sleeve.quaternion.copy(cam.quaternion).multiply(this._q);
  }

  private drawSleeve(title: string, side: string, light: boolean) {
    const c = this.sleeveTex.image as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    const w = c.width;
    const h = c.height;
    const display = cssFont('--font-archivo', 'system-ui, sans-serif');
    const mono = cssFont('--font-plex-mono', 'ui-monospace, monospace');
    const paper = light ? '#f3f2ee' : '#0b0b0b';
    const ink = light ? '#0b0b0b' : '#f3f2ee';
    const faint = light ? '#d6d6d6' : '#202020';
    for (const m of this.sleeveSides) m.color.set(light ? '#d6d6d6' : '#2a2a2a');
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);
    // its edge catches the light, so a black sleeve still reads against a dark room
    g.strokeStyle = light ? '#d6d6d6' : '#3a3a3a';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
    // the ring the record has pressed into the cover
    g.strokeStyle = faint;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.4, 0, Math.PI * 2);
    g.stroke();
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ff681c';
    g.font = `600 22px ${mono}`;
    g.fillText(side, 36, 60);
    g.fillStyle = '#777777';
    g.font = `500 18px ${mono}`;
    g.fillText('JOHN NGUYEN', 36, h - 150);
    g.fillStyle = faint;
    g.fillRect(36, h - 132, w - 72, 2);
    // the title, as large as it fits
    g.fillStyle = ink;
    fit(g, title, 900, 96, display, w - 72, 30);
    g.fillText(title, 34, h - 50);
    this.sleeveTex.needsUpdate = true;
  }

  dispose() {
    for (const c of this.cards) c.dispose();
    this.sleeveTex.dispose();
    this.disc.material.map?.dispose();
    this.sleeve.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
  }
}
