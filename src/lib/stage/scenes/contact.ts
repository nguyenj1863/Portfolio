import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial } from '../stipple/materials';
import { createLiquid, type Liquid } from '../stipple/liquid';
import { Spring } from '../../motion/spring';
import { PALETTE } from '../palette';
import { PLINTH_SHADOWS, createLetterMaterial } from '../type';
import { DotTrail } from '../annotate';
import { backOut, clamp01, easeIn, inOut, lerp, smooth, win } from './motion';
import { canvasOf, penOf, textureOf, vec, type Pen } from './canvas';
import { foldPlane, planeGeometry, roundedBlock } from './shapes';
import { createLabelMaterial, fontFamilies, type LabelMaterial } from '../label';
import { SOCIALS } from '@/content/site';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * Contact: the glass from the start, finished.
 *
 * The iced matcha the homepage made is almost gone: a little is left at the
 * bottom with three melting cubes, a paper straw leans on the rim and moves
 * with the glass, and green traces mark where the drink stood. A receipt
 * slides in beside it, printed with John's name and where to find him, and
 * its green stub carries his email.
 *
 * Each round, the stub tears off along its perforation and folds itself into
 * a paper airplane, which flies round the glass (the cubes shift as it passes)
 * to the envelope, which opens to take it and folds itself shut again. The
 * envelope, a contact card and a branch glyph float about the glass as
 * Email, LinkedIn and GitHub, and turn to face the visitor in turn.
 *
 * They are links: the envelope writes an email (and the stub goes at once if
 * it has not gone yet), the other two open in a new tab. A click on the
 * glass shifts the ice. The story is a function of the round's time; the
 * floating is on the clock, so a click that moves the story on jumps nothing.
 */

const URL = '/models/stage/matcha.glb';

// the glass and what is left in it (the glass's frame; must match build_matcha.py)
const innerR = (y: number) => 0.247 + ((y - 0.115) * (0.289 - 0.247)) / (0.95 - 0.115);
const LIQ_BOTTOM = 0.1;
const LEFT = 0.146;
const WAS = 0.77;
const GS = 1.3;
const RIM_Y = 0.955;

// the receipt (its own frame: x across, y up from the perforation, z toward the viewer)
const RW = 0.38;
const BODY = 0.52;
const CURL = 0.1;
const CURL_R = 0.05;
const STUB = 0.12;
const PRINT_W = 768;
const PRINT_H = Math.round((PRINT_W * BODY) / RW);
const STUB_W = 1024;
const STUB_H = Math.round((STUB_W * STUB) / RW);

// the envelope (its back's face is at z = 0.004, its flaps lie just above it)
const EW = 0.32;
const EH = 0.21;
/** where the letter lies in it: on the back, under the flaps */
const SLOT_Z = 0.0049;

/** the round (seconds) */
const T = {
  len: 24,
  slide: 0.2,
  slid: 1.7,
  tear: 7.0,
  torn: 7.6,
  lifted: 8.3,
  fold: 7.8,
  folded: 8.8,
  open: 8.0,
  opened: 9.2,
  fly: 8.6,
  landed: 12.6,
  seal: 12.75,
  sealed: 14.15,
  present: 14.2,
  presented: 16.6,
  other: 17.4,
  othered: 19.8,
  out: 22.2,
  gone: 23.6,
  again: 3.0,
  still: 4.0,
} as const;

type Emblem = 'email' | 'linkedin' | 'github';
const EMBLEMS: Emblem[] = ['email', 'linkedin', 'github'];
type Obj = Emblem | 'glass' | 'receipt';

interface Spot {
  at: [number, number, number];
  rot: [number, number, number];
  scale: number;
}

interface Layout {
  glass: [number, number, number];
  receipt: Spot;
  email: Spot;
  linkedin: Spot;
  github: Spot;
}

const WIDE: Layout = {
  glass: [-0.08, 0.34, -0.24],
  receipt: { at: [0.92, 0.5, 0.32], rot: [-0.1, -0.4, 0.04], scale: 1.55 },
  email: { at: [-1.0, 1.32, -0.08], rot: [0.06, 0.4, -0.08], scale: 1.05 },
  linkedin: { at: [-1.04, 0.66, 0.3], rot: [-0.05, 0.44, 0.06], scale: 1.0 },
  github: { at: [0.94, 1.5, -0.4], rot: [0.04, -0.42, 0.06], scale: 1.0 },
};

const COMPACT: Layout = {
  glass: [-0.04, 0.4, -0.2],
  receipt: { at: [0.62, 0.5, 0.36], rot: [-0.1, -0.36, 0.04], scale: 1.0 },
  email: { at: [-0.74, 1.66, -0.1], rot: [0.06, 0.34, -0.08], scale: 1.25 },
  linkedin: { at: [-0.8, 0.7, 0.36], rot: [-0.05, 0.4, 0.06], scale: 1.2 },
  github: { at: [0.76, 1.72, -0.36], rot: [0.04, -0.36, 0.06], scale: 1.2 },
};

/** each thing floats in its own time: bob (s), its phase, and how far it leans toward the pointer */
const FLOAT: Record<Obj, { bob: number; ph: number; amp: number; yaw: number; pitch: number }> = {
  glass: { bob: 7.3, ph: 0.0, amp: 0.012, yaw: 0.0, pitch: 0.0 },
  receipt: { bob: 5.9, ph: 1.3, amp: 0.016, yaw: 0.14, pitch: 0.06 },
  email: { bob: 4.7, ph: 2.6, amp: 0.022, yaw: 0.26, pitch: 0.12 },
  linkedin: { bob: 5.3, ph: 4.1, amp: 0.02, yaw: 0.22, pitch: 0.1 },
  github: { bob: 6.1, ph: 5.2, amp: 0.024, yaw: 0.24, pitch: 0.12 },
};

const POSE_WIDE: CameraPose = { target: [0.0, 0.88, 0.0], az: 0, el: 9, fov: 26, fit: [3.25, 2.5], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0.0, 0.86, 0.02], az: 0, el: 11, fov: 32, fit: [2.3, 2.88], frac: [0.98, 0.42], shift: [0, 0.4] };

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const M1 = new THREE.Matrix4();
const E1 = new THREE.Euler();
const ZERO2 = new THREE.Vector2();
const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Q3 = new THREE.Quaternion();

/** the sheet of a plane, laid in the stub: its nose along the receipt (+X), its top toward the viewer (+Z) */
const Q_STUB = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec(0, 1, 0), vec(0, 0, 1), vec(1, 0, 0)));

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a receipt: flat at the perforation, bowed a little across, its top curling back as if off the roll */
function receiptGeometry() {
  const geo = new THREE.PlaneGeometry(RW, BODY, 8, 56);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const s0 = BODY - CURL;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const s = pos.getY(i) + BODY / 2;
    const bow = 0.012 * (1 - ((2 * x) / RW) ** 2) * smooth(clamp01(s / 0.16));
    let y = s;
    let z = bow;
    if (s > s0) {
      const a = (s - s0) / CURL_R;
      y = s0 + CURL_R * Math.sin(a);
      z = bow - CURL_R * (1 - Math.cos(a));
    }
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, x / RW + 0.5, s / BODY);
  }
  geo.computeVertexNormals();
  return geo;
}

/** the same surface lifted off the paper along its normals (for what is printed on it) */
function liftedCopy(geo: THREE.BufferGeometry, by: number) {
  const g = geo.clone();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * by, pos.getY(i) + nor.getY(i) * by, pos.getZ(i) + nor.getZ(i) * by);
  return g;
}

/** a triangle flap hinged on its own x axis (or y), reaching `reach` from it */
function flapGeometry(base: number, reach: number, along: 'x' | 'y') {
  const s = new THREE.Shape();
  if (along === 'y') {
    // hinge on the y axis, the point toward +x
    s.moveTo(0, base / 2 - 0.004);
    s.lineTo(reach, 0);
    s.lineTo(0, -base / 2 + 0.004);
  } else {
    // hinge on the x axis, the point toward +y
    s.moveTo(-base / 2 + 0.004, 0);
    s.lineTo(base / 2 - 0.004, 0);
    s.lineTo(0, reach);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.0016, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0016, bevelSegments: 1, curveSegments: 2 });
  return g;
}

/** a git branch: two commits on a line, and a third that branched off and comes back into it */
function branchGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const ring = (x: number, y: number) => {
    const g = new THREE.TorusGeometry(0.026, 0.0085, 10, 32);
    g.translate(x, y, 0);
    parts.push(g);
  };
  ring(-0.045, 0.09);
  ring(-0.045, -0.09);
  ring(0.052, 0.058);
  const line = new THREE.CylinderGeometry(0.0085, 0.0085, 0.128, 12);
  line.translate(-0.045, 0, 0);
  parts.push(line);
  const curve = new THREE.CubicBezierCurve3(vec(0.052, 0.0235, 0), vec(0.052, -0.02, 0), vec(-0.045, 0.01, 0), vec(-0.045, -0.04, 0));
  parts.push(new THREE.TubeGeometry(curve, 24, 0.0085, 10, false));
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** the triangles of a mesh that lie wholly below a height (the rest of a drink that is gone) */
function trimmedBelow(src: THREE.BufferGeometry, y: number) {
  const pos = src.getAttribute('position') as THREE.BufferAttribute;
  const g = src.clone();
  const keep: number[] = [];
  const idx = src.index;
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    const a = idx ? idx.getX(i) : i;
    const b = idx ? idx.getX(i + 1) : i + 1;
    const c = idx ? idx.getX(i + 2) : i + 2;
    if (Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) <= y) keep.push(a, b, c);
  }
  g.setIndex(keep);
  return g;
}

/** merge non-indexed copies of geometries with position and normal only */
function mergeGeometries(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  let n = 0;
  for (const f of flat) n += f.getAttribute('position').count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  let o = 0;
  for (const f of flat) {
    const p = f.getAttribute('position') as THREE.BufferAttribute;
    const q = f.getAttribute('normal') as THREE.BufferAttribute;
    pos.set(p.array as Float32Array, o * 3);
    nor.set(q.array as Float32Array, o * 3);
    o += p.count;
  }
  for (let i = 0; i < flat.length; i++) if (flat[i] !== parts[i]) flat[i].dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

export async function createContact(ctx: SceneContext): Promise<StageScene> {
  const s = new ContactScene(ctx);
  await s.build();
  return s;
}

interface Cube {
  node: THREE.Mesh;
  rest: THREE.Vector3;
  q: THREE.Quaternion;
  x: Spring;
  z: Spring;
  turn: Spring;
}

interface Flap {
  pivot: THREE.Group;
  axis: 'x' | 'y';
}

class ContactScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private dotted: Record<string, Dotted> = {};
  private g = {} as Record<Obj, THREE.Group>;
  private owner = new Map<THREE.Object3D, Obj>();
  private mats: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private fam = fontFamilies();

  // the glass
  private liquid!: Liquid;
  private glassFrame = new THREE.Group();
  private cubes: Cube[] = [];
  private straw!: THREE.Mesh;
  private strawSwing = new Spring(0, { frequency: 0.9, damping: 0.35 });
  private glassTip = new Spring(0, { frequency: 1.6, damping: 0.3 });
  private traces!: DotTrail;
  /** the round whose flight has shifted the ice */
  private nudged = -1;

  // the receipt
  private paper!: THREE.Mesh;
  private print!: { pen: Pen; tex: THREE.CanvasTexture; ink: { g: CanvasRenderingContext2D; tex: THREE.CanvasTexture } };
  private stub!: THREE.Mesh;
  private stubMat!: THREE.ShaderMaterial;
  private flight = new THREE.CatmullRomCurve3([vec(0, 0, 0), vec(0, 1, 0)], false, 'centripetal', 0.5);
  private flown = false;
  private wake!: DotTrail;
  private launch = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 };
  private stamp = '';
  /** how much of the receipt is here (it slides in and out) */
  private receiptK = 1;

  // the envelope
  private flaps: Flap[] = [];
  private seal!: THREE.Mesh;
  private labels = {} as Record<Emblem, { mesh: THREE.Mesh; mat: LabelMaterial }>;
  private face = {} as Record<Emblem, number>;

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private hot: Record<Obj, number> = { email: 0, linkedin: 0, github: 0, glass: 0, receipt: 0 };
  private hovered: Obj | null = null;
  private ptr = new THREE.Vector2();
  private ptrS = new THREE.Vector2();
  private snap = true;

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
    for (const e of EMBLEMS) this.face[e] = 0;
  }

  private onMove = (e: PointerEvent) => {
    this.ptr.set((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
  };

  async build() {
    const S = this.ctx.spacing;
    this.group.name = 'scene:contact';
    try {
      await Promise.all([
        document.fonts.load(`700 64px ${this.fam.mono}`),
        document.fonts.load(`500 30px ${this.fam.mono}`),
        document.fonts.load(`700 44px ${this.fam.sans}`),
      ]);
    } catch {
      // fallback fonts still print
    }
    const gltf = await loadGLB(URL);
    const n = meshesOf(gltf.scene);
    const get = (name: string) => {
      const x = n.get(name);
      if (!x) throw new Error(`matcha.glb: no ${name}`);
      return x;
    };
    const objs: Obj[] = ['glass', 'receipt', ...EMBLEMS];
    for (const k of objs) {
      const g = new THREE.Group();
      g.name = `contact:${k}`;
      this.g[k] = g;
      this.group.add(g);
    }

    // --- the glass, what is left in it, three cubes and the straw -------------
    const gf = this.glassFrame;
    gf.scale.setScalar(GS);
    this.g.glass.add(gf);
    const glass = get('glass');
    const body = get('liquid');
    const surface = get('surface');
    const straw = get('straw');
    const ices = [2, 3, 4].map((i) => get(`ice_${i}`));
    for (const o of [glass, body, surface, straw, ...ices]) {
      o.position.set(0, 0, 0);
      o.quaternion.identity();
    }
    gf.add(glass, body, surface, straw, ...ices);
    straw.scale.setScalar(1.45);
    this.straw = straw;
    const g = S / GS;
    const jobs: [string, THREE.Mesh, Parameters<typeof dotMesh>[1]][] = [
      ['glass', glass, { spacing: g, glass: true, haze: 0.008, twoSided: true, rim: 0, max: 130000 }],
      ['straw', straw, { spacing: (g / 1.45) * 0.95, albedo: 0.94, rim: 0.3, hull: 0.7 }],
      ...ices.map((ice, i): [string, THREE.Mesh, Parameters<typeof dotMesh>[1]] => [
        `ice_${i}`,
        ice,
        { spacing: g * 0.7, glass: true, haze: 0.07, twoSided: true, rim: 0, seed: `ice${i}` },
      ]),
    ];

    // --- the receipt ------------------------------------------------------------
    const rg = receiptGeometry();
    const printCanvas = canvasOf(PRINT_W, PRINT_H);
    const printTex = textureOf(printCanvas);
    const inkCanvas = canvasOf(PRINT_W, PRINT_H);
    const ig = inkCanvas.getContext('2d', { willReadFrequently: true })!;
    const inkTex = new THREE.CanvasTexture(inkCanvas);
    inkTex.colorSpace = THREE.NoColorSpace;
    inkTex.anisotropy = 4;
    this.textures.push(printTex, inkTex);
    this.print = { pen: penOf(printCanvas, this.fam), tex: printTex, ink: { g: ig, tex: inkTex } };
    this.drawInk();
    this.drawPrint();
    this.paper = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ visible: false }));
    this.paper.name = 'receipt';
    this.g.receipt.add(this.paper);
    jobs.push(['receipt', this.paper, { spacing: S * 0.62, map: inkTex, albedo: 1.5, rim: 0, ao: 0, twoSided: true, hull: 0.7, contrast: 0.9, seed: 'receipt' }]);
    const printMat = createLabelMaterial(printTex, false);
    this.mats.push(printMat);
    const printed = new THREE.Mesh(liftedCopy(rg, 0.0022), printMat);
    printed.renderOrder = 3;
    printed.name = 'receipt';
    this.g.receipt.add(printed);

    // the stub: a green sheet under the perforation that becomes the airplane
    const stubCanvas = canvasOf(STUB_W, STUB_H);
    const stubTex = textureOf(stubCanvas);
    this.textures.push(stubTex);
    this.drawStub(stubCanvas);
    this.stubMat = createSolidMaterial({
      face: [PALETTE.emerald, PALETTE.emerald],
      side: [PALETTE.emeraldDeep, PALETTE.emeraldDeep],
      faceAxis: [0, 1, 0],
      spec: 0.12,
      map: stubTex,
    });
    this.stubMat.side = THREE.DoubleSide;
    this.mats.push(this.stubMat);
    this.stub = new THREE.Mesh(planeGeometry(STUB / 2, RW / 2, true), this.stubMat);
    this.stub.name = 'stub';
    this.stub.renderOrder = 3;
    this.g.receipt.add(this.stub);
    this.wake = new DotTrail(420, 2.0, 'accent');
    this.wake.fade = 0;
    this.group.add(this.wake.points);

    // --- the emblems --------------------------------------------------------------
    const letter = createLetterMaterial();
    letter.side = THREE.DoubleSide;
    const lighter = createSolidMaterial({ face: ['#C9CCC7', '#3A3E3B'], side: [PALETTE.midGrey, '#7C817D'], faceAxis: [0, 0, 1], spec: 0.06 });
    lighter.side = THREE.DoubleSide;
    const emerald = createSolidMaterial({ face: [PALETTE.emeraldBright, PALETTE.emerald], side: [PALETTE.emerald, PALETTE.emeraldDeep], faceAxis: [0, 0, 1], spec: 0.3 });
    this.mats.push(letter, lighter, emerald);

    // email: an envelope seen from the back, its four flaps folding over it
    const env = new THREE.Group();
    const back = new THREE.Mesh(roundedBlock(EW, EH, 0.008, 0.008, 0.0025), letter);
    back.name = 'envelope';
    env.add(back);
    const flap = (axis: 'x' | 'y', base: number, reach: number, at: [number, number], rotZ: number, layer: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(at[0], at[1], 0.0057 + layer);
      pivot.rotation.z = rotZ;
      const m = new THREE.Mesh(flapGeometry(base, reach, axis), lighter);
      m.name = 'envelope';
      const hinge = new THREE.Group();
      hinge.add(m);
      pivot.add(hinge);
      env.add(pivot);
      this.flaps.push({ pivot: hinge, axis });
    };
    // the sides first, then the bottom, the top last (it closes over the others)
    flap('y', EH, EW * 0.56, [-EW / 2, 0], 0, 0.001);
    flap('y', EH, EW * 0.56, [EW / 2, 0], Math.PI, 0.0018);
    flap('x', EW, EH * 0.62, [0, -EH / 2], 0, 0.0034);
    flap('x', EW, EH * 0.64, [0, EH / 2], Math.PI, 0.005);
    this.seal = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 28), emerald);
    this.seal.rotation.x = Math.PI / 2;
    this.seal.position.set(0, EH * 0.64 - 0.03, 0.0042);
    this.seal.name = 'envelope';
    this.flaps[3].pivot.add(this.seal);
    this.g.email.add(env);

    // linkedin: a contact card
    const card = new THREE.Mesh(roundedBlock(0.27, 0.17, 0.014, 0.016, 0.004), letter);
    card.name = 'card';
    const cardFace = canvasOf(540, 340);
    const cp = penOf(cardFace, this.fam);
    this.drawCard(cp);
    const cardTex = textureOf(cardFace);
    this.textures.push(cardTex);
    const cardMat = createLabelMaterial(cardTex, true);
    this.mats.push(cardMat);
    const cardPrint = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.17), cardMat);
    cardPrint.position.z = 0.0075;
    cardPrint.renderOrder = 3;
    cardPrint.name = 'card';
    this.g.linkedin.add(card, cardPrint);

    // github: a branch
    const branch = new THREE.Mesh(branchGeometry(), letter);
    branch.name = 'branch';
    this.g.github.add(branch);

    // their names, under each
    const names: Record<Emblem, string> = { email: 'EMAIL', linkedin: 'LINKEDIN ↗', github: 'GITHUB ↗' };
    const below: Record<Emblem, number> = { email: -EH / 2 - 0.06, linkedin: -0.085 - 0.06, github: -0.12 - 0.05 };
    for (const e of EMBLEMS) {
      const c = canvasOf(512, 96);
      const p = penOf(c, this.fam);
      p.txt(names[e], 256, 66, p.font(500, 46, true), 1, 'center');
      const tex = textureOf(c);
      this.textures.push(tex);
      const mat = createLabelMaterial(tex, false);
      this.mats.push(mat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 * (96 / 512)), mat);
      mesh.position.set(0, below[e], 0.006);
      mesh.renderOrder = 3;
      mesh.name = `${e}:label`;
      this.g[e].add(mesh);
      this.labels[e] = { mesh, mat };
    }

    // --- dots -------------------------------------------------------------------
    // only the bottom of the drink is left: the rest of its wall would be dots that never show
    const whole = body.geometry;
    body.geometry = trimmedBelow(whole, LEFT + 0.06);
    whole.dispose();
    const [done, liquid] = await Promise.all([
      Promise.all(jobs.map(([, m, spec]) => dotMesh(m, spec))),
      createLiquid(body, surface, { spacing: g, glassScale: GS, radiusAt: (y) => innerR(y) - 0.005, bottom: LIQ_BOTTOM, top: 0.26 }),
    ]);
    done.forEach((d, i) => {
      this.dotted[jobs[i][0]] = d;
      this.parts.push(d);
      this.points += d.count;
    });
    this.liquid = liquid;
    this.points += liquid.count;
    gf.add(liquid.volume);
    const lu = liquid.uniforms;
    lu.uLevel.value = LEFT;
    lu.uLayer.value = 0.34;
    lu.uMix.value = 1;
    lu.uPlume.value = 0;
    lu.uSpread.value = 0;
    lu.uImpact.value.set(0.02, 0.01);
    liquid.surface.visible = true;
    liquid.surface.position.set(0, LEFT, 0);
    const rr = innerR(LEFT) - 0.006;
    liquid.surface.scale.set(rr, 1, rr);

    // the cubes, resting on the bottom in what is left
    const rest: [number, number, number][] = [
      [0.1, 0, 0.05],
      [-0.09, 0, 0.07],
      [0.01, 0, -0.11],
    ];
    ices.forEach((ice, i) => {
      ice.scale.setScalar(0.74);
      ice.geometry.computeBoundingBox();
      const b = ice.geometry.boundingBox!;
      const size = (b.max.y - b.min.y) * 0.74;
      this.cubes.push({
        node: ice,
        rest: new THREE.Vector3(rest[i][0], 0.093 + size / 2, rest[i][2]),
        q: new THREE.Quaternion().setFromEuler(E1.set(0.05 * (i - 1), 0.7 * i + 0.4, 0.06 * (1 - i))),
        x: new Spring(0, { frequency: 1.4, damping: 0.4 }),
        z: new Spring(0, { frequency: 1.3, damping: 0.4 }),
        turn: new Spring(0, { frequency: 1.1, damping: 0.45 }),
      });
    });

    // green traces: broken rings where the drink stood as it went down, and a few slow runs from them
    this.traces = new DotTrail(1400, 1.3, 'accent');
    const tr: THREE.Vector3[][] = [];
    const rnd = rng(17);
    const onWall = (a: number, y: number) => {
      const r = innerR(y) - 0.0025;
      return vec(Math.cos(a) * r, y, Math.sin(a) * r);
    };
    const rings: [number, number][] = [
      [WAS, 0.55],
      [0.58, 0.3],
      [0.4, 0.22],
    ];
    const starts: [number, number][] = [];
    for (const [y, cover] of rings) {
      const pieces = 3 + Math.floor(rnd() * 3);
      for (let k = 0; k < pieces; k++) {
        const a0 = (k / pieces) * Math.PI * 2 + rnd() * 0.8;
        const a1 = a0 + ((cover * Math.PI * 2) / pieces) * (0.6 + rnd() * 0.8);
        const run: THREE.Vector3[] = [];
        for (let a = a0; a <= a1; a += 0.025) run.push(onWall(a, y + 0.003 * Math.sin(a * 11 + k) + 0.002 * Math.sin(a * 37)));
        tr.push(run);
        if (rnd() < 0.5) starts.push([a0 + (a1 - a0) * rnd(), y]);
      }
    }
    for (const [a, y0] of starts.slice(0, 7)) {
      const len = 0.03 + rnd() * 0.12;
      const run: THREE.Vector3[] = [];
      const wob = 3 + rnd() * 4;
      for (let y = y0; y >= y0 - len; y -= 0.006) run.push(onWall(a + 0.006 * Math.sin((y0 - y) * 40 * wob), y));
      // a bead where it stopped
      const end = run[run.length - 1].y;
      for (let k = 0; k <= 8; k++) run.push(onWall(a + 0.004 * Math.cos((k / 8) * Math.PI * 2), end - 0.004 - 0.004 * Math.sin((k / 8) * Math.PI * 2)));
      tr.push(run);
    }
    this.traces.set(tr, 0.006);
    this.traces.draw = 1;
    this.traces.fade = 0.45;
    gf.add(this.traces.points);

    const target = new THREE.MeshBasicMaterial({ visible: false });
    this.mats.push(target);
    const hits = EMBLEMS.map((e) => {
      const [w, h, y] = e === 'email' ? [EW + 0.08, EH + 0.18, -0.045] : e === 'linkedin' ? [0.34, 0.32, -0.06] : [0.3, 0.4, -0.05];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), target);
      m.position.set(0, y, 0.002);
      m.name = `${e}:hit`;
      this.g[e].add(m);
      return m;
    });
    for (const k of objs) this.g[k].traverse((o) => this.owner.set(o, k));
    this.owner.set(this.stub, 'receipt');
    this.pickables = [glass, straw, ...ices, this.paper, printed, this.stub, ...hits];

    window.addEventListener('pointermove', this.onMove, { passive: true });
    this.enter('still');
  }

  // --- print ------------------------------------------------------------------------

  /** where the print starts and its lines, top down (canvas pixels) */
  private lines() {
    const H = PRINT_H;
    // the top curls away, so the print starts below it
    const top = H * (1 - (BODY - CURL - 0.035) / BODY);
    return { name: top, role1: top + 50, role2: top + 86, rule1: top + 120, links: top + 178, rule2: top + 374, date: top + 410, code: top + 440 };
  }

  /** for the dots: the paper, its dashed rules, a barcode and the perforation (dark on white) */
  private drawInk() {
    const ink = this.print.ink.g;
    const W = PRINT_W;
    const H = PRINT_H;
    const at = this.lines();
    ink.fillStyle = '#fff';
    ink.fillRect(0, 0, W, H);
    ink.fillStyle = '#000';
    const rule = (yy: number) => {
      for (let x = 40; x < W - 40; x += 18) ink.fillRect(x, yy, 10, 3);
    };
    rule(at.rule1);
    rule(at.rule2);
    // a barcode: the same bars on every visit
    const r = rng(1863);
    let x = 64;
    const bh = Math.min(96, H * 0.93 - at.code - 24);
    while (x < W - 64) {
      const w = 3 + Math.floor(r() * 4) * 3;
      if (r() > 0.38) ink.fillRect(x, at.code, w, bh);
      x += w + 3 + Math.floor(r() * 3) * 2;
    }
    for (let px = 6; px < W - 6; px += 16) ink.fillRect(px, H - 7, 8, 4);
    this.print.ink.tex.needsUpdate = true;
  }

  /** the words (white on clear: the label shader inks them), dated now */
  private drawPrint() {
    const now = new Date();
    const date = `${String(now.getDate()).padStart(2, '0')} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (`${date} ${time}` === this.stamp) return;
    this.stamp = `${date} ${time}`;
    const { pen } = this.print;
    const W = PRINT_W;
    pen.g.clearRect(0, 0, W, PRINT_H);
    const mono = (w: number, px: number) => pen.font(w, px, true);
    const at = this.lines();
    pen.txt('JOHN NGUYEN', W / 2, at.name, mono(700, 64), 1, 'center');
    pen.txt('COMPUTER SCIENCE', W / 2, at.role1, mono(500, 28), 0.72, 'center');
    pen.txt('UNIVERSITY OF GUELPH', W / 2, at.role2, mono(500, 28), 0.72, 'center');
    let y = at.links;
    for (const s of SOCIALS.filter((x) => x.key !== 'email')) {
      pen.txt(s.label.toUpperCase(), 44, y, mono(500, 26), 0.62);
      pen.txt('↗', W - 44, y, mono(500, 26), 0.62, 'right');
      y += 40;
      const shown = s.href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').replace('linkedin.com/in/', 'in/');
      pen.txt(shown, 44, y, mono(600, 32), 1);
      y += 58;
    }
    pen.txt(date, 44, at.date, mono(500, 28), 0.8);
    pen.txt(time, W - 44, at.date, mono(500, 28), 0.8, 'right');
    this.print.tex.needsUpdate = true;
  }

  private drawStub(c: HTMLCanvasElement) {
    const g = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#FAFAF7';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = `500 40px ${this.fam.mono}`;
    g.globalAlpha = 0.82;
    g.fillText('EMAIL', 56, H * 0.38);
    g.globalAlpha = 1;
    const email = SOCIALS.find((s) => s.key === 'email')!.href.replace('mailto:', '');
    let px = 66;
    g.font = `700 ${px}px ${this.fam.mono}`;
    while (px > 30 && g.measureText(email).width > W - 112) {
      px -= 2;
      g.font = `700 ${px}px ${this.fam.mono}`;
    }
    g.fillText(email, 56, H * 0.38 + px + 14);
  }

  private drawCard(p: Pen) {
    const g = p.g;
    g.clearRect(0, 0, 540, 340);
    g.lineWidth = 12;
    g.beginPath();
    g.arc(118, 136, 58, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(118, 124, 20, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(118, 176, 34, 22, 0, Math.PI, Math.PI * 2);
    g.fill();
    p.txt('John', 214, 122, p.font(700, 50), 1);
    p.txt('Nguyen', 214, 176, p.font(700, 50), 1);
    p.box(56, 236, 300, 16, 8, 0.55, 0);
    p.box(56, 270, 200, 16, 8, 0.4, 0);
  }

  // ----------------------------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    this.seq = mode === 'still' ? T.still : mode === 'again' ? T.again : 0;
    if (mode === 'still') this.round = 0;
    this.prev = this.seq - 1e-3;
    this.flown = false;
    this.nudged = -1;
    this.snap = true;
    this.apply(0);
  }

  hover(o: THREE.Object3D | null) {
    this.hovered = o ? (this.owner.get(o) ?? null) : null;
  }

  pick(o: THREE.Object3D) {
    const k = this.owner.get(o);
    if (!k) return;
    if (k === 'email' || o === this.stub) {
      const email = SOCIALS.find((s) => s.key === 'email')!.href;
      // the stub goes now, if it is still there and the receipt has arrived
      if (!this.reduced && this.seq >= T.slid && this.seq < T.tear) {
        this.seq = T.tear;
        this.prev = T.tear - 1e-3;
      }
      window.location.href = email;
      return;
    }
    if (k === 'linkedin' || k === 'github') {
      const s = SOCIALS.find((x) => x.key === k)!;
      window.open(s.href, '_blank', 'noopener,noreferrer');
      return;
    }
    if (k === 'glass' && !this.reduced) this.nudge(1);
    if (k === 'receipt' && !this.reduced) this.glassTip.kick(0.25);
  }

  /** the cubes shift (and the straw rattles) */
  private nudge(k: number) {
    const r = rng(Math.floor(this.clock * 1000));
    for (const c of this.cubes) {
      c.x.kick((r() - 0.5) * 0.5 * k);
      c.z.kick((r() - 0.5) * 0.5 * k);
      c.turn.kick((r() - 0.5) * 2.4 * k);
    }
    this.strawSwing.kick((r() > 0.5 ? 1 : -1) * 0.9 * k);
    this.glassTip.kick(0.18 * k);
    this.liquid.uniforms.uRipple.value.set(0.02, 0.0, this.time, 0.7 * k);
  }

  private time = 0;

  update(dt: number, time = 0) {
    this.time = time;
    if (this.playing) {
      this.seq += dt;
      if (this.seq >= T.len) {
        this.seq -= T.len;
        this.prev -= T.len;
        this.round++;
      }
    }
    this.clock += dt;
    const k = 1 - Math.exp(-dt * 3.2);
    this.ptrS.lerp(this.reduced ? ZERO2 : this.ptr, k);
    const objs: Obj[] = ['glass', 'receipt', ...EMBLEMS];
    for (const o of objs) this.hot[o] += ((this.hovered === o ? 1 : 0) - this.hot[o]) * (1 - Math.exp(-dt * 7));
    for (const c of this.cubes) {
      c.x.step(dt);
      c.z.step(dt);
      c.turn.step(dt);
    }
    this.strawSwing.step(dt);
    this.glassTip.step(dt);
    this.apply(dt);
  }

  // ----------------------------------------------------------------------------------

  private apply(dt: number) {
    const t = this.reduced ? T.still : this.seq;
    const L = this.ctx.compact() ? COMPACT : WIDE;
    // each receipt is dated when it arrives
    if (t < T.slide) this.drawPrint();
    this.placeGlass(L);
    this.placeReceipt(L, t);
    for (const e of EMBLEMS) this.placeEmblem(e, L[e], t, dt);
    this.envelope(t);
    this.airplane(t, dt);
    this.presence();
    this.prev = this.seq;
    this.snap = false;
  }

  private bob(o: Obj) {
    if (this.reduced) return 0;
    const f = FLOAT[o];
    return Math.sin((this.clock / f.bob) * Math.PI * 2 + f.ph) * f.amp;
  }

  private placeGlass(L: Layout) {
    const g = this.g.glass;
    g.position.set(L.glass[0], L.glass[1] + this.bob('glass'), L.glass[2]);
    const still = this.reduced;
    const c = this.clock;
    g.rotation.set(still ? 0 : Math.sin(c * 0.41) * 0.012 + this.glassTip.value * 0.25, 0, still ? 0 : Math.sin(c * 0.33 + 1) * 0.014 - this.glassTip.value * 0.12);
    // the cubes rest on the bottom, shifting when nudged
    for (const [i, cube] of this.cubes.entries()) {
      const n = cube.node;
      const drift = still ? 0 : 1;
      n.position.set(
        cube.rest.x + cube.x.value * 0.06 + Math.sin(c * 0.23 + i * 2.1) * 0.004 * drift,
        cube.rest.y + Math.abs(cube.x.value + cube.z.value) * 0.03,
        cube.rest.z + cube.z.value * 0.06 + Math.cos(c * 0.19 + i * 1.7) * 0.004 * drift,
      );
      n.quaternion.copy(cube.q);
      Q1.setFromAxisAngle(UP, cube.turn.value * 0.5 + (still ? 0 : Math.sin(c * 0.13 + i) * 0.05));
      n.quaternion.premultiply(Q1);
    }
    // the straw leans on the rim and slides round it a little
    const a = -2.2 + (still ? 0 : Math.sin(c * 0.21) * 0.32) + this.strawSwing.value * 0.35;
    const foot = V1.set(0.07 - Math.cos(a) * 0.05, 0.098, 0.04 - Math.sin(a) * 0.05);
    const rimR = innerR(RIM_Y) - 0.012;
    const lean = V2.set(Math.cos(a) * rimR, RIM_Y, Math.sin(a) * rimR).sub(foot).normalize();
    this.straw.position.copy(foot);
    this.straw.quaternion.setFromUnitVectors(UP, lean);
    // what is left turns slowly
    const u = this.liquid.uniforms;
    u.uFlow.value = still ? 0 : c * 0.35;
    this.glassFrame.updateMatrixWorld(true);
    u.uToGlass.value.copy(this.glassFrame.matrixWorld).invert();
  }

  private placeReceipt(L: Layout, t: number) {
    const s = L.receipt;
    const g = this.g.receipt;
    const inP = this.reduced ? 1 : backOut(win(t, T.slide, T.slid), 1.1);
    const outP = this.reduced ? 0 : easeIn(win(t, T.out, T.gone));
    const away = (1 - inP) * 1.5 + outP * 1.5;
    const f = FLOAT.receipt;
    g.position.set(s.at[0] + away, s.at[1] + this.bob('receipt') - (1 - inP) * 0.1, s.at[2] + away * 0.25);
    const flutter = this.reduced ? 0 : Math.sin(this.clock * 1.1) * 0.02;
    g.rotation.set(
      s.rot[0] + this.ptrS.y * f.pitch + flutter * 0.5,
      s.rot[1] - away * 0.4 + this.ptrS.x * f.yaw,
      s.rot[2] + (1 - inP) * 0.3 - outP * 0.25 + flutter,
      'YXZ',
    );
    g.scale.setScalar(s.scale * (1 + 0.02 * this.hot.receipt));
    this.receiptK = clamp01(1 - away / 1.2);
  }

  private placeEmblem(e: Emblem, s: Spot, t: number, dt: number) {
    const g = this.g[e];
    const f = FLOAT[e];
    g.position.set(s.at[0], s.at[1] + this.bob(e), s.at[2]);
    g.rotation.set(s.rot[0] + this.ptrS.y * f.pitch, s.rot[1] + this.ptrS.x * f.yaw, s.rot[2], 'YXZ');
    // turning to the visitor: when hovered, and each in its turn
    let want = this.reduced ? 0 : this.hot[e];
    if (!this.reduced) {
      if (e === 'email') want = Math.max(want, smooth(win(t, T.present, T.present + 0.6)) * (1 - smooth(win(t, T.presented - 0.6, T.presented))));
      const other: Emblem = this.round % 2 ? 'github' : 'linkedin';
      if (e === other) want = Math.max(want, smooth(win(t, T.other, T.other + 0.6)) * (1 - smooth(win(t, T.othered - 0.6, T.othered))));
    }
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 6);
    this.face[e] += (want - this.face[e]) * k;
    const w = this.face[e];
    if (w > 0.001) {
      this.group.updateMatrixWorld();
      const cam = this.ctx.camera.getWorldPosition(V1);
      this.group.worldToLocal(cam);
      M1.lookAt(cam, g.position, UP);
      Q2.setFromRotationMatrix(M1);
      g.quaternion.slerp(Q2, w);
    }
    g.scale.setScalar(s.scale * (1 + (this.reduced ? 0 : 0.05 * this.hot[e])));
    this.labels[e].mat.uniforms.uHover.value = Math.max(this.hot[e], e === 'email' ? this.sent(t) : 0);
  }

  /** the email has gone: its name glows for a moment once the envelope is sealed */
  private sent(t: number) {
    if (this.reduced) return 0;
    return smooth(win(t, T.sealed - 0.2, T.sealed + 0.3)) * (1 - smooth(win(t, T.presented - 0.8, T.presented + 0.4)));
  }

  /** the envelope opens to take the airplane and folds itself shut */
  private envelope(t: number) {
    const still = this.reduced;
    // open: the top first, then the bottom, then the sides; shut in the opposite order
    const open = (i: number) => {
      if (still) return 0;
      const o = [2, 3, 1, 0][i];
      const a = smooth(win(t, T.open + o * 0.22, T.open + o * 0.22 + 0.5));
      const c = [0, 1, 2, 3][i];
      const b = smooth(win(t, T.seal + c * 0.3, T.seal + c * 0.3 + 0.5));
      return a * (1 - b);
    };
    this.flaps.forEach((f, i) => {
      const o = open(i) * 0.94;
      // the side flaps turn about y, the others about x; they all swing out through the front
      if (f.axis === 'y') f.pivot.rotation.set(0, -Math.PI * o, 0);
      else f.pivot.rotation.set(Math.PI * o, 0, 0);
    });
    const pop = still ? 1 : 1 - smooth(win(t, T.open - 0.3, T.open)) + backOut(win(t, T.sealed - 0.25, T.sealed + 0.2), 2);
    this.seal.scale.setScalar(Math.max(0.001, Math.min(1.25, pop)));
  }

  /** the stub on the receipt: in place (0), or torn away from the left and hanging from its right end (1) */
  private stubOn(p: number) {
    const st = this.stub;
    if (st.parent !== this.g.receipt) this.g.receipt.add(st);
    const ang = 0.22 * p;
    st.position.copy(V2.set(-RW / 2, -STUB / 2, 0).applyAxisAngle(Z_AXIS, ang)).add(V1.set(RW / 2, -0.01 * p, 0));
    Q1.setFromAxisAngle(Z_AXIS, ang);
    st.quaternion.copy(Q1).multiply(Q_STUB);
    st.scale.setScalar(1);
  }

  /** where it lets go of the receipt, in the scene's frame */
  private letGo() {
    const st = this.stub;
    this.g.receipt.updateMatrixWorld(true);
    M1.copy(this.g.receipt.matrix).multiply(st.matrix);
    M1.decompose(this.launch.p, this.launch.q, V3);
    this.launch.s = V3.x;
  }

  /** the stub: on the receipt, torn off, folded, flown to the envelope */
  private airplane(t: number, dt: number) {
    const st = this.stub;
    const geo = st.geometry;
    const w = this.wake;
    if (this.reduced || t < T.tear || t >= T.out) {
      this.stubOn(0);
      st.visible = this.reduced || t < T.tear;
      foldPlane(geo, 0);
      w.draw = -1;
      w.fade = 0;
      this.flown = false;
      return;
    }
    if (t < T.torn) {
      this.stubOn(smooth(win(t, T.tear, T.torn)));
      st.visible = true;
      foldPlane(geo, 0);
      w.draw = -1;
      this.flown = false;
      return;
    }
    // free of the receipt: from here it lives in the scene's frame
    if (!this.flown) {
      this.stubOn(1);
      this.letGo();
      this.group.add(st);
      this.layFlight();
      this.flown = true;
    }
    // the envelope floats, so the end of the flight follows it
    const env = this.g.email;
    env.updateMatrixWorld(true);
    const pts = this.flight.points;
    const slot = pts[pts.length - 1].set(0, 0, SLOT_Z).applyMatrix4(env.matrix);
    pts[pts.length - 2].set(0.06, 0.12, 0.26).applyMatrix4(env.matrix);
    this.flight.updateArcLengths();
    // inside: the flat letter, nose to the left, its print toward the viewer
    Q3.setFromRotationMatrix(M1.makeBasis(vec(0, -1, 0), vec(0, 0, 1), vec(-1, 0, 0))).premultiply(env.quaternion);

    const lift = smooth(win(t, T.torn, T.lifted));
    const u = inOut(win(t, T.fly, T.landed));
    const settle = smooth(win(u, 0.8, 1));
    // folded into a dart, and opened out again as it goes in
    foldPlane(geo, smooth(win(t, T.fold, T.folded)) * (1 - 0.85 * smooth(win(t, T.landed - 0.5, T.seal + 0.3))));
    if (t < T.fly) {
      this.flight.getPointAt(0, V1);
      st.position.lerpVectors(this.launch.p, V1, lift);
      this.flightQ(0, Q1);
      st.quaternion.slerpQuaternions(this.launch.q, Q1, lift);
    } else if (t < T.landed) {
      this.flight.getPointAt(u, st.position);
      this.flightQ(u, Q1);
      st.quaternion.slerpQuaternions(Q1, Q3, settle);
    } else {
      st.position.copy(slot);
      st.quaternion.copy(Q3);
    }
    // folding takes it down to a small dart (and a letter the envelope holds)
    st.scale.setScalar(this.launch.s * lerp(1, 0.42, smooth(win(t, T.torn, T.folded))));
    // under the top flap: gone
    st.visible = t < T.seal + 1.2;
    // its wake: drawn behind it, then gone
    w.draw = t < T.fly ? -1 : u;
    w.fade = 0.5 * (1 - smooth(win(t, T.landed - 0.4, T.landed + 0.8))) * clamp01((this.appear - 0.6) / 0.4);
    // over the glass: the cubes shift
    if (dt > 0 && this.nudged !== this.round && u > 0.4) {
      this.nudged = this.round;
      this.nudge(0.6);
    }
  }

  /** the flight for this round: round the back of the glass (over it, every other round) to the envelope */
  private layFlight() {
    const L = this.ctx.compact() ? COMPACT : WIDE;
    const gl = L.glass;
    const top = gl[1] + RIM_Y * GS;
    const p0 = this.launch.p.clone().add(vec(0.06, 0.22, 0.16));
    const over = this.round % 2 === 1;
    const via = over
      ? [vec(gl[0] + 0.62, top + 0.16, gl[2] + 0.32), vec(gl[0] + 0.12, top + 0.42, gl[2] + 0.06), vec(gl[0] - 0.42, top + 0.3, gl[2] - 0.18), vec(gl[0] - 0.62, top + 0.06, gl[2] + 0.26)]
      : [vec(gl[0] + 0.72, top - 0.12, gl[2] + 0.08), vec(gl[0] + 0.32, top + 0.04, gl[2] - 0.62), vec(gl[0] - 0.36, top + 0.18, gl[2] - 0.6), vec(gl[0] - 0.72, top + 0.08, gl[2] + 0.06)];
    const env = this.g.email;
    env.updateMatrixWorld(true);
    const pts = [p0, ...via, vec(0.06, 0.12, 0.26).applyMatrix4(env.matrix), vec(0, 0, SLOT_Z).applyMatrix4(env.matrix)];
    this.flight = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    this.wake.set([this.flight.getSpacedPoints(200)], 0.016);
  }

  /** nose along the flight, wings level, banking into the turns */
  private flightQ(u: number, out: THREE.Quaternion) {
    const a = clamp01(u);
    const tan = this.flight.getTangentAt(Math.min(0.999, a), V2).normalize();
    const ahead = this.flight.getTangentAt(Math.min(1, a + 0.05), V3).normalize();
    const bank = THREE.MathUtils.clamp((tan.x * ahead.z - tan.z * ahead.x) * 8, -0.6, 0.6);
    const x = V3.crossVectors(UP, tan).normalize();
    const y = V1.crossVectors(tan, x).normalize();
    out.setFromRotationMatrix(M1.makeBasis(x, y, tan));
    return out.multiply(Q2.setFromAxisAngle(Z_AXIS, -bank));
  }

  private presence() {
    const a = this.appear;
    for (const d of this.parts) {
      d.material.uniforms.uAppear.value = a;
      d.material.uniforms.uScatter.value = a < 0.999 ? this.scatter : 0;
      if (d.paper) d.paper.visible = a > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = a > 0.95;
    }
    const r = this.dotted.receipt;
    if (r) {
      r.material.uniforms.uFade.value = this.receiptK;
      if (r.paper) r.paper.visible = a > 0.9 && this.receiptK > 0.6;
      if (r.hull) (r.hull.material as THREE.Material).visible = a > 0.95 && this.receiptK > 0.9;
    }
    this.liquid.uniforms.uAppear.value = a;
    const solid = clamp01((a - 0.55) / 0.45);
    for (const m of this.mats) {
      const u = (m as THREE.ShaderMaterial).uniforms;
      if (u?.uOpacity) {
        u.uOpacity.value = solid * (m === this.stubMat || this.isPrint(m) ? this.receiptK : 1);
        m.transparent = u.uOpacity.value < 0.999 || (m as THREE.ShaderMaterial).name === 'stage:label';
      }
    }
    this.g.email.visible = this.g.linkedin.visible = this.g.github.visible = solid > 0.001;
    this.traces.fade = (this.ctx.compact() ? 0.32 : 0.45) * solid;
  }

  private isPrint(m: THREE.Material) {
    return (m as LabelMaterial).uniforms?.uMap?.value === this.print?.tex;
  }

  // ----------------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    this.scatter = scatter;
    this.presence();
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const a = clamp01((this.appear - 0.5) / 0.5);
    const cast = (i: number, o: THREE.Object3D, r: number, k: number) => {
      const lift = 1 / (1 + 1.6 * o.position.y);
      sh[i].set(o.position.x + 0.03, o.position.z + 0.04, r * (1.3 - 0.3 * lift), k * lift * strength * a);
    };
    cast(0, this.g.glass, 0.42, 1.0);
    cast(1, this.g.receipt, 0.24, 0.3 * this.receiptK);
    cast(2, this.g.linkedin, 0.16, 0.22);
    cast(3, this.g.email, 0.18, 0.16);
  }

  dispose() {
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
    this.traces.dispose();
    this.wake.dispose();
  }
}
