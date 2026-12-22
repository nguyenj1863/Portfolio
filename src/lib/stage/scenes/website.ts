import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createSolidMaterial, createStippleMaterial } from '../stipple/materials';
import { PLINTH_SHADOWS } from '../type';
import { DotTrail } from '../annotate';
import { clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { TechObjects, type Placement } from '../techobjects';
import { canvasOf, penOf, textureOf, type Pen } from './canvas';
import { createLabelMaterial, fontFamilies, type LabelMaterial } from '../label';
import type { CameraPose } from './legacy';
import type { EnterMode, SceneContext, StageScene } from './legacy';

/**
 * This website: the site taking itself apart.
 *
 * An editor window floating at the back types the lines that make the picture. The Blender
 * script lathes a teapot's outline, sweeps its spout and handle and bakes its
 * shading, and the wireframe draws itself as each line lands. Then the
 * browser's file loads it and samples dots on it, and they rain onto the
 * wire, every dot alike, until the shader's line lights them and they settle
 * into the finished stipple. The teapot rattles its lid and steams. Then it
 * takes itself apart: the wire slides out one side, the finished teapot the
 * other, the bare dots stay between, and the three turn together under their
 * captions before they close up and go back into dots for the next round.
 *
 * The teapot is computer graphics' old test object, drawn from an original
 * profile. The lines in the editor are lines of build_website.py, of this
 * file and of the stipple material. Everything is a function of the loop's
 * time.
 */

const URL = '/models/stage/website.glb';

// browser tabs, come loose from the editor (on portrait screens, a row of them over it)
const TECH: Placement[] = [
  { id: 'nextjs', kind: 'tab', at: [-1.28, 1.2, -0.6], compact: [-1.06, 1.56, -0.9], scale: 0.66, tilt: 0.04 },
  { id: 'react', kind: 'tab', at: [-1.4, 0.62, -0.2], compact: [-0.54, 1.64, -0.96], scale: 0.64, tilt: -0.04 },
  { id: 'typescript', kind: 'tab', at: [1.3, 1.22, -0.58], compact: [0.54, 1.64, -0.96], scale: 0.66, tilt: -0.04 },
  { id: 'threejs', kind: 'tab', at: [1.42, 0.64, -0.18], compact: [1.06, 1.56, -0.9], scale: 0.64, tilt: 0.04 },
  { id: 'blender', kind: 'tab', at: [0.0, 1.5, -0.96], compact: [0.0, 1.7, -1.0], scale: 0.64, tilt: 0 },
];

const POSE_WIDE: CameraPose = { target: [0, 0.5, -0.34], az: 0, el: 22, fov: 26, fit: [3.15, 2.85], frac: [0.6, 0.86], shift: [0.28, 0.03] };
const POSE_COMPACT: CameraPose = { target: [0, 0.58, -0.34], az: 0, el: 24, fov: 32, fit: [3.15, 2.9], frac: [0.98, 0.42], shift: [0, 0.4] };

/** the loop (seconds) */
const T = {
  profile: 0.9,
  lathe: 1.5,
  lathed: 2.8,
  spout: 3.4,
  spouted: 4.1,
  handle: 4.6,
  handled: 5.4,
  bake: 5.9,
  baked: 6.8,
  ts: 7.9,
  sample: 10.4,
  sampled: 11.8,
  glsl: 11.5,
  light: 12.4,
  lit: 13.5,
  steam: 13.6,
  apart: 14.6,
  spread: 16.0,
  turn: 16.3,
  turned: 19.6,
  close: 20.0,
  closed: 21.3,
  away: 21.4,
  gone: 22.8,
  clear: 22.4,
  py: 23.1,
  len: 24.0,
  still: 18.0,
};

/** where the teapot stands: made in the middle, then three ways apart */
const MID = new THREE.Vector3(0, 0, -0.14);
const LEFT = new THREE.Vector3(-0.9, 0, -0.04);
const RIGHT = new THREE.Vector3(0.9, 0, -0.04);
const BIG = 1.46;
const SMALL = 1.18;
/** turned a little, the spout toward the viewer */
const YAW = -0.38;

/** the editor types each file's lines from these times on */
const CPS = 24;
interface File {
  name: string;
  status: string;
  from: number;
  lines: [string, number][];
}
const FILES: File[] = [
  {
    name: 'build_website.py',
    status: 'Blender · Python',
    from: 0,
    lines: [
      ['body = lathe(PROFILE, 32)', 0.4],
      ['spout = sweep(SPOUT, RING)', 2.9],
      ['handle = sweep(HANDLE, GRIP)', 4.1],
      ['bake_ao([pot, lid, knob])', 5.4],
      ['export_objects(out, parts)', 6.6],
    ],
  },
  {
    name: 'website.ts',
    status: 'Browser · TypeScript',
    from: T.ts,
    lines: [
      ['const gltf = await loadGLB(URL);', 8.0],
      ['const dots = await dotMesh(pot, spec);', 9.5],
    ],
  },
  {
    name: 'materials.ts',
    status: 'Shader · GLSL',
    from: T.glsl,
    lines: [
      ['float k = dot(n, uKeyV);', 11.6],
      ['light *= mix(1.0, aAo, uAoK);', 12.7],
    ],
  },
];
const CODE_PX: [number, number] = [2048, 774];
const CAPTIONS: [string, string][] = [
  ['01', 'MESH'],
  ['02', 'DOTS'],
  ['03', 'SHADED'],
];

const V1 = new THREE.Vector3();
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });

const within = (t: number, a: number, b: number) => t >= a && t < b;

interface Labelled {
  pen: Pen;
  texture: THREE.CanvasTexture;
  mat: LabelMaterial;
  key: string;
}

function pathsOf(flat: unknown, dy = 0): THREE.Vector3[][] {
  const out: THREE.Vector3[][] = [];
  for (const p of (flat as number[][]) ?? []) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i + 2 < p.length; i += 3) pts.push(new THREE.Vector3(p[i], p[i + 1] + dy, p[i + 2]));
    out.push(pts);
  }
  return out;
}

function lengthOf(paths: THREE.Vector3[][]) {
  let s = 0;
  for (const p of paths) for (let i = 1; i < p.length; i++) s += p[i].distanceTo(p[i - 1]);
  return s;
}

/** the calls in a line of code (they are drawn in the accent) */
function calls(line: string): [number, number][] {
  const out: [number, number][] = [];
  const re = /[A-Za-z_]\w*(?=\()/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push([m.index, m.index + m[0].length]);
  return out;
}

export async function createWebsite(ctx: SceneContext): Promise<StageScene> {
  const s = new WebsiteScene(ctx);
  await s.build();
  return s;
}

class WebsiteScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  points = 0;
  pickables: THREE.Object3D[] = [];

  private node: Record<string, THREE.Mesh> = {};
  private tech!: TechObjects;
  private mats: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private fam = fontFamilies();

  /** the teapot three ways: its mesh, its bare dots and finished */
  private wire = new THREE.Group();
  private bare = new THREE.Group();
  private lit = new THREE.Group();
  private wireTrail!: DotTrail;
  private profile!: DotTrail;
  private bake!: DotTrail;
  private shells: THREE.Mesh[] = [];
  private bareDots: THREE.ShaderMaterial[] = [];
  private bareProxy!: THREE.Mesh;
  private litParts: Dotted[] = [];
  private screen!: THREE.Mesh;
  private code!: { base: Labelled; accent: Labelled };
  private captions: { mesh: THREE.Mesh; label: Labelled }[] = [];
  private steam: DotTrail[] = [];
  private lens = { body: 0, spout: 0, handle: 0, all: 1 };
  private lidBase = new THREE.Vector3();
  private editorBase = new THREE.Vector3();
  /** how much of each is there (for the shadows) */
  private k = { wire: 0, bare: 0, lit: 0 };

  seq = 0;
  private prev = 0;
  private round = 0;
  private playing = false;
  private reduced: boolean;
  private clock = 0;
  private appear = 0;
  private scatter = 0.6;
  private poke: Record<string, number> = {};

  constructor(private readonly ctx: SceneContext) {
    this.reduced = ctx.reduced;
  }

  async build() {
    const S = this.ctx.spacing;
    this.group.name = 'scene:website';
    try {
      await Promise.all([document.fonts.load(`500 44px ${this.fam.mono}`), document.fonts.load(`700 44px ${this.fam.mono}`)]);
    } catch {
      // fallback fonts still draw
    }
    const gltf = await loadGLB(URL);
    const n = meshesOf(gltf.scene);
    const get = (name: string) => {
      const x = n.get(name);
      if (!x) throw new Error(`website.glb: no ${name}`);
      this.node[name] = x;
      return x;
    };
    const pot = get('teapot');
    const lid = get('lid');
    const knob = get('knob');
    const editor = get('editor');

    const spec = { spacing: S * 0.5, albedo: 0.96, rim: 0.3, hull: 0.9 };
    const others = Promise.all([
      dotMesh(lid, { ...spec }),
      dotMesh(knob, { ...spec, spacing: S * 0.4, accent: 1, hullAccent: 1 }),
      dotMesh(editor, { spacing: S * 0.7, albedo: 0.5, rim: 0.3, hull: 0.8 }),
      TechObjects.create('tab', TECH, this.ctx.camera),
    ]);
    const dots = await dotMesh(pot, spec);
    const [lidDots, knobDots, edDots, tech] = await others;
    this.litParts = [dots, lidDots, knobDots];
    this.parts.push(dots, lidDots, knobDots, edDots);
    this.points = this.parts.reduce((s, d) => s + d.count, 0);
    this.tech = tech;
    this.group.add(tech.group);

    // the finished teapot: the knob rides on the lid, the lid on the pot
    const rim = lid.position.y;
    const top = knob.position.y - rim;
    this.lidBase.copy(lid.position);
    knob.position.set(0, top, 0);
    lid.add(knob);
    this.lit.add(pot, lid);
    this.editorBase.copy(editor.position);
    this.group.add(this.lit, this.bare, this.wire, editor);

    // the bare dots: the same points, every one alike
    const bare = (d: Dotted, at: THREE.Vector3) => {
      const m = createStippleMaterial({ spacing: d.material.uniforms.uSpacing.value as number, albedo: 0.96, rim: 0, flat: 1 });
      const p = new THREE.Points(d.points.geometry, m);
      p.position.copy(at);
      p.renderOrder = 2;
      this.bare.add(p);
      this.bareDots.push(m);
      this.mats.push(m);
    };
    bare(dots, new THREE.Vector3());
    bare(lidDots, this.lidBase);
    bare(knobDots, V1.copy(this.lidBase).setY(rim + top).clone());
    this.bareProxy = new THREE.Mesh(pot.geometry, HIDDEN);
    this.bare.add(this.bareProxy);

    this.buildWire(pot, lid, knob, rim, top);
    this.buildCode(editor);
    this.buildCaptions();
    this.buildSteam(pot);

    this.pickables = [pot, lid, knob, ...this.shells, this.bareProxy, editor, this.screen, ...tech.pickables];
    this.enter('still');
  }

  // --- the wire ---------------------------------------------------------------

  private buildWire(teapot: THREE.Mesh, lid: THREE.Mesh, knob: THREE.Mesh, rim: number, top: number) {
    const u = teapot.userData as Record<string, unknown>;
    const body = [...pathsOf(u.wire_body), ...pathsOf(lid.userData.wire, rim), ...pathsOf(knob.userData.wire, rim + top)];
    const spout = pathsOf(u.wire_spout);
    const handle = pathsOf(u.wire_handle);
    const all = [...body, ...spout, ...handle];
    this.lens = { body: lengthOf(body), spout: lengthOf(spout), handle: lengthOf(handle), all: lengthOf(all) };
    const trail = new DotTrail(9000, 1.5, 'ink');
    trail.set(all, 0.0042);
    trail.fade = 0;
    this.wireTrail = trail;
    // the outline the lathe spins, in the accent while it is drawn
    const profile = new DotTrail(160, 2.4, 'accent');
    profile.set(pathsOf(u.wire_profile), 0.004);
    profile.fade = 0;
    this.profile = profile;
    // the bake: the body's rings light from the foot up
    const segs = 32;
    const per = Math.round((u.wire_body as number[][]).length / segs);
    const raw = pathsOf(u.wire_body);
    const rings: THREE.Vector3[][] = [];
    for (let j = 1; j < per; j++) {
      const ring: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) ring.push(raw[i * per + j][0]);
      ring.push(raw[(segs - 1) * per + j][1]);
      rings.push(ring);
    }
    const bake = new DotTrail(1400, 2.2, 'accent');
    bake.set(rings, 0.006);
    bake.fade = 0;
    this.bake = bake;
    this.wire.add(trail.points, profile.points, bake.points);
    // an invisible shell writes depth so the wire hides its own far side
    const shellMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true });
    this.mats.push(shellMat);
    const shell = (geo: THREE.BufferGeometry, y: number) => {
      const m = new THREE.Mesh(geo, shellMat);
      m.position.y = y;
      m.scale.setScalar(0.985);
      m.renderOrder = 4;
      m.name = 'wire:shell';
      this.wire.add(m);
      this.shells.push(m);
    };
    shell(teapot.geometry, 0);
    shell(lid.geometry, rim);
    shell(knob.geometry, rim + top);
  }

  // --- the editor -------------------------------------------------------------

  private labelled(w: number, h: number, onObject: boolean): Labelled {
    const canvas = canvasOf(w, h);
    const texture = textureOf(canvas);
    this.textures.push(texture);
    return { pen: penOf(canvas, this.fam), texture, mat: createLabelMaterial(texture, onObject), key: '' };
  }

  private buildCode(editor: THREE.Mesh) {
    const scr = (editor.userData.screen as number[]) ?? [0, 0, 0.0225, 1.672, 0.632];
    const [sx, sy, sz, sw, sh] = scr;
    const screenMat = createSolidMaterial({ face: ['#1C1E1F', '#FBFAF6'], side: ['#1C1E1F', '#FBFAF6'], faceAxis: [0, 0, 1], spec: 0 });
    this.mats.push(screenMat);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), screenMat);
    screen.position.set(sx, sy, sz + 0.009);
    screen.name = 'screen';
    editor.add(screen);
    this.screen = screen;
    const base = this.labelled(CODE_PX[0], CODE_PX[1], false);
    const accent = this.labelled(CODE_PX[0], CODE_PX[1], false);
    accent.mat.uniforms.uHover.value = 1;
    const geo = new THREE.PlaneGeometry(sw, sh);
    const a = new THREE.Mesh(geo, base.mat);
    const b = new THREE.Mesh(geo, accent.mat);
    a.position.set(sx, sy, sz + 0.0096);
    b.position.set(sx, sy, sz + 0.0102);
    a.renderOrder = 3;
    b.renderOrder = 3;
    editor.add(a, b);
    this.code = { base, accent };
  }

  /** what the editor shows at loop time t */
  private codeState(t: number) {
    const still = this.reduced;
    const tap = this.clock - (this.poke.editor ?? -9);
    let f = 0;
    if (!still) for (let i = 0; i < FILES.length; i++) if (t >= FILES[i].from && t < T.py) f = i;
    const file = FILES[f];
    let typed: number[];
    if (still) typed = file.lines.map(([s]) => s.length);
    else if (t >= T.py) typed = file.lines.map(() => 0);
    else if (within(tap, 0, 2.4)) {
      // a click types the file again, quickly
      let left = Math.floor(tap * CPS * 2.2);
      typed = file.lines.map(([s]) => {
        const k = Math.min(s.length, left);
        left -= k;
        return k;
      });
    } else typed = file.lines.map(([s, at]) => Math.max(0, Math.min(s.length, Math.floor((t - at) * CPS))));
    const alpha = still || t < T.clear || t >= T.py ? 1 : 1 - smooth(win(t, T.clear, T.clear + 0.4));
    // the caret: after the last letter typed, blinking while it waits
    let line = 0;
    for (let i = 0; i < typed.length; i++) if (typed[i] > 0) line = i;
    const busy = typed.some((k, i) => k > 0 && k < file.lines[i][0].length);
    const caret = still || busy || this.clock % 1.0 < 0.55;
    return { f, typed, alpha, line, caret };
  }

  private drawCode(t: number) {
    const st = this.codeState(t);
    const key = `${st.f}|${st.typed.join(',')}|${st.alpha.toFixed(2)}|${st.caret ? 1 : 0}|${st.line}`;
    const { base, accent } = this.code;
    if (key === base.key) return;
    base.key = key;
    const [W, H] = CODE_PX;
    const file = FILES[st.f];
    for (const L of [base, accent]) L.pen.g.clearRect(0, 0, W, H);
    const p = base.pen;
    const q = accent.pen;
    // the file tabs
    const tabFont = p.font(500, 40, true);
    p.g.font = tabFont;
    let x = 56;
    FILES.forEach((fl, i) => {
      const w = p.g.measureText(fl.name).width + 60;
      const on = i === st.f;
      if (on) p.box(x, 22, w, 76, 14, 0.06, 0.55, 4);
      p.txt(fl.name, x + 30, 74, tabFont, on ? 1 : 0.38);
      x += w + 18;
    });
    p.g.globalAlpha = 0.22;
    p.g.fillRect(0, 116, W, 4);
    p.g.globalAlpha = 1;
    // the lines, calls in the accent
    const codeFont = p.font(500, 74, true);
    p.g.font = codeFont;
    const cw = p.g.measureText('M').width;
    const x0 = 84;
    const y0 = 214;
    const lh = 108;
    file.lines.forEach(([s], i) => {
      const k = st.typed[i];
      if (k <= 0) return;
      const shown = s.slice(0, k);
      const cs = calls(s);
      let from = 0;
      const y = y0 + i * lh;
      for (const [a, b] of [...cs, [s.length, s.length] as [number, number]]) {
        if (a > from) p.txt(shown.slice(from, Math.min(a, k)), x0 + from * cw, y, codeFont, st.alpha);
        if (b > a && a < k) q.txt(shown.slice(a, Math.min(b, k)), x0 + a * cw, y, codeFont, st.alpha);
        from = b;
        if (from >= k) break;
      }
    });
    // the caret
    if (st.caret && st.alpha > 0.5) {
      const k = st.typed[st.line] ?? 0;
      const y = y0 + st.line * lh;
      q.g.globalAlpha = st.alpha;
      q.g.fillRect(x0 + k * cw + 6, y - 60, 8, 76);
      q.g.globalAlpha = 1;
    }
    // the status line: where this code runs
    p.g.globalAlpha = 0.22;
    p.g.fillRect(0, H - 84, W, 4);
    p.g.globalAlpha = 1;
    p.txt(file.status, 56, H - 26, p.font(500, 40, true), 0.55);
    base.texture.needsUpdate = true;
    accent.texture.needsUpdate = true;
  }

  // --- captions and steam ------------------------------------------------------

  private buildCaptions() {
    [LEFT, MID, RIGHT].forEach((at, i) => {
      const label = this.labelled(512, 128, false);
      const { pen } = label;
      const font = pen.font(700, 44, true);
      pen.g.font = font;
      const [num, word] = CAPTIONS[i];
      const w1 = pen.g.measureText(num).width;
      const w = w1 + 26 + pen.g.measureText(word).width;
      pen.txt(num, 256 - w / 2, 86, font, 0.5);
      pen.txt(word, 256 - w / 2 + w1 + 26, 86, font, 1);
      label.texture.needsUpdate = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), label.mat);
      mesh.position.set(at.x, 0.6, at.z);
      mesh.rotation.x = -0.3;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.captions.push({ mesh, label });
    });
  }

  private buildSteam(teapot: THREE.Mesh) {
    const tip = (teapot.userData.spout_tip as number[]) ?? [0.366, 0.268, 0];
    for (let i = 0; i < 3; i++) {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 14; k++) {
        const u = k / 14;
        pts.push(
          new THREE.Vector3(
            tip[0] + 0.012 + 0.03 * u + 0.018 * Math.sin(u * 7 + i * 2.1) * u,
            tip[1] + 0.02 + 0.2 * u + i * 0.008,
            tip[2] + (i - 1) * 0.022 + 0.012 * Math.cos(u * 6 + i),
          ),
        );
      }
      const s = new DotTrail(80, 2.6, 'ink');
      s.set([pts], 0.006);
      s.fade = 0;
      this.lit.add(s.points);
      this.steam.push(s);
    }
  }

  // --- the contract -------------------------------------------------------------

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.playing = mode !== 'still';
    // a later visit arrives at the finished teapot
    this.seq = mode === 'still' ? T.still : mode === 'again' ? T.steam : 0;
    if (mode === 'still') this.round = 0;
    this.prev = this.seq - 1e-3;
    this.apply();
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
    if (o === n.teapot || o === n.lid || o === n.knob) this.poke.pot = now;
    else if (this.shells.includes(o as THREE.Mesh)) this.poke.wire = now;
    else if (o === this.bareProxy) this.poke.bare = now;
    else if (o === n.editor || o === this.screen) this.poke.editor = now;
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
    this.apply();
    this.tech.setCompact(this.ctx.compact());
    this.tech.update(dt);
  }

  // -------------------------------------------------------------------------

  private apply() {
    const t = this.reduced ? T.still : this.seq;
    this.prev = this.seq;
    const ed = this.node.editor;
    ed.position.copy(this.editorBase);
    if (!this.reduced) ed.position.y += 0.012 * Math.sin((t / T.len) * Math.PI * 2 * 4);
    this.teapots(t);
    this.marks(t);
    this.drawCode(t);
    this.presence();
  }

  /** where each of the three stands, how big, and how far round it has turned */
  private teapots(t: number) {
    const still = this.reduced;
    const out = still ? 1 : inOut(win(t, T.apart + 0.2, T.spread)) * (1 - inOut(win(t, T.close, T.closed)));
    const size = lerp(BIG, SMALL, still ? 1 : inOut(win(t, T.apart, T.spread)) * (1 - inOut(win(t, T.close, T.closed))));
    const turn = still ? 0 : Math.PI * 2 * inOut(win(t, T.turn, T.turned));
    const spin = Math.PI * 2 * easeOut(clamp01((this.clock - (this.poke.wire ?? -9)) / 1.0));
    this.wire.position.lerpVectors(MID, LEFT, out);
    this.lit.position.lerpVectors(MID, RIGHT, out);
    this.bare.position.copy(MID);
    for (const g of [this.wire, this.bare, this.lit]) {
      g.scale.setScalar(size);
      g.rotation.y = YAW + turn;
    }
    if (spin < Math.PI * 2 - 1e-4) this.wire.rotation.y += spin;

    // the wire: drawn line by line, then covered by dots; back for the spread
    const L = this.lens;
    const drawn = still
      ? 1
      : (L.body * smooth(win(t, T.lathe, T.lathed)) + L.spout * smooth(win(t, T.spout, T.spouted)) + L.handle * smooth(win(t, T.handle, T.handled))) / L.all;
    const made = t >= T.lathe - 0.05 && t < T.light + 0.4 ? 1 - smooth(win(t, T.sample + 0.5, T.light + 0.4)) : 0;
    const shown = still ? 1 : t >= T.apart && t < T.closed ? smooth(win(t, T.apart, T.apart + 0.45)) * (1 - smooth(win(t, T.close + 0.5, T.closed))) : made;
    this.k.wire = shown;
    this.wireTrail.draw = t >= T.apart || still ? 1 : drawn;
    this.wireTrail.fade = 0.95 * shown * this.labelK();
    for (const s of this.shells) s.visible = shown > 0.02;

    // the bare dots: they rain onto the wire, give way to the light, and come back to stand between
    const rain = still ? 1 : smooth(win(t, T.sample, T.sampled));
    const bareIn = still ? 1 : t < T.apart ? (t >= T.sample ? 1 - smooth(win(t, T.light, T.lit)) : 0) : smooth(win(t, T.apart, T.apart + 0.4)) * (1 - smooth(win(t, T.close + 0.6, T.closed)));
    const tap = this.clock - (this.poke.bare ?? -9);
    const shake = within(tap, 0, 1.1) ? Math.sin((tap / 1.1) * Math.PI) : 0;
    this.k.bare = bareIn;
    this.bareDots.forEach((m) => {
      m.uniforms.uAppear.value = this.appear * (t < T.apart ? rain : 1) * (1 - 0.35 * shake);
      m.uniforms.uScatter.value = t < T.sampled && !still ? 0.34 : 0.16 * shake + 0.02;
      m.uniforms.uFade.value = bareIn;
    });
    this.bare.visible = bareIn > 0.002;
    this.bareProxy.visible = bareIn > 0.5 && (t >= T.apart || still);

    // the finished teapot: lit in place, apart, home, then back into dots
    const on = still ? 1 : t < T.light ? 0 : t < T.away ? smooth(win(t, T.light, T.lit)) : 1 - smooth(win(t, T.away, T.gone));
    this.k.lit = on;
    for (const d of this.litParts) d.mesh.visible = on > 0.002;
    // the lid rattles and the pot steams when it is done, and when it is clicked
    const puff = this.clock - (this.poke.pot ?? -9);
    const u = within(puff, 0, 1.4) ? puff : !still && within(t, T.steam, T.steam + 1.4) ? t - T.steam : -1;
    const lid = this.node.lid;
    lid.position.copy(this.lidBase);
    lid.rotation.set(0, 0, 0);
    if (u >= 0 && u < 0.8) {
      const k = 1 - u / 0.8;
      lid.position.y += 0.007 * Math.abs(Math.sin(u * Math.PI * 7)) * k;
      lid.rotation.z = 0.05 * Math.sin(u * Math.PI * 9) * k;
    }
    this.steam.forEach((s, i) => {
      const v = u - i * 0.12;
      s.draw = clamp01(v / 0.8);
      s.fade = u >= 0 && v > 0 ? 0.8 * (1 - smooth(win(v, 0.7, 1.3))) * this.labelK() : 0;
    });
  }

  private marks(t: number) {
    const still = this.reduced;
    const lk = this.labelK();
    // the outline, drawn as its line is typed, fading once it has been spun
    const p = this.profile;
    p.draw = smooth(win(t, T.profile, T.lathe));
    p.fade = still || t < T.profile || t > T.lathed + 0.5 ? 0 : (1 - smooth(win(t, T.lathed, T.lathed + 0.5))) * lk;
    // the bake: rings light from the foot up
    const b = this.bake;
    b.draw = smooth(win(t, T.bake, T.baked - 0.2));
    b.fade = still || t < T.bake || t > T.baked + 0.4 ? 0 : 0.9 * (1 - smooth(win(t, T.baked - 0.1, T.baked + 0.4))) * lk;
    // captions while the three stand apart
    const cap = still ? 1 : smooth(win(t, T.spread - 0.3, T.spread + 0.3)) * (1 - smooth(win(t, T.close - 0.3, T.close + 0.1)));
    const big = this.ctx.compact() ? 1.4 : 1;
    for (const c of this.captions) {
      c.mesh.scale.setScalar(big);
      c.label.mat.uniforms.uOpacity.value = cap * lk;
      c.mesh.visible = cap * lk > 0.01;
    }
  }

  private presence() {
    const t = this.reduced ? T.still : this.seq;
    const on = this.k.lit;
    const away = !this.reduced && t >= T.away;
    for (const d of this.litParts) {
      const a = this.appear * on;
      d.material.uniforms.uAppear.value = a;
      d.material.uniforms.uScatter.value = this.appear < 0.999 ? this.scatter : away ? 0.45 : 0;
      if (d.paper) d.paper.visible = a > 0.9;
      if (d.hull) (d.hull.material as THREE.Material).visible = a > 0.95;
    }
    const mon = this.parts[3];
    mon.material.uniforms.uAppear.value = this.appear;
    mon.material.uniforms.uScatter.value = this.scatter;
    if (mon.paper) mon.paper.visible = this.appear > 0.9;
    if (mon.hull) (mon.hull.material as THREE.Material).visible = this.appear > 0.95;
    const lk = this.labelK();
    this.screen.visible = lk > 0.01;
    this.code.base.mat.uniforms.uOpacity.value = lk;
    this.code.accent.mat.uniforms.uOpacity.value = lk;
  }

  private labelK() {
    return clamp01((this.appear - 0.6) / 0.4);
  }

  // -------------------------------------------------------------------------

  setPresence(appear: number, scatter = 0.6) {
    this.appear = appear;
    this.scatter = scatter;
    this.apply();
    this.tech.setPresence(appear);
  }

  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const s = this.lit.scale.x;
    sh[0].set(this.lit.position.x + 0.02, this.lit.position.z + 0.03, 0.3 * s, 0.34 * strength * this.k.lit);
    sh[1].set(this.bare.position.x + 0.02, this.bare.position.z + 0.03, 0.28 * s, 0.1 * strength * this.k.bare);
    sh[2].set(this.wire.position.x + 0.02, this.wire.position.z + 0.03, 0.28 * s, 0.06 * strength * this.k.wire);
    sh[3].set(0, this.editorBase.z + 0.1, 0.62, 0.08 * strength);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat && mat !== HIDDEN) mat.dispose();
    });
    for (const m of this.mats) m.dispose();
    for (const t of this.textures) t.dispose();
    this.wireTrail.dispose();
    this.profile.dispose();
    this.bake.dispose();
    for (const s of this.steam) s.dispose();
    this.tech.dispose();
  }
}
