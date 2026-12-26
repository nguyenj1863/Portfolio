import * as THREE from 'three';
import { Spring } from '../../motion/spring';
import { Kit, Sculpture, type Look } from './kit';
import { TECH_ACTIVE } from '../palette';
import { backOut, clamp01, easeOut, inOut, lerp, smooth, win } from './motion';
import { COACHES, LOOP, Track, Train } from './greenshift.track';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * GreenShift: a small downtown Toronto, and three ways of looking at it.
 *
 * Green space plants the streets, starting from the parks. Rent lifts each
 * neighbourhood by what a home costs there. Development puts up new floors
 * under three cranes. A category comes in while the last one goes, from
 * wherever that is, so the visitor can change their mind at any moment. The
 * train has its line round all of it (greenshift.track.ts) and never knows.
 */

/** the categories, by their ids in content/stops.ts (`choices`) */
const LAYERS = ['green', 'rent', 'new'] as const;
type Layer = (typeof LAYERS)[number];

/** the model stands on a base, so that its shore and its railway are seen over the title (m) */
const BASE = 0.14;
/** the ground, and the ground of a block (m; build_greenshift.py) */
const LAND = 0.112;
const TOP = 0.128;
/** where the railway's own things begin and end */
const BED = 0.006;
const TIE = 0.0035;
const RAIL = 0.0045;
const ON_RAILS = LAND + BED + TIE + RAIL;

/**
 * The seven blocks, and what renting a home there cost a month on average in
 * the 2021 census (the city's open data, docs/ASSETS.md). A block rises by that,
 * and one to three dollar signs on its outer wall come up with it: where along
 * the wall (its x), and on which side of the city.
 */
const BLOCKS = [
  { id: 'a', hood: 'Harbourfront-CityPlace', rent: 2070, sign: [-0.42, 1] },
  { id: 'b', hood: 'Yonge-Bay Corridor', rent: 2088, sign: [0.26, 1] },
  { id: 'c', hood: 'St Lawrence-East Bayfront', rent: 1884, sign: [0.685, 1] },
  { id: 'd', hood: 'Trinity-Bellwoods', rent: 1832, sign: [-0.64, -1] },
  { id: 'e', hood: 'Kensington-Chinatown', rent: 1546, sign: [-0.22, -1] },
  { id: 'f', hood: 'Downtown Yonge East', rent: 1720, sign: [0.25, -1] },
  { id: 'g', hood: 'Moss Park', rent: 1376, sign: [0.67, -1] },
] as const;
const rise = (rent: number) => 0.05 + ((rent - 1376) / (2088 - 1376)) * 0.12;
const signs = (rent: number) => (rent > 2000 ? 3 : rent > 1600 ? 2 : 1);
/** how far inside the railway the blocks end */
const INSIDE = 0.094;

/** where something is being built: the block, its middle and size (build_greenshift.py), how many floors, and where the crane stands */
const SITES = [
  { block: 2, x: 0.77, z: -0.155, w: 0.084, d: 0.084, floors: 12, crane: [0.835, -0.155], from: 2.5 },
  { block: 4, x: -0.297, z: -0.408, w: 0.08, d: 0.066, floors: 10, crane: [-0.242, -0.408], from: 0.4 },
  { block: 6, x: 0.7, z: -0.44, w: 0.088, d: 0.072, floors: 7, crane: [0.767, -0.44], from: 2.9 },
] as const;
const FLOOR = 0.034;

/** seconds for a category to come in, and to go */
const IN = { green: 1.7, rent: 1.25, new: 3 } as const;
const OUT = { green: 0.75, rent: 0.7, new: 0.8 } as const;

/** the lake: lines that follow the shore, further apart the further out, never quite still */
const WAVES = /* glsl */ `
uniform sampler2D uShore;
uniform float uTide;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float d = texture2D(uShore, vec2(at.x / 2.4 + 0.5, (at.z + 1.0) / 1.6)).r;
  d += (sin(at.x * 29.0 + uTide * 0.5) * 0.5 + sin(at.x * 12.7 - uTide * 0.31 + at.z * 9.0)) * 0.0028 * smoothstep(0.0, 0.1, d);
  float u = pow(max(d, 1e-4) / 0.012, 0.6);
  float k = floor(u + 0.5);
  float line = 1.0 - smoothstep(0.35, 1.15, abs(u - k) / max(fwidth(u), 1e-4));
  float broken = smoothstep(-0.55, 0.05, sin(at.x * 10.3 + k * 4.1 + uTide * 0.1) + 0.6 * sin(at.x * 23.7 - k * 2.3 + at.z * 7.0));
  line *= step(0.5, k) * step(0.0835, at.y) * mix(1.0, broken, clamp((k - 1.0) / 2.5, 0.0, 1.0));
  hi = mix(hi, lo, line * mix(0.6, 0.16, smoothstep(0.0, 0.27, d)));
}
`;

/** a block that has risen shows what it stands on: one sheet for every step of the rent, their edges side by side */
const SHEET = 0.0165;
const WALLS = /* glsl */ `
uniform vec3 uShade;
uniform float uRise;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float s = (${(0.128).toFixed(3)} - at.y) / ${SHEET.toFixed(4)};
  float w = fwidth(s);
  float line = 1.0 - smoothstep(0.1 - w * 0.5, 0.1 + w * 0.7, abs(fract(s - 0.12) - 0.5) * -1.0 + 0.5);
  hi = mix(hi, uShade, uRise * line * step(0.004, ${(0.128).toFixed(3)} - at.y) * 0.9);
}
`;

const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const K = new THREE.Vector3();
const M4 = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** a tree: its instance, size, and how late it comes up */
interface Tree {
  set: THREE.InstancedMesh;
  i: number;
  at: THREE.Vector3;
  size: number;
  turn: number;
  park: boolean;
  late: number;
}

interface Site {
  floors: THREE.InstancedMesh;
  crane: THREE.Object3D;
  mast: THREE.Object3D;
  jib: THREE.Object3D;
  hook: THREE.Object3D;
}

export async function createGreenShift(ctx: SceneContext): Promise<StageScene> {
  const s = new GreenShift(ctx);
  await s.build();
  return s;
}

class GreenShift extends Sculpture {
  readonly tall = 1.62;
  private readonly track = new Track();
  private readonly train = new Train(this.track);
  private readonly cars: THREE.Object3D[] = [];
  private readonly blocks: { node: THREE.Object3D; lift: Spring; rise: number; shade: { value: number } }[] = [];
  private readonly trees: Tree[] = [];
  private readonly sites: Site[] = [];
  private readonly tide = { value: 0 };
  private crowns!: { value: number }[];
  /** which category is on, and how much of each is there (0..1, running evenly) */
  private layer: Layer = 'green';
  private readonly k = { green: 0, rent: 0, new: 0 };
  /** what the trees and floors were last drawn with */
  private drawn = { green: -1, new: -1 };
  private idle = false;
  /** the first visit: nothing grows before the visitor is there */
  private growing = true;
  private shore?: THREE.Texture;

  get chosen(): string {
    return this.layer;
  }

  async build() {
    const shore = { value: null as THREE.Texture | null };
    const levels = BLOCKS.map(() => ({ uRise: { value: 0 }, uShade: { value: new THREE.Color(TECH_ACTIVE) } }));
    // an architect's model: white card and porcelain, their shadows a warm grey, glass and roofs in graphite
    const white = { light: ['#ECEDE8', '#FFFFFD'], dark: ['#2B302D', '#6B726D'] } satisfies Partial<Look>;
    const calm = { soft: 0.9, pale: 0.7, edge: 0.14, scale: 1.8 } satisfies Partial<Look>;
    // window bands and such: rubber, graphite, steel, white, green, matcha (kit.ts)
    const bands = (glass: string): [string, string][] => [['#2A2E2B', '#2F3431'], [glass, glass], ['#A2A8A4', '#A9AFAB'], ['#E2E4DF', '#FBFBF8'], [TECH_ACTIVE, TECH_ACTIVE], ['#8DB05F', '#8DB05F']];
    const over: Record<string, Partial<Look>> = {
      '@lake': { as: 'ink', light: ['#A9B6B4', '#BECBC9'], dark: ['#26332F', '#6F807C'], from: 0.4, to: 0, ao: 0.3, edge: 0.1, soft: 0.5, paint: WAVES, uniforms: { uShore: shore, uTide: this.tide } },
      '@land': { as: 'ink', ...white, light: ['#DCDCD5', '#F3F2EE'], from: 0.5, to: 0.02, soft: 0.7, pale: 0.7, ao: 0.8, edge: 0 },
      '@tile': { as: 'ink', ...white, from: 0.5, to: 0.02, soft: 0.6, pale: 0.7, ao: 0.7, edge: 0, plain: true, paint: WALLS },
      '@lawn': { as: 'ink', light: ['#C3D0BC', '#D2DDCB'], dark: ['#4C6350', '#7F9A83'], from: 0.5, to: 0.02, soft: 0.6, pale: 0.6, ao: 0.6, edge: 0 },
      '@tower': { as: 'ink', ...white, ...calm, from: 0.7, to: -0.25, ao: 0 },
      '@mast': { as: 'ink', ...white, ...calm, from: 0.6, to: -0.3, ao: 0, plain: true },
      '@roof': { as: 'ink', ...white, ...calm, from: 0.76, to: -0.25, ao: 0.3, paints: bands('#7E8580') },
      '@city': { as: 'ink', ...white, from: 0.9, to: -0.2, soft: 0.8, edge: 0, ao: 0, plain: true, paints: bands('#767D78') },
      '@stone': { as: 'ink', light: ['#9DA49F', '#C2C7C3'], dark: ['#2B302D', '#5D645F'], from: 0.9, to: -0.1, soft: 0.8, edge: 0, ao: 0, plain: true, paints: bands('#6A716C') },
      '@coal': { as: 'ink', night: false, light: ['#4B514E', '#4A504C'], dark: ['#121513', '#1B1F1D'], from: 0.8, to: -0.1, soft: 0.9, edge: 0, ao: 0.2, gloss: 0, plain: true, paints: bands('#767D78') },
      '@slab': { as: 'ink', light: ['#1F9660', '#1C8956'], dark: ['#0A3321', '#0E462D'], from: 0.8, to: -0.1, soft: 0.8, edge: 0, ao: 0.4, plain: true, paints: bands('#24372D') },
      '@crown': { as: 'ink', light: ['#6E9474', '#779C7B'], dark: ['#1F3526', '#2F4C38'], from: 0.78, to: -0.12, soft: 0.8, pale: 0.6, edge: 0.12, ao: 0.4, scale: 1.8, paints: bands('#5B625D') },
      '@sign': { as: 'ink', light: [TECH_ACTIVE, TECH_ACTIVE], dark: ['#0E4F31', '#0E4F31'], from: 0.4, to: -0.4, soft: 0.6, edge: 0, ao: 0, plain: true },
      '@coach': { as: 'ink', ...white, ...calm, light: ['#ECEDE8', '#FBFBF8'], from: 0.6, to: -0.2, ao: 0.3, gloss: 0.3, plain: true, paints: bands('#535953') },
      ferry: { paints: bands('#767D78') } as Partial<Look>,
    };
    for (const [i, b] of BLOCKS.entries()) over[`tile_${b.id}`] = { uniforms: levels[i] } as Partial<Look>;
    const kit = await Kit.load(this.ctx, 'greenshift', over);
    this.use(kit);
    kit.root.position.y = BASE;
    this.base();
    shore.value = this.shore = shoreMap(kit.get('land').userData.shore as number[]);

    for (const [i, b] of BLOCKS.entries()) {
      const node = kit.get(`block_${b.id}`) as THREE.Object3D;
      const meshes: THREE.Object3D[] = [];
      node.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o));
      const up = rise(b.rent);
      this.price(node, b.sign, signs(b.rent), up);
      const lift = new Spring(0, { frequency: 3.2, damping: 0.6 });
      this.blocks.push({ node, lift, rise: up, shade: levels[i].uRise });
      this.parts.push({ meshes, cursor: 'pointer', hover: (on) => (lift.target = on ? 0.011 : 0), click: () => this.next() });
    }
    kit.get('dollar').visible = false;
    this.railway();
    this.plant();
    this.found();

    this.pose();
  }

  /** what all of it stands on: a slab with the outline of the model, and a narrow joint under it that lies in shade */
  private base() {
    const { kit } = this;
    const slab = (a: number, b: number, from: number, to: number, bevel: number, look: Look) => {
      const shape = new THREE.Shape();
      for (let i = 0; i < 160; i++) {
        const t = (i / 160) * Math.PI * 2;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        const r = (Math.abs(c / a) ** 2.5 + Math.abs(s / b) ** 2.5) ** (-1 / 2.5);
        // the middle of the model lies 0.2 m back; an outline in x and -z
        shape[i ? 'lineTo' : 'moveTo'](r * c, r * s + 0.2);
      }
      const g = new THREE.ExtrudeGeometry(shape, { depth: to - from - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 1 });
      g.rotateX(-Math.PI / 2).translate(0, from + bevel, 0);
      const m = new THREE.Mesh(g);
      kit.dress(m, look);
      m.position.y = -BASE;
      kit.root.add(m);
    };
    slab(1.1, 0.69, 0, BASE - 0.011, 0.005, { as: 'ink', light: ['#DCDED9', '#F4F4F0'], dark: ['#3A403D', '#8B928D'], from: 0.62, to: -0.3, soft: 0.8, pale: 0.7, edge: 0.12, scale: 1.8 });
    slab(1.075, 0.665, BASE - 0.012, BASE + 0.002, 0, { as: 'ink', light: ['#4A504C', '#6B716C'], dark: ['#1B1F1D', '#3A403D'], plain: true, edge: 0 });
  }

  /** dollar signs on a block's outer wall, just below its top: under the ground until it rises */
  private price(node: THREE.Object3D, [x, side]: readonly [number, number], n: number, up: number) {
    const glyph = this.kit.get('dollar');
    glyph.geometry.computeBoundingBox();
    const box = glyph.geometry.boundingBox!;
    const high = 0.6 * up;
    const k = high / (box.max.y - box.min.y);
    const { a, b, n: square } = LOOP;
    const wall = (at: number) => LOOP.z + side * (b - INSIDE) * (1 - Math.abs(at / (a - INSIDE)) ** square) ** (1 / square);
    for (let j = 0; j < n; j++) {
      const at = x + (j - (n - 1) / 2) * high * 0.72 * side;
      const g = glyph.clone();
      // it faces the way the wall does there
      const out = Math.atan2(-(wall(at + 0.002) - wall(at - 0.002)) * side, 0.004 * 1);
      g.rotation.y = side > 0 ? out : Math.PI - out;
      g.position.set(at, TOP - 0.2 * up - high / 2 - ((box.max.y + box.min.y) / 2) * k, wall(at) - 0.001 * side);
      g.scale.setScalar(k);
      node.add(g);
    }
  }

  /** bed, sleepers and rails, drawn from the line the train runs on */
  private railway() {
    const { kit, track } = this;
    const lay = (geo: THREE.BufferGeometry, look: Look) => {
      const m = new THREE.Mesh(geo);
      kit.dress(m, look);
      kit.root.add(m);
      return m;
    };
    lay(band(track, 0, 0.084, LAND - 0.002, LAND + BED), { as: 'ink', light: ['#B4B8B3', '#D3D5D0'], dark: ['#2B302D', '#6B726D'], from: 0.4, to: 0, soft: 0.8, plain: true, edge: 0 });
    for (const side of [-1, 1]) lay(band(track, side * 0.017, 0.0046, LAND + BED, ON_RAILS), { as: 'ink', light: ['#4A514D', '#3C423F'], dark: ['#1B1F1D', '#1B1F1D'], from: 0.3, to: 0, edge: 0 });
    const n = Math.round(track.length / 0.034);
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.056, TIE, 0.0115), undefined, n);
    kit.dress(ties, { as: 'ink', light: ['#6E746F', '#6B716C'], dark: ['#1B1F1D', '#1B1F1D'], from: 0.3, to: 0, edge: 0 });
    for (let i = 0; i < n; i++) {
      const p = track.carriage((track.length * i) / n, 0.004);
      ties.setMatrixAt(i, M4.compose(V.set(p.x, LAND + BED + TIE / 2, p.z), Q.setFromAxisAngle(UP, p.yaw), K.set(1, 1, 1)));
    }
    ties.frustumCulled = false;
    kit.root.add(ties);
    const engine = kit.get('engine');
    const coach = kit.get('coach');
    this.cars.push(engine, coach);
    for (let i = 1; i < COACHES; i++) {
      const c = coach.clone();
      kit.root.add(c);
      this.cars.push(c);
    }
  }

  /** the trees, each standing on its block (it goes up and down with it) */
  private plant() {
    const { kit } = this;
    const places = kit.get('trees').userData.places as number[];
    const kinds = [kit.get('tree_round'), kit.get('tree_tall')];
    this.crowns = kinds.map((m) => (m.material as THREE.ShaderMaterial).uniforms.uTint as { value: number });
    for (const m of kinds) ((m.material as THREE.ShaderMaterial).uniforms.uTintColor.value as THREE.Color).set('#C3CCC2');
    const rows = Array.from({ length: places.length / 7 }, (_, i) => places.slice(i * 7, i * 7 + 7));
    const far = Math.max(...rows.map((r) => r[6]));
    for (let block = -1; block < BLOCKS.length; block++)
      for (const kind of [0, 1]) {
        const mine = rows.filter((r) => r[4] === block && r[3] === kind);
        if (!mine.length) continue;
        const set = new THREE.InstancedMesh(kinds[kind].geometry, kinds[kind].material, mine.length);
        set.frustumCulled = false;
        (block < 0 ? kit.root : this.blocks[block].node).add(set);
        for (const [i, [x, z, size, , , park, late]] of mine.entries())
          this.trees.push({ set, i, at: new THREE.Vector3(x, block < 0 ? LAND : TOP, z), size, turn: x * 53 + z * 31, park: !!park, late: late / far });
      }
    for (const m of kinds) m.visible = false;
  }

  /** the building sites and their cranes */
  private found() {
    const { kit } = this;
    const floor = kit.get('floor');
    for (const [i, s] of SITES.entries()) {
      const node = this.blocks[s.block].node;
      const floors = new THREE.InstancedMesh(floor.geometry, floor.material, s.floors);
      floors.frustumCulled = false;
      node.add(floors);
      const crane = kit.get(`crane_${i}`);
      const jib = kit.get(`jib_${i}`);
      const hook = kit.get(`hook_${i}`);
      node.add(crane);
      crane.position.set(s.crane[0], TOP, s.crane[1]);
      jib.add(hook);
      this.sites.push({ floors, crane, mast: kit.get(`mast_${i}`), jib, hook });
    }
    floor.visible = false;
    kit.uniforms('floor').uTintColor.value.set('#D9DAD5');
  }

  choose(id: string) {
    const to = LAYERS.find((l) => l === id);
    if (!to || to === this.layer) return;
    this.layer = to;
    if (this.reduced || this.idle) this.settle();
    this.ctx.say(
      {
        green: 'Green space: trees fill the parks and line the streets.',
        rent: 'Rent: each neighbourhood rises with what a home there costs.',
        new: 'Development: three new buildings go up under cranes.',
      }[to],
    );
    this.ctx.changed();
  }

  private next() {
    this.choose(LAYERS[(LAYERS.indexOf(this.layer) + 1) % LAYERS.length]);
  }

  /** the chosen category, all of it, at once */
  private settle() {
    for (const l of LAYERS) this.k[l] = l === this.layer ? 1 : 0;
    this.pose();
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    if (mode === 'still') return this.settle();
    this.growing = mode !== 'first';
    if (!this.growing) this.tasks.after('grow', 0.55, () => (this.growing = true));
  }

  protected tick(dt: number, _m: Motion) {
    this.idle = !dt;
    if (this.growing)
      for (const l of LAYERS) this.k[l] = clamp01(this.k[l] + (l === this.layer ? dt / IN[l] : -dt / OUT[l]));
    if (!this.reduced) this.train.step(dt);
    for (const b of this.blocks) b.lift.step(dt || 1 / 60);
    this.pose();
  }

  private pose() {
    const { k, kit } = this;
    this.tide.value = this.t;
    // rent: the blocks go up one after another, from the west, and carry what stands on them
    for (const [i, b] of this.blocks.entries()) {
      const u = win(k.rent, i * 0.055, i * 0.055 + 0.58);
      const up = inOut(u);
      b.node.position.y = up * b.rise + b.lift.value;
      b.shade.value = smooth(u);
    }
    // green space: the parks' own trees fill out, and more come up from there
    if (k.green !== this.drawn.green) {
      this.drawn.green = k.green;
      for (const c of this.crowns) c.value = 0.85 * (1 - smooth(win(k.green, 0, 0.5)));
      const sets = new Set<THREE.InstancedMesh>();
      for (const t of this.trees) {
        const from = t.late * 0.62;
        const u = win(k.green, from, from + 0.36);
        const s = t.size * (t.park ? lerp(0.66, 1, smooth(u)) : u ? Math.max(1e-4, backOut(u, 1.4)) : 1e-4);
        t.set.setMatrixAt(t.i, M4.compose(t.at, Q.setFromAxisAngle(UP, t.turn), K.set(s, s, s)));
        sets.add(t.set);
      }
      for (const s of sets) s.instanceMatrix.needsUpdate = true;
    }
    // development: floor upon floor
    for (const [i, s] of SITES.entries()) {
      const { floors, crane, mast, jib, hook } = this.sites[i];
      const from = i * 0.05;
      if (k.new !== this.drawn.new) {
        for (let j = 0; j < s.floors; j++) {
          const at = from + 0.14 + (j / s.floors) * 0.62;
          const u = easeOut(win(k.new, at, at + 0.09));
          // at rest there is a slab on the ground
          const h = Math.max(j ? 1e-4 : 0.18, u);
          floors.setMatrixAt(j, M4.compose(V.set(s.x, TOP + j * FLOOR + (1 - u) * (j ? 0.03 : 0), s.z), Q.identity(), K.set(s.w * (j && u < 0.01 ? 1e-4 : 1), h * FLOOR, s.d)));
        }
        floors.instanceMatrix.needsUpdate = true;
        const up = inOut(win(k.new, from, from + 0.26));
        crane.visible = up > 0.01;
        const high = (s.floors * FLOOR + 0.1) * up;
        mast.scale.y = Math.max(1e-3, high);
        jib.position.y = high;
        jib.scale.setScalar(Math.max(1e-3, smooth(win(k.new, from + 0.1, from + 0.3))));
      }
      if (!crane.visible) continue;
      // it swings between the street and the top floor
      const beat = this.t * 0.42 + i * 2.1;
      jib.rotation.y = s.from + 0.75 * Math.sin(beat);
      hook.position.x = 0.13 + 0.05 * Math.sin(beat * 0.71 + 1);
    }
    kit.uniforms('floor').uTint.value = 1 - smooth(win(k.new, 0.08, 0.2));
    this.drawn.new = k.new;
    // the train
    for (const [i, p] of this.train.poses.entries()) {
      this.cars[i].position.set(p.x, ON_RAILS, p.z);
      this.cars[i].rotation.y = p.yaw;
    }
    // and what is on the lake
    const ferry = kit.get('ferry');
    ferry.position.x = 0.02 + 0.3 * Math.sin(this.t * 0.1);
    ferry.rotation.z = 0.012 * Math.sin(this.t * 0.9);
    for (const i of [0, 1]) {
      const sail = kit.get(`sail_${i}`);
      sail.rotation.set(0.02 * Math.sin(this.t * 0.8 + i), i ? 2.7 : 0.35, 0.05 * Math.sin(this.t * 1.05 + i * 2));
    }
  }

  shadows(pen: ShadowPen) {
    pen(0, -0.2, 1.12, 0.71, 0, 0.95, 0.5);
  }

  dispose() {
    super.dispose();
    this.shore?.dispose();
  }
}

/** how far every place on the lake is from the shore (m) */
function shoreMap(shore: number[]) {
  const W = 240;
  const H = 160;
  const data = new Uint16Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = ((i + 0.5) / W - 0.5) * 2.4;
      const z = ((j + 0.5) / H) * 1.6 - 1;
      let best = 9;
      for (let k = 0; k < shore.length - 2; k += 2) {
        const [ax, az, bx, bz] = [shore[k], shore[k + 1], shore[k + 2], shore[k + 3]];
        const dx = bx - ax;
        const dz = bz - az;
        const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
        best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
      }
      data[j * W + i] = THREE.DataUtils.toHalfFloat(best);
    }
  const t = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** a flat band along the track, `off` beside its middle: its top and both sides */
function band(track: Track, off: number, w: number, y0: number, y1: number) {
  const n = 420;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const p = { x: 0, z: 0, yaw: 0 };
  for (let i = 0; i <= n; i++) {
    track.carriage((track.length * i) / n, 0.004, p);
    // to its left, looking the way the train goes
    const nx = Math.cos(p.yaw);
    const nz = -Math.sin(p.yaw);
    const at = (d: number) => [p.x + nx * d, p.z + nz * d];
    const [ax, az] = at(off + w / 2);
    const [bx, bz] = at(off - w / 2);
    pos.push(ax, y0, az, ax, y1, az, ax, y1, az, bx, y1, bz, bx, y1, bz, bx, y0, bz);
    nor.push(nx, 0, nz, nx, 0, nz, 0, 1, 0, 0, 1, 0, -nx, 0, -nz, -nx, 0, -nz);
    if (i === n) break;
    for (const s of [0, 2, 4]) {
      const a = i * 6 + s;
      idx.push(a, a + 1, a + 6, a + 1, a + 7, a + 6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
