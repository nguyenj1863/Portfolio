import * as THREE from 'three';
import type { Album } from '@/content/albums';
import { flight, type Flight } from './flight.ts';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from './stipple/picture';
import type { Carry, StageScene } from './scenes/types';
import type { Disc } from './scenes/music.disc';

/**
 * What goes along from one stop to the next.
 *
 * Some neighbours have something to give each other: the receipt from the
 * matcha bar becomes the first page the document machine reads, a dashboard
 * becomes a support ticket, the ticket a page to study, the question about it
 * a text message, the signal of the mast a shot at a target, and a record the
 * coaster under the last of the matcha. It leaves the one scene, stays in the
 * middle of the picture while the platforms pass, turns over on the way and
 * lies down in the other. The scenes say what it is and where (`handover`); how
 * it flies follows from where the visitor is (flight.ts), so it needs no
 * clock of its own.
 *
 * Only a step to the next stop carries something. A longer journey passes too
 * quickly to see it.
 */

type Kind = 'leaf' | 'signal' | 'record';
const KINDS: Record<string, Kind> = {
  'home>karbon': 'leaf',
  'kal>guelph': 'leaf',
  'guelph>study-pet': 'leaf',
  'study-pet>aasha': 'leaf',
  'aasha>chromaticity': 'signal',
  'music>contact': 'record',
};

/** what the stage tells about the stop on either side */
export interface Side {
  id: string;
  scene: StageScene | null;
  /** the turntable its art stands on */
  table: THREE.Object3D;
}

/** how far it comes toward the viewer, and up, half way (m) */
const NEAR = 0.85;
const RISE = 0.07;
/** a leaf's longer side when it faces the viewer (m) */
const FACE = 0.84;

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const QA = new THREE.Quaternion();
const QB = new THREE.Quaternion();
const QT = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const TAU = Math.PI * 2;

/** what an edge is drawn in, how much wider than the sheet that makes it (m), and how round its corners are (of its side) */
const EDGES: [NonNullable<Carry['edge']>, string, number, number][] = [
  ['ink', '#141816', 0.009, 0],
  ['green', '#26D980', 0.036, 0.055],
  ['steel', '#B9C0BA', 0.013, 0],
];
const CELL = 128;

/** a small sheet with something on both sides */
class Leaf {
  readonly node = new THREE.Group();
  private readonly faces: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly rim: THREE.Mesh;
  private readonly prints: Record<string, Print>;

  constructor(fonts: Fonts) {
    this.prints = { receipt: createPrint(300, 420, 1.4), message: createPrint(420, 236, 1.4) };
    this.prints.receipt.draw((g, w, h) => drawReceipt(g, w, h, fonts));
    this.prints.message.draw((g, w, h) => drawMessage(g, w, h, fonts));
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const side of [1, -1]) {
      const mat = createPicture(this.prints.receipt.texture, { lit: 0.25, transparent: true });
      const mesh = new THREE.Mesh(plane, mat);
      mesh.position.z = side * 0.004;
      if (side < 0) mesh.rotation.y = Math.PI;
      mesh.renderOrder = 9;
      this.node.add(mesh);
      this.faces.push({ mesh, mat });
    }
    // white paper on a white ground needs an edge, and so does a dark window on a dark one: three of them, side by side
    const edges = createPrint(EDGES.length * CELL, CELL, 1);
    edges.draw((g) =>
      EDGES.forEach(([, color, , round], i) => {
        g.fillStyle = color;
        g.beginPath();
        g.roundRect(i * CELL, 0, CELL, CELL, round * CELL);
        g.fill();
      }),
    );
    this.rim = new THREE.Mesh(plane, createPicture(edges.texture, { twoSided: true, transparent: true }));
    this.rim.renderOrder = 8;
    this.node.add(this.rim);
  }

  private dress(i: number, c: Carry) {
    const u = this.faces[i].mat.uniforms;
    const map = c.map ?? this.prints[c.print ?? 'receipt'].texture;
    u.uMap.value = map;
    u.uCrop.value.set(...(c.crop ?? [0, 0, 1, 1]));
  }

  /** in the room: `a` and `b` are where its two ends are now */
  fly(f: Flight, a: Carry, b: Carry, scale: number, camera: THREE.Quaternion, sway: number, there: number) {
    const { node } = this;
    this.dress(0, a);
    this.dress(1, b);
    // as wide and as high as what it is, and on the way as large as anything one is meant to read
    const size = (c: Carry, k: number) => {
      const big = FACE / Math.max(c.w, c.h);
      const s = scale * (1 + (big / scale - 1) * k);
      return [c.w * s, c.h * s] as const;
    };
    const [aw, ah] = size(a, f.open);
    const [bw, bh] = size(b, f.open);
    const w = aw + (bw - aw) * f.turn;
    const h = ah + (bh - ah) * f.turn;
    // it lies the way it did, faces the viewer, and lies down the way it will
    QT.copy(f.along < 0.5 ? QA : QB).slerp(camera, f.open);
    node.quaternion.copy(QT).multiply(QT.setFromAxisAngle(Y, -Math.PI * f.turn));
    node.quaternion.premultiply(QT.setFromAxisAngle(Z, sway * f.open));
    const k = there * (a.fresh ? f.out : 1) * (b.fresh ? f.into : 1);
    node.scale.set(Math.max(1e-4, w * k), Math.max(1e-4, h * k), 1);
    const edge = f.turn < 0.5 ? a.edge : b.edge;
    this.rim.visible = !!edge;
    if (edge) {
      const i = EDGES.findIndex(([name]) => name === edge);
      const wide = EDGES[i][2];
      // a pixel inside its own part, or the neighbour shows along the side
      const n = EDGES.length;
      (this.rim.material as THREE.ShaderMaterial).uniforms.uCrop.value.set((i + 1 / CELL) / n, 1 / CELL, (1 - 2 / CELL) / n, 1 - 2 / CELL);
      this.rim.scale.set(1 + wide / w, 1 + wide / h, 1);
    }
  }

  dispose() {
    this.faces.forEach(({ mat }) => mat.dispose());
    this.faces[0].mesh.geometry.dispose();
    const rim = this.rim.material as THREE.ShaderMaterial;
    (rim.uniforms.uMap.value as THREE.Texture).dispose();
    rim.dispose();
    for (const p of Object.values(this.prints)) p.texture.dispose();
  }
}

/** a signal with its waves, which draws itself together into a shot */
class Signal {
  readonly node = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly tail: THREE.Mesh[] = [];
  private readonly waves: THREE.Mesh[] = [];
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly green: Print;

  constructor() {
    this.green = createPrint(4, 4, 1);
    this.green.draw((g, w, h) => {
      g.fillStyle = '#26D980';
      g.fillRect(0, 0, w, h);
    });
    const mat = () => {
      const m = createPicture(this.green.texture, { transparent: true, twoSided: true });
      this.mats.push(m);
      return m;
    };
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), mat());
    this.node.add(this.ball);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(this.ball.geometry, this.ball.material);
      this.tail.push(m);
      this.node.add(m);
    }
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.11 + i * 0.075, 0.0085, 8, 48), mat());
      this.waves.push(m);
      this.node.add(m);
    }
  }

  fly(at: (f: number, out: THREE.Vector3) => THREE.Vector3, f: number, camera: THREE.Quaternion, there: number) {
    const shot = Math.min(1, Math.max(0, (f - 0.42) / 0.2));
    const here = at(f, P);
    const k = there * Math.min(1, f / 0.1) * (1 - Math.max(0, (f - 0.86) / 0.14) * 0.55);
    this.ball.position.copy(here);
    this.ball.scale.setScalar(Math.max(1e-4, k * (1.15 + 0.35 * Math.sin(Math.PI * f))));
    this.tail.forEach((m, i) => {
      at(Math.max(0, f - (i + 1) * 0.013), m.position);
      m.scale.setScalar(Math.max(1e-4, k * shot * (1 - (i + 1) * 0.16)));
    });
    this.waves.forEach((m, i) => {
      m.position.copy(here);
      m.quaternion.copy(camera);
      const beat = 1 + 0.16 * Math.sin(f * 26 - i * 1.1);
      m.scale.setScalar(Math.max(1e-4, k * beat * (1 - shot)));
      (m.material as THREE.ShaderMaterial).uniforms.uFade.value = (1 - shot) * (0.95 - i * 0.26);
    });
  }

  dispose() {
    this.green.texture.dispose();
    for (const m of this.mats) m.dispose();
    this.ball.geometry.dispose();
    for (const w of this.waves) w.geometry.dispose();
  }
}

/** a record that rolls out of its sleeve, slows down and lies down flat */
class Record_ {
  readonly node = new THREE.Group();
  private readonly disc: Disc;
  private album: Album | null = null;
  readonly r: number;

  constructor(create: typeof import('./scenes/music.disc').createDisc, r: number, label: number, fonts: Fonts) {
    this.disc = create(r, label, fonts);
    this.r = r;
    // the dust that trails behind a passing scene: this one keeps pace with the visitor, so it has none
    this.disc.dots.material.uniforms.uLag = { value: new THREE.Vector3() };
    this.node.add(this.disc.group);
  }

  fly(f: Flight, along: number, a: Carry, b: Carry, scale: number, camera: THREE.Quaternion, there: number) {
    if (a.album && a.album !== this.album) this.disc.label((this.album = a.album));
    // upright and facing the viewer first, then it tips over onto the table
    const lie = Math.min(1, Math.max(0, (along - 0.46) / 0.4));
    const e = lie * lie * (3 - 2 * lie);
    QT.copy(QA).slerp(camera, f.open);
    if (e > 0) QT.slerp(QB, e);
    this.node.quaternion.copy(QT);
    // it runs down like a record when the motor stops
    this.disc.turning.rotation.z = -TAU * 1.6 * (1 - (1 - along) * (1 - along));
    const w = a.w + (b.w - a.w) * f.along;
    this.node.scale.setScalar(Math.max(1e-4, ((scale * w) / 2 / this.r) * there * (a.fresh ? f.out : 1)));
  }

  dispose() {
    this.disc.dispose();
  }
}

export class Handoffs {
  readonly group = new THREE.Group();
  private readonly now: Flight = { along: 0, up: 0, open: 0, turn: 0, out: 0, into: 0 };
  private there = 0;
  /** the pair that was last seen, and how far along */
  private pair = '';
  private was = 0;
  private record: Record_ | null = null;
  private making = false;

  static async create() {
    return new Handoffs(await printFonts());
  }

  private readonly leaf: Leaf;
  private readonly signal: Signal;

  private constructor(private readonly fonts: Fonts) {
    this.leaf = new Leaf(fonts);
    this.signal = new Signal();
    this.group.add(this.leaf.node, this.signal.node);
    for (const o of this.group.children) o.visible = false;
    this.group.traverse((o) => (o.frustumCulled = false));
  }

  /** the record is only made for somebody who gets as far as the music */
  private async press(a: Carry) {
    if (this.making || !a.album) return;
    this.making = true;
    const { createDisc } = await import('./scenes/music.disc');
    this.record = new Record_(createDisc, a.w / 2, a.label ?? 0.16, this.fonts);
    this.record.node.visible = false;
    this.record.node.traverse((o) => (o.frustumCulled = false));
    this.group.add(this.record.node);
  }

  /**
   * `f` of the way from one stop to the next. `alone`: the visitor goes from
   * one to the other and no further. `going`: they are on their way, not just
   * pulling at the row.
   */
  update(f: number, a: Side, b: Side, alone: boolean, going: boolean, real: number, camera: THREE.PerspectiveCamera) {
    const pair = `${a.id}>${b.id}`;
    const kind = KINDS[pair];
    const from = kind ? (a.scene?.handover?.('next') ?? null) : null;
    const to = kind ? (b.scene?.handover?.('prev') ?? null) : null;
    if (kind === 'record' && from && !this.record) void this.press(from);
    if (pair !== this.pair) {
      this.pair = pair;
      this.was = f;
      this.there = 0;
    }
    // a pull brings out what can come out of nothing; anything else would leave its double behind
    const free = going || !!(f < 0.5 ? from : to)?.fresh;
    this.there += ((alone && free ? 1 : 0) - this.there) * (1 - Math.exp(-real * 26));
    const seen = !!from && !!to && f > 0.002 && f < 0.998 && this.there > 0.02;
    this.leaf.node.visible = seen && kind === 'leaf';
    this.signal.node.visible = seen && kind === 'signal';
    if (this.record) this.record.node.visible = seen && kind === 'record';
    // it lands: the other scene may notice
    if (alone && from && to && this.was < 0.97 && f >= 0.97) b.scene?.receive?.();
    this.was = f;
    if (!seen) return;

    const now = flight(f, this.now);
    const scale = a.table.getWorldScale(S).x;
    const place = (c: Carry, side: Side, at: THREE.Vector3, q: THREE.Quaternion) => {
      side.table.localToWorld(at.copy(c.at));
      side.table.getWorldQuaternion(q);
      if (c.q) q.multiply(c.q);
    };
    place(from, a, A, QA);
    place(to, b, B, QB);
    const cam = camera.quaternion;
    if (kind === 'leaf') {
      this.leaf.node.position.lerpVectors(A, B, now.along).add(P.set(0, RISE * now.up, NEAR * now.up));
      this.leaf.fly(now, from, to, scale, cam, 0.11 * Math.sin(TAU * f), this.there);
    } else if (kind === 'signal') {
      const at = (g: number, out: THREE.Vector3) => {
        const e = g * g * (3 - 2 * g);
        out.lerpVectors(A, B, e);
        out.y += 0.16 * Math.sin(Math.PI * g);
        out.z += 1.15 * Math.sin(Math.PI * g);
        return out;
      };
      this.signal.fly(at, f, cam, this.there);
    } else if (this.record) {
      // low, because it has to get under the glass
      this.record.node.position.lerpVectors(A, B, now.along).add(P.set(0, 0, NEAR * now.up));
      this.record.fly(now, f, from, to, scale, cam, this.there);
    }
  }

  /** a journey that jumps instead of travelling */
  hide() {
    for (const o of this.group.children) o.visible = false;
    this.pair = '';
  }

  dispose() {
    this.leaf.dispose();
    this.signal.dispose();
    this.record?.dispose();
  }
}

// ---------------------------------------------------------------------------
// what isn't in any scene
// ---------------------------------------------------------------------------

type G = CanvasRenderingContext2D;

/** the receipt for the matcha on the first stop */
function drawReceipt(g: G, w: number, h: number, f: Fonts) {
  const tooth = 12.5;
  g.fillStyle = '#FCFBF7';
  g.beginPath();
  g.moveTo(0, 7);
  for (let x = 0; x < w; x += tooth * 2) {
    g.lineTo(x + tooth, 0);
    g.lineTo(x + tooth * 2, 7);
  }
  g.lineTo(w, h - 7);
  for (let x = w; x > 0; x -= tooth * 2) {
    g.lineTo(x - tooth, h);
    g.lineTo(x - tooth * 2, h - 7);
  }
  g.closePath();
  g.fill();
  g.fillStyle = '#121513';
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  g.font = f.sans(800, 47);
  g.fillText('MATCHA', w / 2, 74);
  const dashes = (y: number) => {
    g.strokeStyle = 'rgba(18, 21, 19, 0.6)';
    g.lineWidth = 3;
    g.setLineDash([9, 8]);
    g.beginPath();
    g.moveTo(22, y);
    g.lineTo(w - 22, y);
    g.stroke();
    g.setLineDash([]);
  };
  dashes(102);
  const row = (y: number, a: string, b: string, px: number, weight: number) => {
    g.font = f.mono(weight, px);
    g.textAlign = 'left';
    g.fillText(a, 24, y);
    g.textAlign = 'right';
    g.fillText(b, w - 24, y);
  };
  row(146, '1 iced latte', '6.50', 22, 600);
  row(182, '1 oat milk', '0.80', 22, 600);
  dashes(212);
  row(258, 'TOTAL', '7.30', 32, 600);
  g.fillStyle = '#0F9D57';
  g.fillRect(24, 282, w - 48, 38);
  g.fillStyle = '#FCFBF7';
  g.font = f.mono(600, 23);
  g.textAlign = 'center';
  g.fillText('PAID', w / 2, 309);
  g.fillStyle = '#121513';
  for (let x = 40, i = 0; x < w - 42; i++) {
    const bar = [3, 5, 2, 7, 3, 2, 5, 4][i % 8];
    g.fillRect(x, 342, bar, 46);
    x += bar + [3, 4, 3, 5, 2][i % 5];
  }
}

/** the first text of a check-in */
function drawMessage(g: G, w: number, h: number, f: Fonts) {
  g.fillStyle = '#26D980';
  g.beginPath();
  g.roundRect(4, 4, w - 8, h - 42, 44);
  g.fill();
  g.beginPath();
  g.moveTo(62, h - 60);
  g.lineTo(44, h - 4);
  g.lineTo(126, h - 42);
  g.fill();
  g.fillStyle = '#06130C';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = f.sans(760, 50);
  g.fillText('How do you', 42, 88);
  g.fillText('feel today?', 42, 146);
}
