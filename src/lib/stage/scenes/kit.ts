import * as THREE from 'three';
import { loadGLB } from '../assets';
import { PALETTE } from '../palette';
import { addOutlineNormals, createHullMaterial, createSolidMaterial, type SolidOpts } from '../stipple/materials';
import { glassMesh } from '../stipple/glass';
import { createInkMaterial, type InkOpts } from '../stipple/ink';
import { coat, createFelt, type FeltOpts } from '../stipple/felt';
import { createOil, type OilOpts } from '../stipple/oil';
import { clamp01 } from './motion';
import type { Action, EnterMode, Motion, Part, SceneContext, ShadowPen, StageScene } from './types';

/**
 * What the sculptures are made with. A model (assets-src/blender/stage/kit.py)
 * comes in with its parts, their pivots and what hangs from what; each part
 * names a look, and the looks are shared by every scene, so machines, bowls
 * and buildings belong to one world:
 *
 * - drawn ones for machines and anything exact: calm in the light, dots in the shade (stipple/ink.ts);
 * - felt for everything soft and alive (stipple/felt.ts), paint for wood, houses and ground (stipple/oil.ts);
 * - solid ones for what carries weight or is pressed: rubber, steel, buttons;
 * - glass and ice;
 * - pictures in their own colours for screens, covers and print.
 */

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

type Solid = { as: 'solid'; tone: Pair } & Partial<Omit<SolidOpts, 'face' | 'side'>>;
type Drawn = { as: 'ink' } & InkOpts;
type Woollen = { as: 'felt' } & FeltOpts;
type Painted = { as: 'oil' } & OilOpts;
export type Look = Solid | Drawn | Woollen | Painted | { as: 'glass' } | { as: 'stand' } | { as: 'own' };

/** solid tones, on a dark page and on a light one */
const TONE = {
  rubber: ['#2A2E2B', '#262A27'],
  graphite: ['#454B47', '#3B403D'],
  steel: ['#A2A8A4', '#B4B9B5'],
  white: ['#E2E4DF', '#FBFBF8'],
  green: [PALETTE.green, PALETTE.greenDeep],
  matcha: [PALETTE.matcha, '#8DB05F'],
} satisfies Record<string, Pair>;

/** what details can be painted with on a mesh of another tone (the same order as in kit.py) */
const PAINTS: Pair[] = [TONE.rubber, TONE.graphite, TONE.steel, TONE.white, TONE.green, TONE.matcha].map((p) => p as Pair);

function hasPaint(g: THREE.BufferGeometry) {
  const c = g.getAttribute('color');
  if (!c || c.itemSize < 4) return false;
  for (let i = 0; i < c.count; i++) if (c.getW(i) < 0.95) return true;
  return false;
}

/** what things are made of (stipple/ink.ts): their colour in the light, and what their shadows are drawn with */
export const INK = {
  china: { light: ['#EDECE6', '#FDFCF9'], dark: ['#101311', '#171A18'] },
  shell: { light: ['#E6E6E0', '#FBFBF7'], dark: ['#101311', '#171A18'] },
  mid: { light: ['#A9AEA9', '#C9CCC7'], dark: ['#101311', '#171A18'] },
  steel: { light: ['#EFF0EC', '#F6F7F3'], dark: ['#0F1210', '#161917'] },
  coal: { light: ['#8E948F', '#7F8580'], dark: ['#202421', '#171A18'] },
  cream: { light: ['#FAF6EC', '#FDFAF3'], dark: ['#746A5B', '#7E7464'] },
} satisfies Record<string, { light: Pair; dark: Pair }>;

const LOOKS: Record<string, Look> = {
  // drawn: calm in the light, dots in the shade
  china: { as: 'ink', ...INK.china, gloss: 0.6, soft: 0.24 },
  body: { as: 'ink', ...INK.shell },
  // cast metal under a coat of white: finer, softer dots that begin early and gather slowly, so it is round all the way
  cast: { as: 'ink', light: ['#E2E5E1', '#F4F5F2'], dark: ['#1C2220', '#272E2B'], from: 0.98, to: 0, soft: 0.42, pale: 0.78, gloss: 0.45, edge: 0.4, scale: 1.5 },
  // bright metal for small and thin parts: a highlight and a shade, and dots only where it is darkest
  nickel: { as: 'ink', light: ['#DDE1DE', '#E6EAE7'], dark: ['#1D2320', '#363E3A'], metal: 0.36, from: 0.56, to: -0.16, soft: 0.7, pale: 0.62, gloss: 0.7, edge: 0.3, ao: 0.6, scale: 1.7 },
  // white enamel for small machines: they are shaded in plain tones, with dots only in the deepest corners
  enamel: { as: 'ink', light: ['#E9ECE8', '#F7F8F5'], dark: ['#3A423E', '#59615C'], from: 0.62, to: -0.42, soft: 0.88, pale: 0.85, gloss: 0.4, edge: 0.22, ao: 0.8, scale: 1.8 },
  grey: { as: 'ink', ...INK.mid },
  metal: { as: 'ink', ...INK.steel, metal: 0.92, gloss: 0.5, soft: 0.3, from: 0.8, to: 0.02 },
  face: { as: 'ink', ...INK.china, soft: 0.3, from: 0.42, edge: 0.3 },
  key: { as: 'ink', ...INK.shell, soft: 0.2, edge: 0.2, ao: 0.5 },
  coal: { as: 'ink', ...INK.coal, night: true, from: 1.2, to: 0.78, soft: 0.3, edge: 0.3, gloss: 0.35 },
  bead: { as: 'ink', light: ['#4B463F', '#4B463F'], dark: ['#15120F', '#15120F'], night: true, from: 0.98, to: 0.6, soft: 0, gloss: 0.95, edge: 0 },
  hair: { as: 'ink', light: ['#5F574B', '#5F574B'], dark: ['#4A433A', '#4A433A'], edge: 0 },
  spot: { as: 'ink', light: ['#A2978A', '#A2978A'], dark: ['#8A8074', '#8A8074'], edge: 0 },
  shell2: { as: 'ink', ...INK.shell, edge: 0.7 },
  berry: { as: 'ink', light: ['#C0402F', '#C44534'], dark: ['#470F0B', '#5A130D'], gloss: 0.5, from: 0.56, edge: 0.3, soft: 0.3 },
  seed: { as: 'ink', light: ['#E2BE6B', '#E2BE6B'], dark: ['#7A5520', '#7A5520'], edge: 0 },
  ink_green: { as: 'ink', light: ['#1B9A5A', '#16834C'], dark: ['#06331C', '#07371F'], edge: 0.3 },
  // glazed: smooth, with a window in it
  glaze: { as: 'ink', light: ['#F1EFE9', '#FBF9F4'], dark: ['#2B2A27', '#4A4741'], from: 0.72, to: -0.1, soft: 0.6, pale: 0.72, gloss: 0.9, edge: 0.25, scale: 1.3 },
  // for thin frames and smooth housings: only their deepest shade is drawn
  case: { as: 'ink', ...INK.shell, from: 0.6, to: 0, soft: 0.42, pale: 0.7, ao: 0, edge: 0.28, scale: 1.4 },
  grip: { as: 'ink', ...INK.coal, night: true, from: 1.2, to: 0.78, soft: 0.34, edge: 0.3, gloss: 0.35, ao: 0.3 },
  bronze: { as: 'ink', light: ['#D0935A', '#C07F42'], dark: ['#4A2811', '#4A2A12'], gloss: 0.6, metal: 0.18, from: 0.5, to: 0.02, soft: 0.5, edge: 0.45, ao: 0.6 },
  leaf: { as: 'ink', light: ['#7FA45A', '#7FA45A'], dark: ['#23381A', '#23381A'], edge: 0.2 },
  // instruments: satin silver, dark metal and matt porcelain, with fine dots that gather slowly
  silver: { as: 'ink', light: ['#D6DAD7', '#E4E7E4'], dark: ['#1D2220', '#3E4440'], metal: 0.5, from: 0.62, to: -0.3, soft: 0.92, pale: 0.6, gloss: 0.5, edge: 0.34, ao: 0.8, scale: 1.75 },
  slate: { as: 'ink', light: ['#5E6460', '#767C78'], dark: ['#101312', '#1E2220'], metal: 0.26, from: 0.68, to: -0.3, soft: 0.86, pale: 0.6, gloss: 0.3, edge: 0.42, ao: 0.75, scale: 1.75 },
  porcelain: { as: 'ink', light: ['#ECEDE8', '#FFFFFD'], dark: ['#101311', '#1B1E1C'], from: 0.6, to: -0.16, soft: 0.26, pale: 0.5, ao: 0.8, gloss: 0.35, edge: 0.35, scale: 1.7 },
  // solid
  rubber: { as: 'solid', tone: TONE.rubber, spec: 0.1 },
  graphite: { as: 'solid', tone: TONE.graphite, spec: 0.14 },
  steel: { as: 'solid', tone: TONE.steel, spec: 0.3 },
  cream: { as: 'ink', ...INK.cream, from: 0.46, to: -0.12, soft: 0.6, ao: 1, edge: 0.15 },
  // wool
  wool_red: { as: 'felt', light: ['#CF3B2C', '#CC3D2E'], dark: ['#4C0D0A', '#6A1610'], nap: 0.008 },
  wool_seed: { as: 'felt', light: ['#F2DC9E', '#F2DC9E'], dark: ['#8C6A2E', '#8C6A2E'], nap: 0 },
  wool_leaf: { as: 'felt', light: ['#6F9A4C', '#668F45'], dark: ['#1C3015', '#2A421F'], nap: 0.006 },
  // painted
  wood: { as: 'oil', light: ['#C89560', '#C08C57'], dark: ['#3B2414', '#5A3B22'], second: ['#DDB07C', '#D6A872'], along: 'x', span: [0.8, 0.42], strokes: 0.5, gloss: 0.18 },
  // seen through
  glass: { as: 'glass' },
  // catches the pointer, never seen
  stand: { as: 'stand' },
  // the scene gives it its material
  own: { as: 'own' },
};

/** a pile of paper: plain, without dots, with the edges of its sheets side by side along one axis of its own part */
export const paper = (axis: 'x' | 'y' | 'z', pitch = 0.0075): Look => ({
  as: 'ink',
  light: ['#EFE4CB', '#F7EFDC'],
  dark: ['#8F7F62', '#B0A184'],
  plain: true,
  soft: 1,
  ao: 0,
  edge: 0,
  paint: /* glsl */ `
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float s = at.${axis} / ${pitch.toFixed(5)};
  hi *= 1.0 - 0.2 * fract(sin(floor(s) * 91.7) * 4375.5) * (1.0 - smoothstep(0.35, 0.9, fwidth(s)));
}
`,
});

const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

export class Kit {
  readonly root = new THREE.Group();
  private readonly nodes = new Map<string, THREE.Object3D>();
  /** everything that gathers out of growing dots when it arrives late */
  private readonly solids: { value: number }[] = [];
  private readonly made: THREE.Material[] = [];
  private shown = 1;

  /**
   * `over` changes the look of single parts, or with '@body' of every part that has that look.
   * `own` gives parts the scene's own materials, before the graphics card is asked to build them.
   */
  static async load(ctx: SceneContext, name: string, over: Record<string, Partial<Look> | string> = {}, own?: (kit: Kit) => void) {
    const gltf = await loadGLB(name);
    const kit = new Kit();
    kit.root.name = `kit:${name}`;
    const tree = gltf.scene.clone(true);
    while (tree.children.length) kit.root.add(tree.children[0]);
    const meshes: THREE.Mesh[] = [];
    kit.root.traverse((o) => {
      kit.nodes.set(o.name, o);
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    for (const m of meshes) {
      const one = over[m.name];
      const look = typeof one === 'string' ? one : ((m.userData.look as string) ?? 'body');
      const all = over[`@${look}`];
      kit.dress(m, { ...LOOKS[look], ...(typeof all === 'object' ? all : {}), ...(typeof one === 'object' ? one : {}) } as Look);
    }
    own?.(kit);
    ctx.prepare(kit.root);
    return kit;
  }

  /** give a mesh its look (also one that a scene makes itself), or one of those they all share by its name */
  dress(m: THREE.Mesh, as: Look | keyof typeof LOOKS) {
    const look = typeof as === 'string' ? LOOKS[as] : as;
    const drawn = () => ({ baked: !!m.geometry.getAttribute('color'), paints: hasPaint(m.geometry) ? PAINTS : undefined });
    if (look.as === 'solid') {
      const { as: _, tone, ...o } = look;
      m.material = this.own(createSolidMaterial({ face: tone, side: tone, ...drawn(), ...o }));
    } else if (look.as === 'ink') {
      const { as: _, ...o } = look;
      m.material = this.own(createInkMaterial({ ...drawn(), ...o }));
    } else if (look.as === 'felt') {
      const { as: _, ...o } = look;
      const { wool, fuzz } = createFelt({ baked: !!m.geometry.getAttribute('color'), ...o });
      m.material = this.own(wool);
      this.made.push(fuzz);
      if (o.nap !== 0) coat(m, fuzz);
    } else if (look.as === 'oil') {
      const { as: _, ...o } = look;
      m.material = this.own(createOil({ baked: !!m.geometry.getAttribute('color'), ...o }));
    } else if (look.as === 'glass') {
      const half = m.userData.half as [number, number, number] | undefined;
      for (const mat of glassMesh(m, half && new THREE.Vector3(...half))) this.own(mat);
    } else m.material = UNSEEN; // the scene's own is still to come
  }

  /** a thin line round a part that would be lost on a page of its own colour */
  line(part: THREE.Mesh | string, width: number) {
    const m = typeof part === 'string' ? this.get(part) : part;
    addOutlineNormals(m.geometry);
    const h = new THREE.Mesh(m.geometry, createHullMaterial(width));
    h.name = `${m.name}:hull`;
    m.add(h);
  }

  /** a part that is modelled once and stands in many places (from where it was made); drawn in one go */
  many(name: string, places: THREE.Matrix4[]) {
    const m = this.get(name);
    m.updateMatrix();
    const all = new THREE.InstancedMesh(m.geometry, m.material, places.length);
    all.name = name;
    all.userData = m.userData;
    const at = new THREE.Matrix4();
    places.forEach((p, i) => all.setMatrixAt(i, at.multiplyMatrices(p, m.matrix)));
    m.parent!.add(all);
    m.removeFromParent();
    this.nodes.set(name, all);
    return all;
  }

  /** the model stands this much larger than it was made: its dots stay as large as everybody's */
  scaled(k: number) {
    for (const m of this.made) if (m.name === 'stage:ink') (m as THREE.ShaderMaterial).uniforms.uUnit.value *= k;
  }

  /** a material that should gather with the rest (it has uAppear) */
  own(mat: THREE.ShaderMaterial) {
    this.made.push(mat);
    if (mat.uniforms.uAppear) this.solids.push(mat.uniforms.uAppear as { value: number });
    return mat;
  }

  get(name: string): THREE.Mesh {
    const o = this.nodes.get(name);
    if (!o) throw new Error(`${this.root.name}: no part ${name}`);
    return o as THREE.Mesh;
  }

  /** parts called name_0, name_1, ... */
  all(prefix: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (let i = 0; this.nodes.has(`${prefix}_${i}`); i++) out.push(this.get(`${prefix}_${i}`));
    return out;
  }

  uniforms(name: string) {
    return (this.get(name).material as THREE.ShaderMaterial).uniforms;
  }

  /** colour a part in the green of what is active, 0..1 */
  tint(name: string, k: number) {
    this.uniforms(name).uTint.value = k;
  }

  /** all of it gathers (1) out of nothing (0) */
  assemble(k: number) {
    if (k === this.shown) return;
    this.shown = k;
    for (const u of this.solids) u.value = k;
    this.root.traverse((o) => {
      if (o.name.endsWith(':hull')) o.visible = k > 0.96;
    });
  }

  dispose() {
    for (const m of this.made) m.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.Material;
      if (mat && mat !== UNSEEN) mat.dispose();
    });
  }
}

/**
 * Things that happen over time and can be interrupted: starting one with a
 * name that is already running replaces it.
 */
export class Tasks {
  private list: { id: string; t: number; wait: number; dur: number; step: (u: number, t: number, dt: number) => void; done?: () => void }[] = [];

  run(id: string, dur: number, step: (u: number, t: number, dt: number) => void, done?: () => void, wait = 0) {
    this.stop(id);
    this.list.push({ id, t: 0, wait, dur, step, done });
  }

  after(id: string, wait: number, fn: () => void) {
    this.run(id, 0, () => {}, fn, wait);
  }

  stop(id: string) {
    const i = this.list.findIndex((x) => x.id === id);
    if (i >= 0) this.list.splice(i, 1);
  }

  has(id: string) {
    return this.list.some((x) => x.id === id);
  }

  clear() {
    this.list = [];
  }

  get idle() {
    return !this.list.length;
  }

  update(dt: number) {
    for (const x of [...this.list]) {
      if (!this.list.includes(x)) continue;
      if (x.wait > 0) {
        x.wait -= dt;
        if (x.wait > 0) continue;
        x.t = -x.wait;
      } else x.t += dt;
      const u = x.dur ? clamp01(x.t / x.dur) : 1;
      x.step(u, Math.min(x.t, x.dur), dt);
      if (u >= 1) {
        const i = this.list.indexOf(x);
        if (i >= 0) this.list.splice(i, 1);
        x.done?.();
      }
    }
  }
}

/** the common ground of the scenes */
export abstract class Sculpture implements StageScene {
  readonly art = new THREE.Group();
  readonly parts: Part[] = [];
  readonly origin = new THREE.Vector3(0, 0.85, 0);
  readonly actions: Action[] = [];
  protected readonly tasks = new Tasks();
  protected kit!: Kit;
  /**
   * The time (s) of everything that moves by itself: a breath, a boat, the ice.
   * It stands still where less motion is wished for, so nothing does then.
   */
  protected t = 0;
  /** the stage's own time */
  protected now = 0;
  protected readonly motion: Motion = { yaw: 0, yawV: 0, held: false, tip: 0, ax: 0, az: 0, near: 0 };
  protected here = false;

  constructor(protected readonly ctx: SceneContext) {}

  protected use(kit: Kit) {
    this.kit = kit;
    this.art.add(kit.root);
  }

  protected get reduced() {
    return this.ctx.reduced();
  }

  /** something that answers the pointer; `names` are the kit's parts that catch it */
  protected part(names: string | string[], o: Omit<Part, 'meshes'>): Part {
    const p: Part = { ...o, meshes: [names].flat().map((n) => this.kit.get(n)) };
    this.parts.push(p);
    return p;
  }

  assemble(k: number) {
    this.kit.assemble(k);
  }

  enter(mode: EnterMode) {
    this.here = true;
    this.begin(mode);
  }

  /** the visitor has arrived */
  protected abstract begin(mode: EnterMode): void;

  leave() {
    this.here = false;
  }

  /** everything that moves; dt is 0 while the visitor has paused the scene */
  protected abstract tick(dt: number, m: Motion): void;

  update(dt: number, now: number, m: Motion) {
    this.now = now;
    if (!this.reduced) this.t += dt;
    Object.assign(this.motion, m);
    this.tasks.update(dt);
    this.tick(dt, m);
  }

  abstract shadows(pen: ShadowPen): void;

  dispose() {
    this.kit.dispose();
  }
}

/** a frame-rate independent approach */
export const toward = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-rate * dt));
