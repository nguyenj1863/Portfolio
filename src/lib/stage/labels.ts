import * as THREE from 'three';
import { TECH, type TechId, type TechUse } from '@/content/tech';
import { createLabelMaterial, drawLabel, techIconSvg, type LabelMaterial } from './label';
import { createSolidMaterial } from './stipple/materials';
import { ENV } from './palette';
import { breakRows } from './rows';

/**
 * The technologies behind a piece of work, as small solid things that float
 * around its sculpture. Each stop has its own kind (document tabs, inspection
 * tags, keycaps...), and they all behave alike:
 *
 * - they fly out of the sculpture when the visitor arrives, each on its own
 *   curve, overshoot and settle; when the visitor leaves they are drawn back
 *   into it, trailing behind the platform;
 * - every one floats round a spot that keeps moving, and that is where it
 *   returns to when it has been dragged, thrown or knocked aside;
 * - they turn toward the viewer, carry their name on both sides, make room
 *   for the one under the pointer and bump into each other.
 *
 * They live in the room, not on the platform: a spring ties each to its spot,
 * so they lag and swing whenever the platform moves.
 *
 * The page lists the same technologies in HTML, with the same explanations.
 */

export type LabelKind = 'page' | 'tag' | 'key' | 'block' | 'brick' | 'tab' | 'bubble' | 'token' | 'sign' | 'layer';

export interface LabelSpot {
  /** where it floats beside the artwork, from the middle of the platform */
  at: [number, number, number];
}

interface Item {
  i: number;
  id: TechId;
  group: THREE.Group;
  body: THREE.Mesh;
  solid: THREE.ShaderMaterial;
  labels: LabelMaterial;
  /** half its width and height as seen from the front */
  hw: number;
  hh: number;
  /** how far it reaches to either side, with its ring or its studs */
  x0: number;
  x1: number;
  at: THREE.Vector3;
  /** and where on a narrow screen */
  compact: THREE.Vector3;
  /** where `at` is once it has been kept inside the window */
  place: THREE.Vector3;
  /** its spot at this moment (room) */
  home: THREE.Vector3;
  p: THREE.Vector3;
  v: THREE.Vector3;
  /** turning away from the resting pose (pitch, yaw, roll) and its speed */
  r: THREE.Vector3;
  w: THREE.Vector3;
  tilt: number;
  phase: number;
  /** 0 inside the sculpture, 1 out and full size */
  out: number;
  want: number;
  delay: number;
  hover: number;
  over: boolean;
  /** 0 right after a throw, 1 when its spring has its full strength back */
  grip: number;
  held: boolean;
  aim: THREE.Vector3;
}

const STACKED: LabelKind[] = ['key'];
const LH = 0.112;
const SH = 0.25;
const COIN = 0.43;
/** how large the letters are on a label of size 1 (m; how drawLabel sets each layout), and how large they should be on a small screen (px) */
const TYPE = { row: LH / 1.7, stack: SH / 3.48, coin: COIN / 6.2 };
const READ = 11.5;
const DEEP = 0.036;
/** how hard two labels make way for each other (m/s²) */
const PASS = 9;
const BEVEL = 0.009;

function rrect(w: number, h: number, r: number, s = new THREE.Shape()) {
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

interface Form {
  shape: THREE.Shape;
  /** where the words sit on it */
  dx: number;
  dy: number;
  w: number;
  h: number;
  deep?: number;
  bevel?: number;
  steps?: number;
  /** how far the bevel reaches out for its depth */
  spread?: number;
  /** a last change to the plate */
  form?: (plate: THREE.BufferGeometry) => void;
  /** anything more than the plate itself, in the plate's material */
  extra?: (depth: number) => THREE.BufferGeometry[];
}

/** what each kind is cut from, for words `lw` by `lh` */
function form(kind: LabelKind, lw: number, lh: number): Form {
  const w = lw + 0.05;
  const h = lh + 0.036;
  switch (kind) {
    case 'page': {
      // a sheet's index tab: square, one corner folded over
      const c = h * 0.3;
      const W = w + c * 0.5;
      const s = new THREE.Shape();
      s.moveTo(-W / 2, -h / 2);
      s.lineTo(W / 2, -h / 2);
      s.lineTo(W / 2, h / 2 - c);
      s.lineTo(W / 2 - c, h / 2);
      s.lineTo(-W / 2, h / 2);
      s.lineTo(-W / 2, -h / 2);
      return {
        shape: s, dx: -c * 0.2, dy: 0, w: W, h, deep: DEEP * 0.7,
        extra: (d) =>
          [1, -1].map((side) => {
            const f = new THREE.Shape();
            f.moveTo(W / 2 - c, h / 2);
            f.lineTo(W / 2 - c, h / 2 - c);
            f.lineTo(W / 2, h / 2 - c);
            f.lineTo(W / 2 - c, h / 2);
            const g = new THREE.ExtrudeGeometry(f, { depth: 0.008, bevelEnabled: false });
            g.translate(0, 0, side > 0 ? d / 2 + BEVEL : -d / 2 - BEVEL - 0.008);
            return g;
          }),
      };
    }
    case 'tag': {
      // an inspection tag: a chamfered end with an eyelet, and a loop of wire through it
      const c = h * 0.36;
      const W = w + c * 1.25;
      const s = new THREE.Shape();
      s.moveTo(-W / 2 + c, -h / 2);
      s.lineTo(W / 2, -h / 2);
      s.lineTo(W / 2, h / 2);
      s.lineTo(-W / 2 + c, h / 2);
      s.lineTo(-W / 2, h / 2 - c);
      s.lineTo(-W / 2, -h / 2 + c);
      s.lineTo(-W / 2 + c, -h / 2);
      const hole = new THREE.Path();
      hole.absarc(-W / 2 + c * 0.75, 0, h * 0.12, 0, Math.PI * 2, true);
      s.holes.push(hole);
      return {
        shape: s, dx: (c * 1.25) / 2, dy: 0, w: W, h,
        extra: () => {
          const g = new THREE.TorusGeometry(h * 0.36, 0.0055, 8, 28);
          g.scale(1.15, 0.8, 1);
          g.rotateX(0.9);
          g.translate(-W / 2 + c * 0.75 - h * 0.38, 0.004, 0);
          return [g];
        },
      };
    }
    case 'block': {
      // a programming block: a notch on top, a tab underneath
      const r = 0.018;
      const x0 = -w / 2;
      const y0 = -h / 2;
      const nx = x0 + 0.045;
      const nw = 0.075;
      const nd = 0.021;
      const s = new THREE.Shape();
      s.moveTo(x0 + r, y0);
      s.lineTo(nx, y0);
      s.lineTo(nx + 0.013, y0 - nd);
      s.lineTo(nx + nw - 0.013, y0 - nd);
      s.lineTo(nx + nw, y0);
      s.lineTo(x0 + w - r, y0);
      s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
      s.lineTo(x0 + w, y0 + h - r);
      s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
      s.lineTo(nx + nw, y0 + h);
      s.lineTo(nx + nw - 0.013, y0 + h - nd);
      s.lineTo(nx + 0.013, y0 + h - nd);
      s.lineTo(nx, y0 + h);
      s.lineTo(x0 + r, y0 + h);
      s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
      s.lineTo(x0, y0 + r);
      s.quadraticCurveTo(x0, y0, x0 + r, y0);
      return { shape: s, dx: 0.004, dy: -0.004, w, h, deep: DEEP * 1.25 };
    }
    case 'brick': {
      // a toy brick: deep, with studs along the top
      const d = DEEP * 2.6;
      const n = Math.max(3, Math.round(w / 0.1));
      return {
        shape: rrect(w, h, 0.006), dx: 0, dy: 0, w, h: h + 0.03, deep: d, bevel: 0.005, steps: 1,
        extra: () =>
          Array.from({ length: n }, (_, i) => {
            const g = new THREE.CylinderGeometry(0.029, 0.029, 0.026, 20);
            g.translate(((i + 0.5) / n - 0.5) * w, h / 2 + 0.014, 0);
            return g;
          }),
      };
    }
    case 'bubble': {
      const s = rrect(w + 0.02, h, h * 0.42);
      return {
        shape: s, dx: 0, dy: 0, w: w + 0.02, h: h * 1.15,
        extra: (d) => {
          const t = new THREE.Shape();
          t.moveTo(-w / 2 + h * 0.3, -h / 2 + 0.012);
          t.lineTo(-w / 2 + h * 0.02, -h / 2 - h * 0.3);
          t.lineTo(-w / 2 + h * 0.78, -h / 2 + 0.012);
          const g = new THREE.ExtrudeGeometry(t, { depth: d, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: 0.005, bevelSegments: 2 });
          g.translate(0, 0, -d / 2);
          return [g];
        },
      };
    }
    case 'sign': {
      // a street sign: a plate on its bracket and a stub of pole with a ball on top
      return {
        shape: rrect(w, h, 0.012), dx: 0, dy: 0, w, h: h * 1.4, deep: DEEP * 0.75,
        extra: () => {
          const pole = new THREE.CylinderGeometry(0.0125, 0.0125, h * 2.1, 14);
          pole.translate(-w / 2 - 0.018, -h * 0.28, 0);
          const ball = new THREE.SphereGeometry(0.021, 16, 12);
          ball.translate(-w / 2 - 0.018, h * 0.8, 0);
          const clamps = [-1, 1].map((k) => {
            const g = new THREE.BoxGeometry(0.036, 0.016, 0.034);
            g.translate(-w / 2 - 0.012, k * h * 0.27, 0);
            return g;
          });
          return [pole, ball, ...clamps];
        },
      };
    }
    case 'tab': {
      // an application's window, shrunk to its title bar: three dots at the end
      const W = w + 0.1;
      return {
        shape: rrect(W, h, 0.02), dx: 0.043, dy: 0, w: W, h,
        extra: (d) => {
          const out: THREE.BufferGeometry[] = [];
          for (const side of [1, -1])
            for (let k = 0; k < 3; k++) {
              const g = new THREE.CylinderGeometry(0.0085, 0.0085, 0.008, 16);
              g.rotateX(Math.PI / 2);
              g.translate(side * (-W / 2 + 0.028 + k * 0.024), 0, side * (d / 2 + BEVEL + 0.003));
              out.push(g);
            }
          return out;
        },
      };
    }
    case 'token': {
      // an arcade token: a disc with a milled edge and a raised rim
      const r = lw * 0.55;
      const s = new THREE.Shape();
      const teeth = 44;
      for (let i = 0; i <= teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const q = r + (i % 2 ? 0.0035 : 0);
        if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      return {
        shape: s, dx: 0, dy: 0, w: r * 2, h: r * 2, deep: DEEP * 1.15, bevel: 0.004,
        extra: (d) =>
          [1, -1].map((side) => {
            const g = new THREE.TorusGeometry(r * 0.91, 0.0085, 8, 56);
            g.translate(0, 0, side * (d / 2 + 0.005));
            return g;
          }),
      };
    }
    case 'key': {
      // a keycap: its top is smaller than its foot and sits a little toward the back; a long name gets a wide key
      const H = h * 0.96;
      const W = Math.max(H, w * 1.02);
      const deep = 0.018;
      const bevel = 0.052;
      const lean = 0.17;
      return {
        shape: rrect(W, H, 0.03), dx: 0, dy: lean * (deep / 2 + bevel), w: W + bevel * 1.2, h: H + bevel * 1.2, deep, bevel, steps: 1, spread: 0.62,
        form: (g) => {
          const p = g.getAttribute('position');
          for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + lean * Math.abs(p.getZ(i)));
          g.computeVertexNormals();
        },
      };
    }
    case 'layer':
    default:
      return { shape: rrect(w, h, 0.01), dx: 0, dy: 0, w, h, deep: DEEP * 0.5 };
  }
}

/** several geometries as one (positions and normals only, no index) */
function merge(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = flat.reduce((s, g) => s + g.getAttribute('position').count, 0);
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  let at = 0;
  for (const g of flat) {
    pos.set(g.getAttribute('position').array as Float32Array, at);
    nrm.set(g.getAttribute('normal').array as Float32Array, at);
    at += g.getAttribute('position').count * 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  for (const g of [...parts, ...flat]) g.dispose();
  return out;
}

const V = new THREE.Vector3();
const A = new THREE.Vector3();
const RIGHT = new THREE.Vector3();
const UP = new THREE.Vector3();
const OUT = new THREE.Vector3();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const QC = new THREE.Quaternion();
const HALF_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

/** spots for n labels when a scene doesn't say: down both sides, none level with another */
function spots(n: number): LabelSpot[] {
  return Array.from({ length: n }, (_, i) => {
    const side = i % 2 ? -1 : 1;
    const rows = Math.ceil(n / 2);
    const k = Math.floor(i / 2);
    const t = rows > 1 ? k / (rows - 1) : 0.5;
    const y = 1.52 - t * 0.86 + (side < 0 ? -0.12 : 0);
    return { at: [side * (1.2 + 0.3 * Math.sin(k * 2.1 + (side > 0 ? 0.6 : 2))), y, 0.25 - 0.4 * t] };
  });
}

export class Labels {
  readonly group = new THREE.Group();
  readonly bodies: THREE.Mesh[] = [];
  private items: Item[] = [];
  private t = 0;
  private open: Item | null = null;
  /** the platform's frame at the last update */
  private readonly frame = new THREE.Matrix4();
  /** where they come from (platform frame, turned with the sculpture by the stage) */
  readonly origin = new THREE.Vector3(0, 0.8, 0);
  size = 1;
  /** how much of their tilt they keep */
  private lean = 1;

  private constructor(readonly kind: LabelKind) {
    this.group.name = 'labels';
    this.group.visible = false;
  }

  static async create(kind: LabelKind, tech: readonly TechUse[], places?: LabelSpot[]) {
    const o = new Labels(kind);
    const auto = spots(tech.length);
    await Promise.all(tech.map((t, i) => o.add(t.id, i, { ...auto[i], ...places?.[i] })));
    o.items.sort((a, b) => a.i - b.i);
    o.bodies.push(...o.items.map((it) => it.body));
    return o;
  }

  private async add(id: TechId, i: number, spot: LabelSpot) {
    const stack = STACKED.includes(this.kind);
    const coin = this.kind === 'token';
    const label = await drawLabel({ text: TECH[id].label, icon: techIconSvg(id), layout: coin ? 'coin' : stack ? 'stack' : 'row', px: 72 });
    const lh = coin ? COIN : stack ? SH : LH;
    const lw = lh * label.aspect;
    const f = form(this.kind, lw, lh);
    const deep = f.deep ?? DEEP;
    const bevel = f.bevel ?? BEVEL;
    const plate = new THREE.ExtrudeGeometry(f.shape, { depth: deep, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * (f.spread ?? 0.8), bevelSegments: f.steps ?? 2, curveSegments: 10 });
    plate.translate(0, 0, -deep / 2);
    f.form?.(plate);
    const geo = merge([plate, ...(f.extra?.(deep) ?? [])]);
    geo.computeBoundingBox();
    const solid = createSolidMaterial({
      face: [ENV.dark.letter, ENV.light.letter],
      side: [ENV.dark.letterSide, ENV.light.letterSide],
      spec: 0.05,
      bothFaces: true,
    });
    const body = new THREE.Mesh(geo, solid);
    body.name = `tech:${id}`;
    const labels = createLabelMaterial(label.texture, true);
    const plane = new THREE.PlaneGeometry(lw, lh);
    const group = new THREE.Group();
    group.add(body);
    // the name is on both sides: whichever way it tumbles there is something to read
    for (const side of [1, -1]) {
      const m = new THREE.Mesh(plane, labels);
      m.position.set(side * f.dx, f.dy, side * (deep / 2 + bevel + 0.0016));
      if (side < 0) m.quaternion.copy(HALF_TURN);
      m.renderOrder = 4;
      group.add(m);
    }
    this.group.add(group);
    const at = new THREE.Vector3(...spot.at);
    this.items.push({
      i, id, group, body, solid, labels, hw: f.w / 2, hh: f.h / 2, x0: geo.boundingBox!.min.x, x1: geo.boundingBox!.max.x, at, compact: new THREE.Vector3(), place: at.clone(),
      home: new THREE.Vector3(), p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(),
      tilt: ((i * 53) % 17) / 17 * 0.2 - 0.1, phase: i * 1.7 + 0.4,
      out: 0, want: 0, delay: 0, hover: 0, over: false, grip: 1, held: false, aim: new THREE.Vector3(),
    });
  }

  /** where a label belongs at this moment (room frame) */
  private spot(it: Item, compact: boolean, drift: number, out: THREE.Vector3) {
    const base = compact ? it.compact : it.place;
    const t = this.t;
    const k = 0.24 + ((it.i * 29) % 7) * 0.022;
    // side by side in a row they have less room to float in
    const a = (0.034 + ((it.i * 13) % 5) * 0.006) * drift * (compact ? 0.6 : 1);
    out.set(
      base.x + Math.sin(t * k * 2 + it.phase) * a,
      base.y + Math.sin(t * k * 2.7 + it.phase * 1.3) * a * 0.9,
      base.z + Math.cos(t * k * 2 + it.phase) * a * 1.3,
    );
    return out.applyMatrix4(this.frame);
  }

  /** the window has a new size: `keep` moves a place until a label from x0 to x1, hh high, is in the clear there */
  fence(keep: (at: THREE.Vector3, x0: number, x1: number, hh: number) => void) {
    this.size = 1;
    this.lean = 1;
    for (const it of this.items) {
      it.place.copy(it.at);
      // a little more than itself, because it drifts and tilts
      keep(it.place, it.x0 - 0.035, it.x1 + 0.035, it.hh + 0.05);
    }
  }

  /**
   * A narrow screen has no room beside the artwork: they stand in a row or two
   * above it, as large as is easy to read or, where that's too much, as large
   * as the width allows. `wide` is how much there is from side to side, `px`
   * the size of a pixel where they float, `from` how high up they begin (all in
   * m). Returns how high they reach.
   */
  rows(wide: number, px: number, from: number) {
    const { items } = this;
    const coin = this.kind === 'token';
    const type = TYPE[coin ? 'coin' : STACKED.includes(this.kind) ? 'stack' : 'row'];
    const want = THREE.MathUtils.clamp((READ * px) / type, 0.84, 1.4);
    const gap = 9 * px;
    const widths = items.map((it) => it.x1 - it.x0);
    // coins are as high as they are wide: there is no room for two rows of them
    const { size, first } = breakRows(widths, wide, gap, want, coin ? 0 : 0.86);
    this.size = size;
    const split = [items.slice(0, first), items.slice(first)].filter((row) => row.length);
    // a long name that leans would touch the row below
    this.lean = split.length > 1 ? 0.35 : 0.8;
    const high = 2 * items[0].hh * size;
    const line = high + 10 * px;
    split.forEach((row, r) => {
      const own = row.reduce((s, it) => s + widths[it.i] * size, 0);
      // loosely, but not so far apart that they stop being a row
      const g = row.length > 1 ? Math.min((wide - own) / (row.length - 1), gap * 2.6) : 0;
      const used = own + g * (row.length - 1);
      let x = -used / 2 + (split.length > 1 ? (r ? 1 : -1) * Math.min((wide - used) / 2, gap) : 0);
      for (const it of row) {
        it.compact.set(x - it.x0 * size, from + high / 2 + (split.length - 1 - r) * line + 2.5 * px * Math.sin(it.i * 2.6), 0.05);
        x += widths[it.i] * size + g;
      }
    });
    return from + high + (split.length - 1) * line;
  }

  /** they come out of the sculpture, one after another */
  launch(delay = 0) {
    for (const it of this.items) {
      it.want = 1;
      it.delay = delay + it.i * 0.034 + ((it.i * 31) % 5) * 0.012;
      it.held = false;
      it.grip = 1;
    }
  }

  /** and go back into it */
  tuck() {
    for (const it of this.items) {
      it.want = 0;
      it.delay = 0;
      it.held = false;
      it.over = false;
    }
    this.open = null;
  }

  /** everything in its place at once (reduced motion) */
  settle(out: boolean, frame: THREE.Matrix4, compact: boolean) {
    this.frame.copy(frame);
    for (const it of this.items) {
      it.want = it.out = out ? 1 : 0;
      it.delay = 0;
      this.spot(it, compact, 0, it.p);
      it.v.set(0, 0, 0);
      it.r.set(0, 0, 0);
      it.w.set(0, 0, 0);
    }
  }

  get away() {
    return this.items.every((it) => it.want === 0 && it.out < 0.01);
  }

  idOf(o: THREE.Object3D | null): TechId | null {
    return this.items.find((it) => it.body === o)?.id ?? null;
  }

  hover(o: THREE.Object3D | null) {
    for (const it of this.items) it.over = it.body === o;
  }

  /** the one whose explanation is showing stays forward and green */
  show(id: TechId | null) {
    this.open = this.items.find((it) => it.id === id) ?? null;
    if (this.open) {
      this.open.w.y += 5;
      this.open.v.y += 0.5;
    }
  }

  /** where the explanation should point (room frame), and how wide the label is there */
  anchor(id: TechId, out: THREE.Vector3) {
    const it = this.items.find((x) => x.id === id);
    if (!it) return null;
    out.copy(it.p);
    return { hw: it.hw * this.size, hh: it.hh * this.size };
  }

  grab(o: THREE.Object3D, at: THREE.Vector3) {
    const it = this.items.find((x) => x.body === o);
    if (!it) return null;
    const off = it.p.clone().sub(at);
    it.held = true;
    it.aim.copy(it.p);
    return {
      move: (to: THREE.Vector3) => it.aim.copy(to).add(off),
      release: (v: THREE.Vector3) => {
        it.held = false;
        it.grip = 0;
        it.v.copy(v).clampLength(0, 9);
      },
    };
  }

  /**
   * @param frame the platform's frame in the room
   * @param drift 0..1: how much they float (0 with reduced motion)
   * @param wind the sculpture is being turned (rad/s): the labels feel it
   */
  update(dt: number, still: number, frame: THREE.Matrix4, camera: THREE.PerspectiveCamera, compact: boolean, drift: number, wind: number) {
    this.frame.copy(frame);
    // their spots move on whatever happens to the labels themselves
    this.t += still;
    const any = this.items.some((it) => it.want > 0 || it.out > 0.004);
    this.group.visible = any;
    if (!any || dt <= 0) return;
    camera.matrixWorld.extractBasis(RIGHT, UP, OUT);
    QC.setFromRotationMatrix(camera.matrixWorld);
    const steps = Math.min(4, Math.max(1, Math.ceil(dt / 0.009)));
    const h = dt / steps;
    const lead = this.open ?? this.items.find((it) => it.over || it.held) ?? null;

    for (const it of this.items) {
      if (it.delay > 0) {
        it.delay -= dt;
        V.copy(this.origin).applyMatrix4(frame);
        it.p.copy(V);
        if (it.delay <= 0 && it.want) {
          // off on its own curve: sideways or upward first, then round to its spot
          this.spot(it, compact, drift, A).sub(it.p);
          const far = A.length();
          A.normalize();
          const bend = (it.i % 2 ? 1 : -1) * (0.75 + ((it.i * 17) % 7) * 0.07);
          it.v.copy(A).applyAxisAngle(OUT, bend).multiplyScalar(2.2 + far * 2.1);
          it.v.y += 1.1;
          it.r.set((it.i % 3) - 1, (it.i % 2 ? 1 : -1) * (Math.PI * 1.15 + (it.i % 3) * 0.5), bend * 1.4);
          it.w.set(0, 0, 0);
        }
        continue;
      }
      it.hover += ((it === this.open || it.over || it.held ? 1 : 0) - it.hover) * Math.min(1, dt * 11);
      it.grip = Math.min(1, it.grip + dt / 0.75);
    }

    for (let k = 0; k < steps; k++) {
      for (const it of this.items) {
        if (it.delay > 0) continue;
        if (it.want) {
          it.out += (1 - it.out) * Math.min(1, h * 11);
          it.home.copy(this.spot(it, compact, drift * (1 - it.hover * 0.9), A));
          // forward for whoever points at it, and out of its way for the others
          A.addScaledVector(OUT, it.hover * 0.24);
          if (lead && lead !== it) {
            V.copy(it.p).sub(lead.p);
            V.addScaledVector(OUT, -V.dot(OUT));
            const d = V.length();
            const room = 0.62;
            if (d < room && d > 1e-4) A.addScaledVector(V, ((1 - d / room) * 0.09 * lead.hover) / d);
          }
        } else {
          it.out = Math.max(0, it.out - h / 0.24);
          A.copy(this.origin).applyMatrix4(frame);
        }
        let f = it.want ? 1.62 : 2.6;
        let z = it.want ? 0.56 : 0.9;
        if (it.held) {
          A.copy(it.aim);
          f = 8;
          z = 1;
        } else if (it.grip < 1) f *= 0.22 + 0.78 * it.grip * it.grip;
        const w = 2 * Math.PI * f;
        V.copy(A).sub(it.p).multiplyScalar(w * w).addScaledVector(it.v, -2 * z * w);
        it.v.addScaledVector(V, h);
        if (wind && it.want && !it.held) {
          // a breath of air as the sculpture goes round
          V.copy(it.p).sub(A.set(0, 0, 0).applyMatrix4(frame));
          it.v.x += V.z * wind * 0.22 * h * 6;
          it.v.z -= V.x * wind * 0.22 * h * 6;
        }
        it.p.addScaledVector(it.v, h);
        // it leans into its own movement
        const vx = it.v.dot(RIGHT);
        const vy = it.v.dot(UP);
        const wr = 2 * Math.PI * 1.35;
        const zr = 0.42;
        it.w.x += (wr * wr * (THREE.MathUtils.clamp(-vy * 0.12, -0.5, 0.5) - it.r.x) - 2 * zr * wr * it.w.x) * h;
        it.w.y += (wr * wr * (THREE.MathUtils.clamp(vx * 0.13, -0.6, 0.6) - it.r.y) - 2 * zr * wr * it.w.y) * h;
        it.w.z += (wr * wr * (THREE.MathUtils.clamp(-vx * 0.09, -0.45, 0.45) - it.r.z) - 2 * zr * wr * it.w.z) * h;
        it.r.addScaledVector(it.w, h);
      }
      this.bump(h);
    }

    const cam = camera.position;
    for (const it of this.items) {
      const g = it.group;
      g.visible = it.out > 0.004 && it.delay <= 0;
      if (!g.visible) continue;
      g.position.copy(it.p);
      // it faces the viewer, not quite all the way, with a little life of its own
      const t = this.t;
      const calm = 1 - it.hover * 0.85;
      const yaw = Math.atan2(cam.x - it.p.x, cam.z - it.p.z) * 0.85;
      const pitch = -Math.atan2(cam.y - it.p.y, Math.hypot(cam.x - it.p.x, cam.z - it.p.z)) * 0.8;
      E.set(
        pitch + (Math.sin(t * 0.7 + it.phase) * 0.05 * drift) * calm + it.r.x,
        yaw + ((it.i % 2 ? -0.16 : 0.16) + Math.sin(t * 0.45 + it.phase * 2) * 0.13 * drift) * calm + it.r.y,
        (it.tilt + Math.sin(t * 0.6 + it.phase) * 0.04 * drift) * calm * this.lean + it.r.z,
        'YXZ',
      );
      g.quaternion.copy(Q.setFromEuler(E));
      const s = this.size * (0.12 + 0.88 * it.out) * (1 + it.hover * 0.07);
      g.scale.setScalar(s);
      it.labels.uniforms.uHover.value = it.hover;
      it.labels.uniforms.uOpacity.value = Math.min(1, it.out * 1.6);
      it.solid.uniforms.uTint.value = it.hover * 0.14;
    }
  }

  /** labels that run into each other bounce off (as flat rectangles facing the viewer) */
  private bump(h: number) {
    const n = this.items.length;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = this.items[i];
        const b = this.items[j];
        // while they come out of one point they may overlap
        if (a.delay > 0 || b.delay > 0 || !a.want || !b.want || a.out < 0.97 || b.out < 0.97) continue;
        V.copy(a.p).sub(b.p);
        if (Math.abs(V.dot(OUT)) > 0.2) continue;
        const x = V.dot(RIGHT);
        const y = V.dot(UP);
        const ox = (a.hw + b.hw) * this.size - Math.abs(x);
        const oy = (a.hh + b.hh) * this.size + 0.012 - Math.abs(y);
        if (ox <= 0 || oy <= 0) continue;
        const flat = ox < oy;
        const axis = flat ? RIGHT : UP;
        const side = Math.sign(flat ? x : y) || 1;
        const deep = flat ? ox : oy;
        // Knocked past each other, their springs would press them together for good. Once those have
        // their strength back, the one with further to go slips by in front.
        if (!a.held && !b.held && Math.min(a.grip, b.grip) > 0.6 && A.copy(a.home).sub(b.home).dot(axis) * side < 0) {
          const front = a.p.distanceToSquared(a.home) > b.p.distanceToSquared(b.home) ? 1 : -1;
          a.v.addScaledVector(OUT, front * PASS * h);
          b.v.addScaledVector(OUT, -front * PASS * h);
          continue;
        }
        const ma = a.held ? 0 : 1;
        const mb = b.held ? 0 : 1;
        const m = ma + mb || 1;
        a.p.addScaledVector(axis, (side * deep * 0.35 * ma) / m);
        b.p.addScaledVector(axis, (-side * deep * 0.35 * mb) / m);
        const rel = (a.v.dot(axis) - b.v.dot(axis)) * side;
        if (rel < 0) {
          const J = (-1.55 * rel) / m;
          a.v.addScaledVector(axis, side * J * ma);
          b.v.addScaledVector(axis, -side * J * mb);
          const spin = Math.min(7, -rel * 2.4) * side;
          if (ma) a.w.z += flat ? -spin * Math.sign(y || 1) : spin * Math.sign(x || 1);
          if (mb) b.w.z += flat ? spin * Math.sign(y || 1) : -spin * Math.sign(x || 1);
          if (ma) a.w.y += spin * 0.7;
          if (mb) b.w.y -= spin * 0.7;
        }
      }
  }

  dispose() {
    for (const it of this.items) {
      it.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      it.labels.uniforms.uMap.value.dispose();
      it.labels.dispose();
      it.solid.dispose();
    }
    this.group.removeFromParent();
  }
}
