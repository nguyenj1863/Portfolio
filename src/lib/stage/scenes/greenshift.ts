import * as THREE from 'three';
import { Kit, Sculpture, TONE, toward } from './kit';
import { addOutlineNormals, createHullMaterial, createSolidMaterial } from '../stipple/materials';
import { createPicture, createPrint, printFonts, rigid, type Fonts, type Print } from '../stipple/picture';
import { mulberry32 } from '../stipple/sample';
import { Spring } from '../../motion/spring';
import { clamp01, lerp, smooth } from './motion';
import { City, LAKE, LOW, WATER, type CityData, type Tile } from './greenshift.city';
import { BOARD, CARD, LAYERS, RENT, drawBoard, drawCard, drawRent } from './greenshift.prints';
import type { Basin } from '../letters';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * GreenShift: Toronto as a floor that moves.
 *
 * The app is a map of the city's neighbourhoods that opens a card with three
 * measures when one is clicked. Here every neighbourhood is a column in a
 * lake. Clicking one lifts it and opens its card, with what the city itself
 * publishes about it; the three buttons in the lake lift all of them, by how
 * green they are, by their rents or by how much is being built.
 *
 * The rest is a small Toronto to play with: the lights of its towers, the
 * streetcar on its real route, the ferry, and a stadium whose roof opens.
 */

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const C = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/** where the buttons float */
const BUTTONS: [number, number][] = [
  [0.25, 0.94],
  [0.57, 0.78],
  [0.84, 0.51],
];
/** the ferry's crossing, south of the islands */
const CROSSING = [
  [-0.56, 0.6],
  [-0.3, 0.635],
  [0.0, 0.655],
  [0.2, 0.6],
  [0.4, 0.46],
  [0.63, 0.29],
];

/** a way through the city or over the lake, measured along itself */
class Way {
  readonly length: number;
  private readonly at: Float64Array;

  constructor(private readonly pts: { x: number; z: number }[]) {
    this.at = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) this.at[i] = this.at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    this.length = this.at[pts.length - 1];
  }

  /** where it is at s, and which way it goes there */
  to(s: number, out: { x: number; z: number; yaw: number }) {
    const d = THREE.MathUtils.clamp(s, 0, this.length);
    let i = 1;
    while (i < this.pts.length - 1 && this.at[i] < d) i++;
    const a = this.pts[i - 1], b = this.pts[i];
    const k = (d - this.at[i - 1]) / (this.at[i] - this.at[i - 1] || 1);
    out.x = lerp(a.x, b.x, k);
    out.z = lerp(a.z, b.z, k);
    out.yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    return out;
  }

  /** the place on it nearest to a point */
  near(x: number, z: number) {
    let best = Infinity, s = 0;
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1;
      const k = clamp01(((x - a.x) * dx + (z - a.z) * dz) / l);
      const d = (a.x + dx * k - x) ** 2 + (a.z + dz * k - z) ** 2;
      if (d < best) [best, s] = [d, this.at[i - 1] + Math.sqrt(l) * k];
    }
    return s;
  }
}

/** round the corners of a line of points */
function round(pts: { x: number; z: number }[], n: number) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal');
  return c.getSpacedPoints(n).map((p) => ({ x: p.x, z: p.z }));
}

interface Button {
  group: THREE.Group;
  cap: THREE.Group;
  glow: THREE.ShaderMaterial;
  down: Spring;
  bob: number;
  icon: Spring;
}

const AT = { x: 0, z: 0, yaw: 0 };
const TO = { x: 0, z: 0, yaw: 0 };

export async function createGreenShift(ctx: SceneContext): Promise<StageScene> {
  const s = new GreenShift(ctx);
  await s.build();
  return s;
}

class GreenShift extends Sculpture {
  readonly origin = new THREE.Vector3(-0.1, 0.8, -0.1);
  readonly posts: Post[] = [
    ...[-0.8, -0.5, -0.2, 0.1, 0.4, 0.7].map((x) => ({ x, z: -0.28, r: 0.22, y0: 0, y1: 0.5 })),
    ...[-0.72, -0.4, -0.1].map((x) => ({ x, z: 0.12, r: 0.2, y0: 0, y1: 0.36 })),
    { x: -0.21, z: 0.32, r: 0.06, y0: 0, y1: 1.24 },
    ...BUTTONS.map(([x, z]) => ({ x, z, r: 0.12, y0: 0, y1: 0.4 })),
  ];
  readonly basins: Basin[] = [
    [0.36, 0.62, 0.3],
    [0.72, 0.28, 0.2],
    [-0.12, 0.82, 0.26],
    [-0.62, 0.78, 0.22],
  ].map(([x, z, r]) => ({ x, z, r, y: WATER, dip: (l, speed) => this.splash(l.body.px, l.body.pz, speed) }));

  private fonts!: Fonts;
  private city!: City;
  private lake!: THREE.ShaderMaterial;
  private readonly plain: THREE.Object3D[] = [];
  private readonly prints: Print[] = [];

  /** which measure lifts the city: 0..2, or -1 */
  private layer = -1;
  private readonly tint = new THREE.Color(LAYERS[0].color);
  private readonly tintTo = new THREE.Color(LAYERS[0].color);
  private readonly buttons: Button[] = [];

  /** the neighbourhood whose card is open */
  private picked = -1;
  private hovered = -1;
  private card!: { group: THREE.Group; post: THREE.Mesh; print: Print; size: Spring; tile: number; bars: number; mat: THREE.ShaderMaterial };

  /** pieces that stand up with a measure: cranes where the city builds, notices where rents are high */
  private readonly risers: { mesh: THREE.InstancedMesh; layer: number; list: { x: number; z: number; tile: number; turn: number; spin: number; size: Spring }[] }[] = [];

  private readonly tower = { group: new THREE.Group(), tile: 0, led: 0, to: 0 };
  private readonly dome = { group: new THREE.Group(), tile: 0, roof: new Spring(0, { frequency: 0.9, damping: 0.8 }), open: false };
  private readonly ball = { mesh: null as THREE.Mesh | null, on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0 };
  private jib!: THREE.Object3D;
  private hook!: THREE.Object3D;

  private tram!: { way: Way; s: number; v: number; dir: number; rest: number; held: boolean; halves: THREE.Object3D[]; y: number[]; hit: THREE.Mesh };
  private ferry!: { way: Way; s: number; dir: number; rest: number; held: boolean; group: THREE.Group; x: number; z: number; yaw: number; roll: Spring; dx: number; dz: number; dyaw: number; speed: number; wake: number };

  /** how long the visitor has it to themselves (s), and where the show is */
  private busy = 0;
  private show = 0;
  private wait = 0;

  readonly actions = [
    { id: 'green', label: 'Raise the city by green space', run: () => this.press(0) },
    { id: 'rent', label: 'Raise the city by rent', run: () => this.press(1) },
    { id: 'new', label: 'Raise the city by new development', run: () => this.press(2) },
    { id: 'pick', label: 'Open the card of a neighbourhood', run: () => this.pick(this.another(), true) },
    { id: 'lights', label: 'Turn on the lights of the city', run: () => this.lights(true) },
  ];

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.18, el: 20 } : { top: 1.45, el: 19 };
  }

  async build() {
    const [kit, src, fonts] = await Promise.all([
      Kit.load(this.ctx, 'greenshift', {
        '@shell': { albedo: 1.1 },
        icon_tree: { k: 0.6, density: 1.7, albedo: 0.42 },
        ...Object.fromEntries(['cn_led', 'glow', 'dome_field', 'tree_a', 'tree_b', 'crane', 'icon_trunk'].map((n) => [n, { hull: 0 }])),
        icon_mast: { hull: 0.7 },
        icon_jib: { hull: 0.7 },
        notice: { hull: 0 },
      }),
      fetch('/data/toronto.json').then((r) => {
        if (!r.ok) throw new Error(`toronto.json: ${r.status}`);
        return r.json() as Promise<CityData>;
      }),
      printFonts(),
    ]);
    this.fonts = fonts;
    this.city = new City(src);
    for (const n of ['tree_a', 'tree_b', 'house', 'crane', 'notice', 'collar', 'cap', 'glow']) kit.get(n).visible = false;
    this.furnish(kit, src);
    kit.dots.push(this.city.parks());
    await this.water(kit);
    this.use(kit);
    this.art.add(this.city.root);
    for (const m of this.city.materials) kit.own(m);

    this.landmarks(src);
    this.floats();
    this.traffic(src);
    this.papers(src);
    this.touch();
    this.life();
    this.pose(0);
  }

  // -------------------------------------------------------------------------
  // putting it together
  // -------------------------------------------------------------------------

  private async water(kit: Kit) {
    const g = new THREE.CircleGeometry(LAKE, 128).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 1.2) / 2.4, (p.getZ(i) + 1.2) / 2.4);
    const m = new THREE.Mesh(g);
    m.name = 'lake';
    m.position.y = WATER;
    kit.root.add(m);
    await kit.dress(m, { as: 'dots', k: 1.2, map: this.city.shore, tide: true, rim: 0, ao: 0, hull: 0, shade: 0.05, max: 80000 }, this.ctx);
    this.lake = kit.dotted('lake').material;
  }

  private furnish(kit: Kit, src: CityData) {
    const { city } = this;
    const U4 = 1e-4;
    const rnd = mulberry32(77);
    // room for what stands up in the middle of some neighbourhoods
    const best = (k: number, n: number) => [...city.tiles.keys()].sort((a, b) => city.tiles[b].v[k] - city.tiles[a].v[k] || city.tiles[b].fresh - city.tiles[a].fresh).slice(0, n);
    const free = (x: number, z: number, d: number) => city.towers.every((b) => Math.abs(b.x - x) > b.w / 2 + d || Math.abs(b.z - z) > b.l / 2 + d);
    const plots: { x: number; z: number; r: number }[] = [
      { x: src.cn[0] * U4, z: src.cn[1] * U4, r: 0.06 },
      { x: src.dome[0] * U4, z: src.dome[1] * U4, r: 0.06 },
    ];
    const stand = (tiles: number[], r: number) => {
      const out: { x: number; z: number; tile: number }[] = [];
      for (const i of tiles) {
        const t = city.tiles[i];
        let at = { x: t.x, z: t.z };
        for (let k = 0; k < 40 && !(city.at(at.x, at.z) === i && free(at.x, at.z, r * 0.5) && plots.every((p) => Math.hypot(p.x - at.x, p.z - at.z) > p.r + r)); k++) {
          const a = rnd() * TAU, d = Math.sqrt(k / 40) * 0.09;
          at = { x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d };
          if (k === 39) at.x = NaN;
        }
        if (Number.isNaN(at.x)) continue;
        plots.push({ ...at, r });
        out.push({ ...at, tile: i });
      }
      return out;
    };
    const sites = stand(best(2, 22), 0.016).slice(0, 15);
    const signs = stand(best(1, 26), 0.022).slice(0, 15);
    const open = (x: number, z: number, d: number) => plots.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + d);

    const trees: { x: number; z: number; turn: number; size: number; tile: number }[][] = [[], []];
    for (let i = 0; i < src.trees.length; i += 4) {
      const [x, z] = [src.trees[i] * U4, src.trees[i + 1] * U4];
      if (open(x, z, 0.004)) trees[rnd() < 0.36 ? 1 : 0].push({ x, z, turn: rnd() * TAU, size: src.trees[i + 2] / 100, tile: src.trees[i + 3] });
    }
    const houses: (typeof trees)[0] = [];
    for (let i = 0; i < src.houses.length; i += 4) {
      const [x, z] = [src.houses[i] * U4, src.houses[i + 1] * U4];
      if (open(x, z, 0.012)) houses.push({ x, z, turn: (src.houses[i + 2] * Math.PI) / 2 + (rnd() - 0.5) * 0.12, size: 0.88 + rnd() * 0.24, tile: src.houses[i + 3] });
    }
    city.stand(kit.get('tree_a'), trees[0], { grows: true, hull: 0.7 });
    city.stand(kit.get('tree_b'), trees[1], { grows: true, hull: 0.7 });
    city.stand(kit.get('house'), houses, { hull: 0.7 });
    for (const [name, layer, list] of [['crane', 2, sites], ['notice', 1, signs]] as const) {
      const places = list.map((p) => ({ ...p, turn: name === 'crane' ? rnd() * TAU : (rnd() - 0.5) * 0.7, size: 0 }));
      const mesh = city.stand(kit.get(name), places, { hull: 0.7 });
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.risers.push({ mesh, layer, list: places.map((p) => ({ ...p, spin: (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.2), size: new Spring(0, { frequency: 2.2, damping: 0.5 }) })) });
    }

    // the streetcar's track, a sleeper at a time, each lying on its own neighbourhood
    const way = this.route(src);
    const g = new THREE.BoxGeometry(0.0095, 0.003, 0.0165);
    const mat = createSolidMaterial({ face: TONE.graphite as [string, string], side: TONE.graphite as [string, string], poked: true });
    const tie = new THREE.Mesh(g, mat);
    tie.name = 'track';
    const ties: (typeof trees)[0] = [];
    for (let s = 0.004; s < way.length; s += 0.0165) {
      way.to(s, AT);
      const tile = city.at(AT.x, AT.z);
      if (tile >= 0) ties.push({ x: AT.x, z: AT.z, turn: AT.yaw, size: 1, tile });
    }
    city.stand(tie, ties);
    g.dispose();
    mat.dispose();
  }

  private route(src: CityData) {
    const pts: { x: number; z: number }[] = [];
    for (let i = 0; i < src.tram.length; i += 2) pts.push({ x: src.tram[i] * 1e-4, z: src.tram[i + 1] * 1e-4 });
    return new Way(round(pts, 90));
  }

  private landmarks(src: CityData) {
    const { kit, city, tower, dome } = this;
    tower.group.position.set(src.cn[0] * 1e-4, 0, src.cn[1] * 1e-4);
    tower.tile = city.at(tower.group.position.x, tower.group.position.z);
    for (const n of ['cn', 'cn_led', 'hit_cn']) tower.group.add(kit.get(n));
    tower.group.scale.setScalar(1.08);
    kit.get('cn_led').scale.y = 1e-4;
    dome.group.position.set(src.dome[0] * 1e-4, 0, src.dome[1] * 1e-4);
    dome.tile = city.at(dome.group.position.x, dome.group.position.z);
    for (const n of ['dome', 'dome_field', 'dome_half', 'hit_dome']) dome.group.add(kit.get(n));
    const other = kit.get('dome_half').clone();
    other.name = 'dome_slide';
    other.rotation.y = Math.PI;
    dome.group.add(other);
    dome.group.userData.slide = other;
    this.ball.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 10), kit.own(createSolidMaterial({ face: ['#FFFFFF', '#FFFFFF'], side: ['#C9CECA', '#C9CECA'], spec: 0.2 })));
    addOutlineNormals(this.ball.mesh.geometry);
    this.ball.mesh.add(new THREE.Mesh(this.ball.mesh.geometry, createHullMaterial(0.9)));
    this.ball.mesh.visible = false;
    this.plain.push(this.ball.mesh);
    this.art.add(tower.group, dome.group, this.ball.mesh);
  }

  /** the three buttons, each with what it stands for */
  private floats() {
    const { kit } = this;
    const icons = [['icon_tree', 'icon_trunk'], ['icon_house', 'icon_board'], ['icon_mast']];
    const copy = (name: string) => {
      const m = kit.get(name).clone();
      m.visible = true;
      m.name = `${name}:copy`;
      return m;
    };
    BUTTONS.forEach(([x, z], i) => {
      const group = new THREE.Group();
      group.position.set(x, WATER, z);
      group.rotation.y = Math.atan2(x, z) * 0.55;
      const cap = new THREE.Group();
      cap.add(copy('cap'), ...icons[i].map((n) => kit.get(n)));
      const glow = copy('glow');
      const mat = createSolidMaterial({ face: ['#2C3531', '#8D9590'], side: ['#2C3531', '#8D9590'], spec: 0.2 });
      kit.own(mat);
      mat.uniforms.uTintColor.value.set('#26D980');
      glow.material = mat;
      const hit = new THREE.Mesh(kit.get('hit_button').geometry, UNSEEN);
      hit.name = `button_${i}`;
      group.add(copy('collar'), glow, cap, hit);
      group.userData.hit = hit;
      this.buttons.push({ group, cap, glow: mat, down: new Spring(0, { frequency: 4.5, damping: 0.42 }), bob: i * 2.1, icon: new Spring(0, { frequency: 2.4, damping: 0.4 }) });
      this.art.add(group);
    });
    this.jib = kit.get('icon_jib');
    this.hook = kit.get('icon_hook');
  }

  private traffic(src: CityData) {
    const { kit } = this;
    const front = kit.get('tram');
    const back = front.clone();
    back.name = 'tram_back';
    this.art.add(back);
    const way = this.route(src);
    this.tram = { way, s: way.length * 0.36, v: 0, dir: 1, rest: 0, held: false, halves: [front, back], y: [0, 0, 0], hit: kit.get('hit_tram') };
    const group = new THREE.Group();
    group.add(kit.get('ferry'), kit.get('hit_ferry'));
    group.scale.setScalar(1.12);
    this.art.add(group);
    const w = new Way(round(CROSSING.map(([x, z]) => ({ x, z })), 60));
    this.ferry = { way: w, s: w.length * 0.62, dir: 1, rest: 0, held: false, group, x: 0, z: 0, yaw: 0, roll: new Spring(0, { frequency: 0.9, damping: 0.22 }), dx: 0, dz: 0, dyaw: 0, speed: 0, wake: 0 };
  }

  private papers(src: CityData) {
    const { kit, fonts } = this;
    const print = (w: number, h: number, scale: number) => {
      const p = createPrint(w, h, scale);
      this.prints.push(p);
      return p;
    };
    const rent = print(RENT.w, RENT.h, 0.6);
    rent.draw((g, w, h) => drawRent(g, w, h, fonts));
    kit.get('icon_board').material = kit.own(createPicture(rent.texture, { lit: 0.5, twoSided: true }));
    const board = print(BOARD.w, BOARD.h, 1);
    board.draw((g, w, h) => drawBoard(g, w, h, src, fonts));
    kit.get('board_sheet').material = kit.own(createPicture(board.texture, { lit: 0.4 }));

    const card = print(CARD.w, CARD.h, 1.5);
    const mat = rigid(createPicture(card.texture, { twoSided: true, transparent: true }));
    // always in front: a card behind the tower can't be read
    mat.depthTest = false;
    const w = 0.82;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * CARD.h) / CARD.w), mat);
    sheet.position.y = (w * CARD.h) / CARD.w / 2;
    sheet.name = 'card';
    sheet.renderOrder = 9;
    const group = new THREE.Group();
    group.add(sheet);
    group.visible = false;
    const g = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 8).translate(0, 0.5, 0);
    addOutlineNormals(g);
    const post = new THREE.Mesh(g, createSolidMaterial({ face: TONE.graphite as [string, string], side: TONE.graphite as [string, string] }));
    post.add(new THREE.Mesh(g, createHullMaterial(0.8)));
    post.visible = false;
    this.plain.push(group, post);
    this.art.add(group, post);
    this.card = { group, post, print: card, size: new Spring(0, { frequency: 2.6, damping: 0.62 }), tile: -1, bars: 1, mat };
  }

  /** some lights are always on */
  private life() {
    const rnd = mulberry32(12);
    for (const b of this.city.towers) b.to = rnd() < 0.5 ? 0 : 0.12 + rnd() * 0.3;
  }

  // -------------------------------------------------------------------------
  // the pointer
  // -------------------------------------------------------------------------

  private touch() {
    const { kit, city, parts } = this;
    this.buttons.forEach((b, i) =>
      parts.push({
        meshes: [b.group.userData.hit as THREE.Mesh],
        hint: LAYERS[i].name,
        press: () => {
          b.down.target = -0.017;
          b.down.kick(-0.2);
        },
        click: () => this.press(i),
        hover: (on) => b.icon.kick(on ? 1.1 : 0),
      }),
    );
    parts.push({
      meshes: [city.columns],
      hint: () => (city.over >= 0 ? city.tiles[city.over].name : ''),
      click: () => city.over >= 0 && this.pick(city.over, true),
      hover: (on) => {
        if (!on) this.point(-1);
      },
    });
    parts.push({
      meshes: [city.skyline],
      hint: 'Lights',
      click: () => {
        const b = city.towers[city.overTower];
        if (!b) return;
        this.busy = 14;
        b.to = b.to > 0.9 ? 0 : 1;
        city.tiles[b.tile].lift.kick(0.55);
        // the ones beside it follow
        if (b.to) for (const o of city.towers) if (o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 0.085) o.to = Math.max(o.to, 0.62);
        if (this.reduced) this.still();
      },
    });
    const own = (name: string, o: Parameters<Sculpture['part']>[1]) => parts.push({ ...o, meshes: [kit.get(name)] });
    own('hit_cn', { hint: 'Lights', click: () => this.lights() });
    own('hit_dome', { hint: () => (this.dome.open ? '' : 'Open the roof'), click: () => this.roof() });
    own('hit_tram', {
      hint: '501',
      click: () => {
        this.busy = 14;
        this.tram.v = this.tram.dir * 0.5;
        city.knock(AT.x, AT.z, 0.2, 0.2);
      },
      grab: () => this.pull(),
      liftable: true,
    });
    own('hit_ferry', { hint: 'Ferry', click: () => this.horn(), grab: (h) => this.sail(h), liftable: true });
    own('hit_board', { hint: '', click: () => this.ctx.poke(V.set(0, 0.4, -0.86), 0.6) });
  }

  /** where the line of sight through a point meets a level */
  private level(at: THREE.Vector3, y: number, out: THREE.Vector3) {
    const cam = this.art.worldToLocal(C.copy(this.ctx.camera.position));
    const k = (y - cam.y) / (at.y - cam.y || 1e-3);
    out.lerpVectors(cam, at, k > 0 && k < 6 ? k : 1);
    out.y = y;
    return out;
  }

  private point(i: number) {
    if (i === this.hovered) return;
    const { tiles } = this.city;
    if (this.hovered >= 0) tiles[this.hovered].lit.target = this.hovered === this.picked ? 0.9 : 0;
    this.hovered = i;
    if (i >= 0) {
      tiles[i].lit.target = i === this.picked ? 0.9 : 0.42;
      if (!this.reduced) tiles[i].lift.kick(0.16);
    }
  }

  // -------------------------------------------------------------------------
  // the measures
  // -------------------------------------------------------------------------

  private press(i: number) {
    this.busy = 20;
    const b = this.buttons[i];
    b.down.kick(-0.35);
    b.down.target = 0;
    const off = this.layer === i;
    this.raise(off ? -1 : i, BUTTONS[i]);
    if (off) this.ctx.say('The city lies flat again.');
    else {
      const top = [...this.city.tiles].sort((x, y) => y.v[i] - x.v[i])[0];
      const what = [`${top.green}% of it is park or open space`, `an average rent of $${top.rent.toLocaleString('en-CA')} a month`, `${top.fresh} development applications since ${this.city.src.since}`][i];
      this.ctx.say(`Every neighbourhood rises by its ${LAYERS[i].name.toLowerCase()}. The highest is ${top.name}: ${what}.`);
    }
  }

  private raise(i: number, from: readonly [number, number] = [0.3, 0.8]) {
    this.layer = i;
    if (i >= 0) this.tintTo.set(LAYERS[i].color);
    this.city.set({ x: from[0], z: from[1] }, 1.7, (t, k) => this.aim(t, k));
    this.buttons.forEach((b, k) => k === i && b.icon.kick(3));
    for (const r of this.risers)
      r.list.forEach((p, k) => {
        this.tasks.after(`rise:${r.layer}:${k}`, r.layer === i ? 0.5 + k * 0.05 : k * 0.012, () => {
          p.size.target = r.layer === i ? 1 : 0;
        });
      });
    if (this.reduced) this.still();
  }

  /** where a neighbourhood goes now */
  private aim(t: Tile, i: number): Tile['next'] {
    const on = this.layer >= 0;
    const k = on ? t.v[this.layer] : 0;
    return {
      // the steps toward the lake flatten a little, so what is measured shows
      lift: (on ? 0.34 * k - 0.62 * Math.max(0, t.top - LOW) : 0) + (i === this.picked ? 0.085 : 0),
      tint: on ? 0.14 + 0.86 * k ** 0.75 : 0,
      grow: this.layer === 0 ? 0.1 + 0.75 * k : on ? -0.12 : 0,
    };
  }

  private another() {
    const { tiles } = this.city;
    let i = this.picked;
    while (i === this.picked || tiles[i].z > 0.3) i = Math.floor(Math.random() * tiles.length);
    return i;
  }

  private pick(i: number, byHand = false) {
    const { city, card } = this;
    if (byHand) this.busy = 16;
    const was = this.picked;
    this.picked = i === was ? -1 : i;
    for (const k of [was, this.picked]) {
      if (k < 0) continue;
      const t = city.tiles[k];
      const to = this.aim(t, k);
      t.wait = 0;
      t.next = to;
      t.lift.target = to.lift;
      t.lit.target = k === this.picked ? 0.9 : k === this.hovered ? 0.42 : 0;
    }
    if (this.picked >= 0) {
      const t = city.tiles[i];
      if (!this.reduced) city.knock(t.x, t.z, 0.5, 0.34);
      card.tile = i;
      card.bars = this.reduced ? 1 : 0;
      this.print();
      card.size.target = 1;
      card.size.kick(card.size.value > 0.5 ? -3 : 0);
      if (byHand) this.ctx.say(`${t.name}: ${t.green}% green space, an average rent of $${t.rent.toLocaleString('en-CA')} a month, ${t.fresh} development applications since ${city.src.since}.`);
    } else card.size.target = 0;
    if (this.reduced) this.still();
  }

  private print() {
    const { card, city, fonts } = this;
    const t = city.tiles[card.tile];
    card.print.draw((g, w, h) => drawCard(g, w, h, t, city.src.since, fonts, smooth(card.bars)));
  }

  // -------------------------------------------------------------------------
  // the city's own life
  // -------------------------------------------------------------------------

  /** the light climbs the tower, and the city lights up from there */
  private lights(on = this.tower.to < 0.5) {
    const { city, tower } = this;
    this.busy = 14;
    tower.to = on ? 1 : 0;
    const { x, z } = tower.group.position;
    const rnd = mulberry32(on ? 5 : 12);
    city.towers.forEach((b, i) => {
      const to = on ? 0.82 + rnd() * 0.3 : rnd() < 0.5 ? 0 : 0.12 + rnd() * 0.3;
      this.tasks.after(`lamp:${i}`, (on ? 0.75 : 0) + Math.hypot(b.x - x, b.z - z) * 0.9, () => {
        b.to = Math.min(1, to);
      });
    });
    if (on) this.ctx.say('A green light climbs the CN Tower, and the windows of the city go on around it.');
    if (this.reduced) this.still();
  }

  private roof() {
    const { dome, ball } = this;
    this.busy = 14;
    dome.open = true;
    dome.roof.target = 1;
    this.tasks.after('roof', 5.5, () => {
      dome.open = false;
      dome.roof.target = 0;
    });
    if (this.reduced) return this.still();
    this.tasks.after('ball', 0.62, () => {
      ball.on = true;
      ball.t = 0;
      ball.p.copy(dome.group.position).setY(dome.group.position.y + 0.02);
      ball.v.set(0.42 + Math.random() * 0.25, 1.35, 0.16 + Math.random() * 0.22);
      this.ctx.say('The roof opens and a home run leaves the stadium.');
    });
  }

  private throwBall(dt: number) {
    const { ball, city } = this;
    if (!ball.on || !ball.mesh) return;
    ball.t += dt;
    ball.v.y -= 2.3 * dt;
    ball.p.addScaledVector(ball.v, dt);
    const land = city.at(ball.p.x, ball.p.z) >= 0;
    const y = city.ground(ball.p.x, ball.p.z, true) + 0.008;
    if (ball.p.y < y && ball.v.y < 0) {
      if (land && ball.v.y < -0.25) {
        ball.p.y = y;
        ball.v.set(ball.v.x * 0.72, -ball.v.y * 0.52, ball.v.z * 0.72);
        city.knock(ball.p.x, ball.p.z, 0.25, 0.12);
      } else if (!land) {
        this.splash(ball.p.x, ball.p.z, 0.8);
        ball.on = false;
      }
    }
    if (ball.t > 6 || Math.hypot(ball.p.x, ball.p.z) > 1.6) ball.on = false;
    ball.mesh.position.copy(ball.p);
    ball.mesh.visible = ball.on;
  }

  /** water thrown up where something falls in */
  private splash(x: number, z: number, speed: number) {
    const k = Math.min(1.6, speed);
    this.ctx.poke(V.set(x, WATER, z), 0.2 + k * 0.3);
    for (let i = 0; i < 26 * k; i++) {
      const a = Math.random() * TAU, r = 0.12 + Math.random() * 0.4 * k;
      this.fx.spawn({ x: x + Math.cos(a) * 0.02, y: WATER + 0.005, z: z + Math.sin(a) * 0.02, vx: Math.cos(a) * r, vy: 0.5 + Math.random() * 0.9 * k, vz: Math.sin(a) * r, life: 0.9, size: 0.8 + Math.random() * 0.7, g: 2.6, drag: 0.4, floor: WATER });
    }
  }

  // --- the streetcar ----------------------------------------------------------

  private pull() {
    const { tram } = this;
    this.busy = 14;
    tram.held = true;
    let was = tram.s;
    const move = (h: Hand) => {
      this.level(h.at, tram.y[1], V);
      was = tram.s;
      tram.s = THREE.MathUtils.clamp(tram.way.near(V.x, V.z), 0.09, tram.way.length - 0.09);
    };
    return {
      move,
      release: (h: Hand) => {
        move(h);
        tram.held = false;
        tram.way.to(tram.s, AT);
        // thrown along the track
        const v = h.v.x * Math.cos(AT.yaw) - h.v.z * Math.sin(AT.yaw);
        tram.v = THREE.MathUtils.clamp(v, -1.4, 1.4);
        if (Math.abs(v) > 0.1 || was !== tram.s) tram.dir = Math.sign(v || tram.s - was) || tram.dir;
        tram.rest = 0;
      },
    };
  }

  private ride(dt: number) {
    const { tram, city } = this;
    const lo = 0.088, hi = tram.way.length - 0.088;
    if (!tram.held) {
      if (tram.rest > 0) tram.rest -= dt;
      tram.v = toward(tram.v, tram.rest > 0 ? 0 : tram.dir * 0.085, 2.2, dt);
      tram.s += tram.v * dt;
      if (tram.s < lo || tram.s > hi) {
        tram.s = THREE.MathUtils.clamp(tram.s, lo, hi);
        // the end of the line: a stop, and back the other way
        tram.dir = tram.s <= lo ? 1 : -1;
        tram.v = Math.abs(tram.v) > 0.3 ? -tram.v * 0.4 : 0;
        tram.rest = 1.6;
      }
    }
    // it rides up and down with the neighbourhoods it stands on
    [0.078, 0, -0.078].forEach((d, i) => {
      tram.way.to(tram.s + d, AT);
      const y = city.ground(AT.x, AT.z, true) + 0.002;
      tram.y[i] = dt ? toward(tram.y[i], y, 16, dt) : y;
    });
    tram.way.to(tram.s, TO);
    tram.halves.forEach((o, i) => {
      tram.way.to(tram.s + (i ? -0.078 : 0.078), AT);
      const dx = AT.x - TO.x, dz = AT.z - TO.z, dy = tram.y[i ? 2 : 0] - tram.y[1];
      o.position.set(TO.x, tram.y[1], TO.z);
      // between two that stand far apart in height it climbs, but it doesn't stand on its end
      o.rotation.set(0, Math.atan2(-dz, dx), THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.5), 'YXZ');
    });
    tram.hit.position.set(TO.x, tram.y[1], TO.z);
    tram.hit.rotation.y = TO.yaw;
  }

  // --- the ferry -----------------------------------------------------------------

  private horn() {
    const { ferry } = this;
    this.busy = 14;
    ferry.roll.kick(2.2);
    this.ctx.poke(V.set(ferry.x, WATER, ferry.z), 0.45);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      this.fx.spawn({ x: ferry.x + Math.cos(a) * 0.006, y: WATER + 0.1, z: ferry.z + Math.sin(a) * 0.006, vx: Math.cos(a) * 0.04, vy: 0.24 + Math.random() * 0.25, vz: Math.sin(a) * 0.04, life: 1.1, size: 1.5, g: -0.12, drag: 1.4 });
    }
  }

  private sail(hand: Hand) {
    const { ferry } = this;
    this.busy = 14;
    ferry.held = true;
    const grip = this.level(hand.at, WATER + 0.03, new THREE.Vector3()).sub(U.set(ferry.x, WATER + 0.03, ferry.z));
    const move = (h: Hand) => {
      this.level(h.at, WATER + 0.03, V).sub(grip);
      const from = { x: ferry.x, z: ferry.z };
      // it stays on the water, off the shore and away from the buttons
      const r = Math.hypot(V.x, V.z);
      if (r > 1.03) V.multiplyScalar(1.03 / r);
      for (const [bx, bz] of BUTTONS) {
        const d = Math.hypot(V.x - bx, V.z - bz);
        if (d < 0.2) {
          V.x = bx + ((V.x - bx) / (d || 1)) * 0.2;
          V.z = bz + ((V.z - bz) / (d || 1)) * 0.2;
        }
      }
      let k = 1;
      while (k > 0 && this.city.offshore(lerp(from.x, V.x, k), lerp(from.z, V.z, k)) < 0.045) k -= 0.1;
      if (k <= 0) return;
      this.steer(lerp(from.x, V.x, k), lerp(from.z, V.z, k));
    };
    return {
      move,
      release: (h: Hand) => {
        move(h);
        ferry.held = false;
        // back to its crossing from wherever it was let go
        ferry.s = ferry.way.near(ferry.x, ferry.z);
        ferry.way.to(ferry.s, AT);
        ferry.dx = ferry.x - AT.x;
        ferry.dz = ferry.z - AT.z;
        ferry.dyaw = Math.atan2(Math.sin(ferry.yaw - AT.yaw), Math.cos(ferry.yaw - AT.yaw));
        // it has two bows
        if (Math.abs(ferry.dyaw) > Math.PI / 2) {
          ferry.dyaw -= Math.sign(ferry.dyaw) * Math.PI;
          ferry.yaw = AT.yaw + ferry.dyaw;
        }
      },
    };
  }

  /** move it by hand: it turns to where it is going */
  private steer(x: number, z: number) {
    const { ferry } = this;
    const dx = x - ferry.x, dz = z - ferry.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.002) {
      let turn = Math.atan2(-dz, dx) - ferry.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(turn) > Math.PI / 2) turn -= Math.sign(turn) * Math.PI;
      ferry.yaw += turn * Math.min(0.35, d * 9);
      ferry.roll.kick(THREE.MathUtils.clamp(-turn * d * 40, -1.6, 1.6));
    }
    ferry.speed = Math.max(ferry.speed, d * 24);
    ferry.x = x;
    ferry.z = z;
  }

  private cross(dt: number) {
    const { ferry } = this;
    const L = ferry.way.length;
    if (!ferry.held) {
      const near = Math.min(ferry.s, L - ferry.s);
      if (ferry.rest > 0) ferry.rest -= dt;
      const v = ferry.rest > 0 ? 0 : 0.012 + 0.062 * smooth(clamp01(near / 0.12));
      ferry.s += ferry.dir * v * dt;
      ferry.speed = toward(ferry.speed, v, 3, dt);
      if (ferry.s <= 0 || ferry.s >= L) {
        ferry.s = THREE.MathUtils.clamp(ferry.s, 0, L);
        ferry.dir = ferry.s <= 0 ? 1 : -1;
        ferry.rest = 2.4;
      }
      const k = Math.exp(-dt * 1.15);
      ferry.dx *= k;
      ferry.dz *= k;
      ferry.dyaw *= k;
      ferry.way.to(ferry.s, AT);
      ferry.x = AT.x + ferry.dx;
      ferry.z = AT.z + ferry.dz;
      ferry.yaw = AT.yaw + ferry.dyaw;
    } else ferry.speed = toward(ferry.speed, 0, 5, dt);
    ferry.roll.step(dt);
    const g = ferry.group;
    g.position.set(ferry.x, WATER - 0.004 + Math.sin(this.t * 1.7) * 0.0022, ferry.z);
    g.rotation.set(ferry.roll.value + Math.sin(this.t * 1.2) * 0.02 - this.motion.az * 0.02, ferry.yaw, Math.sin(this.t * 1.55 + 1) * 0.012 + this.motion.ax * 0.02, 'YXZ');
    // what it leaves behind on the water
    ferry.wake += dt * Math.min(40, ferry.speed * 170);
    while (ferry.wake > 1) {
      ferry.wake -= 1;
      const back = ferry.held ? -1 : -ferry.dir;
      const c = Math.cos(ferry.yaw), s = -Math.sin(ferry.yaw);
      const side = Math.random() < 0.5 ? -1 : 1;
      this.fx.spawn({
        x: ferry.x + c * back * 0.095 - s * side * 0.012, y: WATER + 0.004, z: ferry.z + s * back * 0.095 + c * side * 0.012,
        vx: -s * side * 0.035 + c * back * 0.02, vy: 0, vz: c * side * 0.035 + s * back * 0.02, life: 1.1 + Math.random() * 0.9, size: 0.75, g: 0, drag: 0.5,
      });
    }
  }

  // -------------------------------------------------------------------------
  // a visit
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    this.busy = 0;
    this.show = 0;
    if (mode === 'still') {
      if (this.layer < 0) this.raise(0);
      return;
    }
    // the city shakes itself awake, from the lake to the north
    this.city.tiles.forEach((t, i) => this.tasks.after(`wake:${i}`, 0.15 + (0.54 - t.z) * 0.62, () => t.lift.kick(mode === 'first' ? 0.95 : 0.4)));
    this.wait = mode === 'first' ? 1.7 : 3.5;
  }

  leave() {
    super.leave();
    this.point(-1);
    this.tram.held = this.ferry.held = false;
    if (this.picked >= 0) this.pick(this.picked);
  }

  tech(id: string | null) {
    if (!id) return;
    this.busy = 12;
    const { city } = this;
    if (id === 'mapbox') city.tiles.forEach((t, i) => this.tasks.run(`map:${i}`, 0.5, (u) => (t.lit.target = u < 1 ? 0.8 : i === this.picked ? 0.9 : 0), undefined, (t.x + 1.05) * 0.55));
    else if (id === 'flask') this.press((this.layer + 1) % 3);
    else if (id === 'react') this.pick(this.another(), true);
    else if (id === 'python') city.tiles.forEach((t, i) => this.tasks.after(`py:${i}`, (i % 40) * 0.014, () => t.lift.kick(1.1)));
    else if (id === 'gemini') this.lights(true);
    if (this.reduced) this.still();
  }

  /** nobody is playing: it goes through its measures, and then a neighbourhood of its own choice */
  private perform(dt: number) {
    if (this.busy > 0) {
      this.busy -= dt;
      if (this.busy <= 0) this.wait = 1;
      return;
    }
    this.wait -= dt;
    // it waits while somebody is reading the names
    if (this.hovered >= 0) this.wait = Math.max(this.wait, 1.2);
    if (this.wait > 0) return;
    const step = this.show++ % 5;
    if (this.picked >= 0) this.pick(this.picked);
    if (step < 3) {
      this.raise(step, BUTTONS[step]);
      this.buttons[step].down.kick(-0.45);
      this.wait = 5.4;
    } else if (step === 3) {
      this.raise(-1);
      this.wait = 1.6;
    } else {
      this.pick(this.another());
      this.wait = 6;
    }
  }

  protected tick(dt: number, _: Motion) {
    if (this.here && !this.reduced && dt) this.perform(dt);
    const p = this.here ? this.ctx.pointer() : null;
    if (!p) this.point(-1);
    else if (this.city.over !== this.hovered) this.point(this.city.over);
    this.throwBall(dt);
    this.pose(dt);
  }

  /** everything where its springs say it is */
  private pose(dt: number) {
    const { city, kit, tower, dome } = this;
    city.update(dt);
    this.tint.lerp(this.tintTo, dt ? 1 - Math.exp(-dt * 4) : 1);
    (city.columns.material.uniforms.uTileColor.value as THREE.Color).copy(this.tint);
    this.lake.uniforms.uTide.value.y = this.t * 0.16;

    for (const o of [tower, dome]) o.group.position.y = city.ground(o.group.position.x, o.group.position.z, true) - 0.001;
    if (tower.led !== tower.to) tower.led = tower.led < tower.to ? Math.min(tower.to, tower.led + dt * 1.15) : Math.max(tower.to, tower.led - dt * 2);
    kit.get('cn_led').scale.y = Math.max(1e-4, smooth(tower.led));
    kit.uniforms('cn_led').uTint.value = 0.85;
    kit.uniforms('cn_led').uTintColor.value.set('#26D980');
    dome.roof.step(dt);
    const slide = dome.group.userData.slide as THREE.Object3D;
    slide.rotation.y = Math.PI * (1 - clamp01(dome.roof.value) * 0.94);
    slide.scale.setScalar(1 - 0.05 * clamp01(dome.roof.value * 3));

    this.buttons.forEach((b, i) => {
      b.down.step(dt);
      b.icon.step(dt);
      const on = this.layer === i ? 1 : 0;
      b.group.position.y = WATER + Math.sin(this.t * 1.1 + b.bob) * 0.0035;
      b.group.rotation.z = Math.sin(this.t * 0.8 + b.bob) * 0.012 + this.motion.ax * 0.015;
      b.group.rotation.x = Math.sin(this.t * 0.93 + b.bob * 1.7) * 0.012 - this.motion.az * 0.015;
      b.cap.position.y = b.down.value - on * 0.012;
      b.cap.scale.set(1 - b.icon.value * 0.05, 1 + b.icon.value * 0.1, 1 - b.icon.value * 0.05);
      const u = b.glow.uniforms.uTint;
      u.value = dt ? toward(u.value, on, 9, dt) : on;
    });
    // the crane builds while it is wanted, and looks about otherwise
    const work = this.layer === 2 ? 1 : 0.25;
    this.jib.rotation.y = -0.5 + Math.sin(this.t * 0.42) * 0.75;
    this.hook.rotation.z = Math.sin(this.t * 2.1) * 0.07 * work - this.motion.ax * 0.03;
    this.hook.rotation.x = Math.cos(this.t * 1.7) * 0.05 * work;

    for (const r of this.risers) {
      for (const p of r.list) p.size.step(dt);
      r.mesh.visible = r.list.some((p) => p.size.value > 1e-3 || p.size.target > 0);
      if (!r.mesh.visible) continue;
      r.list.forEach((p, i) => {
        const turn = r.layer === 2 ? p.turn + this.t * p.spin : p.turn;
        r.mesh.setMatrixAt(i, M.compose(V.set(p.x, city.ground(p.x, p.z), p.z), Q.setFromAxisAngle(UP, turn), S.setScalar(Math.max(0, p.size.value))));
      });
      r.mesh.instanceMatrix.needsUpdate = true;
    }

    this.ride(dt);
    this.cross(dt);
    this.open(dt);
  }

  /** the card over its neighbourhood, turned to the viewer */
  private open(dt: number) {
    const { card, city } = this;
    card.size.step(dt);
    const k = Math.max(0, card.size.value);
    card.group.visible = card.post.visible = card.tile >= 0 && k > 0.01;
    if (!card.group.visible) return;
    if (card.bars < 1) {
      card.bars = Math.min(1, card.bars + dt * 1.5);
      this.print();
    }
    const t = city.tiles[card.tile];
    const big = this.ctx.compact() ? 1.75 : 1;
    const y = t.top + t.lift.value;
    const h = lerp(0.12, 0.24, clamp01((0.4 - t.z) / 0.9));
    const c = Math.cos(-this.motion.yaw), s = Math.sin(-this.motion.yaw);
    // kept over the platform, wherever its neighbourhood is
    const across = t.x * c - t.z * s;
    const room = this.ctx.compact() ? 0.36 : 0.86;
    const slide = THREE.MathUtils.clamp(across, -room, room) - across;
    card.post.position.set(t.x, y, t.z);
    card.post.scale.set(1, Math.max(1e-3, h * k), 1);
    card.group.position.set(t.x + slide * c, y + h * k, t.z - slide * s);
    card.group.rotation.set(-0.12, -this.motion.yaw, 0, 'YXZ');
    card.group.scale.setScalar(Math.max(1e-3, k * big));
  }

  /** reduced motion: straight to the end */
  private still() {
    this.city.tiles.forEach((t, i) => (t.next = this.aim(t, i)));
    this.city.settle();
    for (const r of this.risers)
      r.list.forEach((p, k) => {
        this.tasks.stop(`rise:${r.layer}:${k}`);
        p.size.snap(r.layer === this.layer ? 1 : 0);
      });
    this.city.towers.forEach((_, i) => this.tasks.has(`lamp:${i}`) && this.tasks.stop(`lamp:${i}`));
    if (this.tower.to) this.city.towers.forEach((b) => (b.to = 1));
    this.city.settle();
    this.tower.led = this.tower.to;
    this.dome.roof.snap(this.dome.roof.target);
    this.card.size.snap(this.card.size.target);
    this.tint.copy(this.tintTo);
    this.halt();
    this.pose(0);
  }

  /** put the streetcar where the ground under it is level, near where it is */
  private halt() {
    const { tram, city } = this;
    const at = tram.s;
    let best = Infinity;
    for (let s = 0.088; s < tram.way.length - 0.088; s += 0.02) {
      const y = [0.078, 0, -0.078].map((d) => city.ground(tram.way.to(s + d, AT).x, AT.z, true));
      const cost = (Math.max(...y) - Math.min(...y)) * 12 + Math.abs(s - at);
      if (cost < best) [best, tram.s] = [cost, s];
    }
  }

  assemble(k: number) {
    super.assemble(k);
    for (const o of this.plain) if (k < 0.96) o.visible = false;
    this.city.root.traverse((o) => {
      if (o.name.endsWith(':hull')) o.visible = k > 0.96;
    });
  }

  shadows(pen: ShadowPen) {
    pen(0, 0, 1.2, 1.2, 0, 0.55, 0);
  }

  dispose() {
    super.dispose();
    this.city.dispose();
    for (const p of this.prints) p.texture.dispose();
    for (const o of this.plain)
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
  }
}
