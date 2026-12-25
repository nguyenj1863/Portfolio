import * as THREE from 'three';
import { loadGLB } from '../assets';
import { PALETTE } from '../palette';
import { dotMesh, type DotSpec, type Dotted } from '../stipple/dotted';
import { addOutlineNormals, createHullMaterial, createSolidMaterial, type SolidOpts } from '../stipple/materials';
import { glassMesh, type GlassOpts } from '../stipple/glass';
import { createInkMaterial, type InkOpts } from '../stipple/ink';
import { Particles } from '../stipple/fx';
import { clamp01 } from './motion';
import type { Action, EnterMode, Motion, Part, SceneContext, ShadowPen, StageScene } from './types';

/**
 * What the sculptures are made with. A model (assets-src/blender/stage/kit.py)
 * comes in with its parts, their pivots and what hangs from what; each part
 * names a look, and the looks are shared by every scene, so machines, bowls
 * and buildings belong to one world:
 *
 * - dotted surfaces for bodies and machinery;
 * - solid ones for what carries weight or is pressed: rubber, steel, buttons;
 * - glass and ice;
 * - pictures in their own colours for screens, covers and print.
 */

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

type Dots = { as: 'dots' } & Omit<Partial<DotSpec>, 'spacing'> & {
    /** spacing against the usual (0.7: finer, for small parts) */
    k?: number;
  };
type Solid = { as: 'solid'; tone: Pair; hull?: number } & Partial<Omit<SolidOpts, 'face' | 'side'>>;
type See = { as: 'glass'; order?: number } & GlassOpts;
type Drawn = { as: 'ink'; hull?: number } & InkOpts;
export type Look = Dots | Solid | See | Drawn | { as: 'stand' } | { as: 'own' };

/** solid tones, on a dark page and on a light one */
export const TONE = {
  rubber: ['#2A2E2B', '#262A27'],
  graphite: ['#454B47', '#3B403D'],
  steel: ['#A2A8A4', '#B4B9B5'],
  white: ['#E2E4DF', '#FBFBF8'],
  green: [PALETTE.green, PALETTE.greenDeep],
  matcha: [PALETTE.matcha, '#8DB05F'],
} satisfies Record<string, Pair>;

/** what details can be painted with on a mesh of another tone (the same order as in kit.py) */
export const PAINTS: Pair[] = [TONE.rubber, TONE.graphite, TONE.steel, TONE.white, TONE.green, TONE.matcha].map((p) => p as Pair);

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

export const LOOKS: Record<string, Look> = {
  // drawn: calm in the light, dots in the shade
  china: { as: 'ink', ...INK.china, gloss: 0.6, soft: 0.24 },
  body: { as: 'ink', ...INK.shell },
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
  // for thin frames and smooth housings: only their deepest shade is drawn
  case: { as: 'ink', ...INK.shell, from: 0.48, to: 0.02, soft: 0.26, ao: 0, edge: 0.28 },
  grip: { as: 'ink', ...INK.coal, night: true, from: 1.2, to: 0.78, soft: 0.34, edge: 0.3, gloss: 0.35, ao: 0.3 },
  bronze: { as: 'ink', light: ['#D0935A', '#C07F42'], dark: ['#4A2811', '#4A2A12'], gloss: 0.6, metal: 0.18, from: 0.5, to: 0.02, soft: 0.5, edge: 0.45, ao: 0.6 },
  leaf: { as: 'ink', light: ['#7FA45A', '#7FA45A'], dark: ['#23381A', '#23381A'], edge: 0.2 },
  // dotted
  shell: { as: 'dots', albedo: 0.9, rim: 0.3, hull: 1.1, contrast: 1.6 },
  mid: { as: 'dots', albedo: 0.62, rim: 0.3, hull: 1.1, contrast: 1.6 },
  dark: { as: 'dots', albedo: 0.34, rim: 0.34, hull: 1.1, contrast: 1.7 },
  fine: { as: 'dots', albedo: 0.92, rim: 0.3, hull: 0.9, k: 0.74 },
  soft: { as: 'dots', albedo: 0.88, rim: 0.25 },
  powder: { as: 'dots', albedo: 0.82, rim: 0, ao: 0, matcha: true, k: 0.78, density: 1.25 },
  // solid
  rubber: { as: 'solid', tone: TONE.rubber, spec: 0.1 },
  graphite: { as: 'solid', tone: TONE.graphite, spec: 0.14 },
  steel: { as: 'solid', tone: TONE.steel, spec: 0.3, hull: 0.9 },
  white: { as: 'solid', tone: TONE.white, spec: 0.08, hull: 1 },
  paper: { as: 'solid', tone: TONE.white, spec: 0, hull: 0.8, depth: 0.35, twoSided: true },
  green: { as: 'solid', tone: TONE.green, spec: 0.22, depth: 0.5 },
  matcha: { as: 'solid', tone: TONE.matcha, spec: 0.12, depth: 0.5 },
  // seen through
  glass: { as: 'glass' },
  // catches the pointer, never seen
  stand: { as: 'stand' },
  // the scene gives it its material
  own: { as: 'own' },
};

const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

export class Kit {
  readonly root = new THREE.Group();
  readonly dots: Dotted[] = [];
  private readonly nodes = new Map<string, THREE.Object3D>();
  /** everything that gathers out of dots */
  private readonly solids: { value: number }[] = [];
  private readonly made: THREE.Material[] = [];
  private readonly byName = new Map<string, Dotted>();
  private shown = 1;

  /**
   * `over` changes the look of single parts, or with '@shell' of every part that has that look.
   * `early` is for a material of the scene's own that takes long to build: the parts are there,
   * their dots are not yet.
   */
  static async load(ctx: SceneContext, name: string, over: Record<string, Partial<Look> | string> = {}, early?: (kit: Kit) => void) {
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
    const dressing = meshes.map((m) => {
      const own = over[m.name];
      const name = typeof own === 'string' ? own : ((m.userData.look as string) ?? 'shell');
      const all = over[`@${name}`];
      return kit.dress(m, { ...LOOKS[name], ...(typeof all === 'object' ? all : {}), ...(typeof own === 'object' ? own : {}) } as Look, ctx);
    });
    // the graphics card builds the shaders while the workers place the dots
    early?.(kit);
    ctx.prepare(kit.root);
    await Promise.all(dressing);
    return kit;
  }

  /** give a mesh its look (also for meshes a scene makes itself) */
  async dress(m: THREE.Mesh, look: Look, ctx: SceneContext) {
    if (look.as === 'dots') {
      const { as: _, k = 1, ...spec } = look;
      const d = await dotMesh(m, { ...spec, spacing: ctx.spacing * k });
      this.dots.push(d);
      this.byName.set(m.name, d);
    } else if (look.as === 'solid') {
      const { as: _, tone, hull, ...o } = look;
      const mat = createSolidMaterial({ face: tone, side: tone, baked: !!m.geometry.getAttribute('color'), paints: hasPaint(m.geometry) ? PAINTS : undefined, poked: true, ...o });
      m.material = mat;
      this.own(mat);
      if (hull) this.line(m, hull);
    } else if (look.as === 'ink') {
      const { as: _, hull, ...o } = look;
      m.material = this.own(createInkMaterial({ baked: !!m.geometry.getAttribute('color'), paints: hasPaint(m.geometry) ? PAINTS : undefined, ...o }));
      if (hull) this.line(m, hull);
    } else if (look.as === 'glass') {
      const { as: _, order, ...o } = look;
      const half = m.userData.half as [number, number, number] | undefined;
      if (half) o.ice = new THREE.Vector3(...half);
      for (const mat of glassMesh(m, o, order).materials) this.own(mat);
    } else m.material = UNSEEN; // the scene's own is still to come
  }

  /** a thin line round a part that would be lost on a page of its own colour */
  line(part: THREE.Mesh | string, width: number) {
    const m = typeof part === 'string' ? this.get(part) : part;
    addOutlineNormals(m.geometry);
    const h = new THREE.Mesh(m.geometry, createHullMaterial(width));
    h.name = `${m.name}:hull`;
    m.add(h);
    m.userData.hull = h;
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

  dotted(name: string): Dotted {
    const d = this.byName.get(name);
    if (!d) throw new Error(`${this.root.name}: ${name} has no dots`);
    return d;
  }

  uniforms(name: string) {
    return (this.get(name).material as THREE.ShaderMaterial).uniforms;
  }

  /** colour a part in the green of things being touched, 0..1 */
  tint(name: string, k: number) {
    const d = this.byName.get(name);
    if (d) {
      d.material.uniforms.uAccent.value = k;
      if (d.hull) (d.hull.material as THREE.ShaderMaterial).uniforms.uAccent.value = k;
      return;
    }
    const m = this.get(name);
    const u = (m.material as THREE.ShaderMaterial).uniforms;
    if (u?.uTint) u.uTint.value = k;
    const h = m.userData.hull as THREE.Mesh | undefined;
    if (h) (h.material as THREE.ShaderMaterial).uniforms.uAccent.value = k;
  }

  /** all of it gathers (1) out of nothing (0) */
  assemble(k: number) {
    if (k === this.shown) return;
    this.shown = k;
    for (const d of this.dots) appear(d, k);
    for (const u of this.solids) u.value = k;
    this.root.traverse((o) => {
      if (o.name.endsWith(':hull')) o.visible = k > 0.96;
    });
  }

  dispose() {
    for (const m of this.made) m.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh && !(o as THREE.Points).isPoints) return;
      m.geometry.dispose();
      const mat = m.material as THREE.Material;
      if (mat && mat !== UNSEEN) mat.dispose();
    });
  }
}

/** how much of a dotted part is there; it arrives out of a loose cloud */
export function appear(d: Dotted, k: number, scatter = 0.35) {
  d.material.uniforms.uAppear.value = k;
  d.material.uniforms.uScatter.value = scatter;
  if (d.paper) d.paper.visible = k > 0.9;
  if (d.hull) d.hull.visible = k > 0.96;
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

export interface PartOpts extends Omit<Part, 'meshes'> {
  /** parts that turn green while the pointer is on this one */
  tint?: string[];
}

/** the common ground of the scenes */
export abstract class Sculpture implements StageScene {
  readonly art = new THREE.Group();
  readonly dots: Dotted[] = [];
  readonly parts: Part[] = [];
  readonly origin = new THREE.Vector3(0, 0.85, 0);
  readonly actions: Action[] = [];
  protected readonly tasks = new Tasks();
  protected readonly fx: Particles;
  protected kit!: Kit;
  /** the time of the scene's own motion (s), and of the stage */
  protected t = 0;
  protected now = 0;
  protected readonly motion: Motion = { yaw: 0, yawV: 0, held: false, tip: 0, ax: 0, az: 0, near: 0 };
  protected here = false;
  private readonly tints: { names: string[]; k: number; to: number }[] = [];

  constructor(
    protected readonly ctx: SceneContext,
    particles = 400,
  ) {
    this.fx = new Particles(particles);
    this.fx.local();
    this.fx.quiet = () => this.ctx.reduced();
    this.art.add(this.fx.points);
  }

  protected use(kit: Kit) {
    this.kit = kit;
    this.art.add(kit.root);
    this.dots.push(...kit.dots);
  }

  protected get reduced() {
    return this.ctx.reduced();
  }

  /** something that answers the pointer; `names` are the kit's parts that catch it */
  protected part(names: string | string[], o: PartOpts): Part {
    const list = Array.isArray(names) ? names : [names];
    const { tint, hover, ...rest } = o;
    const p: Part = { ...rest, meshes: list.map((n) => this.kit.get(n)) };
    const glow = tint ? { names: tint, k: 0, to: 0 } : null;
    if (glow) this.tints.push(glow);
    if (glow || hover)
      p.hover = (on) => {
        if (glow) glow.to = on ? 1 : 0;
        hover?.(on);
      };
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
    this.t += dt;
    Object.assign(this.motion, m);
    this.tasks.update(dt);
    for (const g of this.tints) {
      if (g.k === g.to) continue;
      g.k += (g.to - g.k) * (1 - Math.exp(-Math.max(dt, 0.008) * 16));
      if (Math.abs(g.to - g.k) < 0.01) g.k = g.to;
      for (const n of g.names) this.kit.tint(n, g.k * 0.85);
    }
    this.tick(dt, m);
    this.fx.update(dt);
  }

  abstract shadows(pen: ShadowPen): void;

  dispose() {
    this.kit.dispose();
    this.fx.dispose();
  }
}

/** a frame-rate independent approach */
export const toward = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-rate * dt));

/**
 * Gears that mesh. The first one leads; each of the others is given the one it
 * touches, and turns with it, tooth in gap. Teeth come with the model
 * (extras.teeth), and a gear is built with a tooth at angle 0.
 */
export class Train {
  private readonly gears: { mesh: THREE.Object3D; teeth: number; at: number; k: number }[] = [];

  /** `axis` z: they face the viewer (a gear on the back turns the same way, seen from the front) */
  add(mesh: THREE.Object3D, touches?: THREE.Object3D) {
    const teeth = mesh.userData.teeth as number;
    const a = touches && this.gears.find((g) => g.mesh === touches);
    if (!a) this.gears.push({ mesh, teeth, at: 0, k: 1 / teeth });
    else {
      const phi = Math.atan2(mesh.position.y - a.mesh.position.y, mesh.position.x - a.mesh.position.x);
      const pitch = ((((phi - a.at) * a.teeth) / (Math.PI * 2)) % 1) + 1;
      this.gears.push({ mesh, teeth, at: phi + Math.PI - ((0.5 - pitch) * Math.PI * 2) / teeth, k: -Math.sign(a.k) / teeth });
    }
    return this;
  }

  /** how many teeth have gone by */
  turn(teeth: number) {
    for (const g of this.gears) g.mesh.rotation.z = g.at + teeth * g.k * Math.PI * 2;
  }
}
