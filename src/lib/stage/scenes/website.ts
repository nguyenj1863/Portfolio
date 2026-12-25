import * as THREE from 'three';
import { Kit, PAINTS, Sculpture, TONE, toward } from './kit';
import { dotMesh, type DotSpec, type Dotted } from '../stipple/dotted';
import { addOutlineNormals, createHullMaterial, createSolidMaterial } from '../stipple/materials';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createWire, edgesOf, type WireOpts } from '../stipple/wire';
import { Spring } from '../../motion/spring';
import { clamp01, lerp, smooth } from './motion';
import type { View } from '../camera';
import type { Post } from '../physics';
import type { EnterMode, Hand, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * This website: one drawing, taken apart.
 *
 * From the front it is a framed picture of the homepage's iced matcha. It
 * isn't one: every layer a browser draws it with stands in a frame of its own,
 * one behind the other, each as much larger as it is further away, so that for
 * the visitor's eye they fall into one. Turn the sculpture, or let it swing
 * round by itself, and the drawing comes apart.
 *
 * The frames slide on rods that run toward the eye, and can be pushed along
 * them. A click takes a layer out of the picture or puts it back; the lamp on
 * the last frame is the light of the whole stage.
 */

type Id = 'camera' | 'touch' | 'mesh' | 'ink' | 'dots' | 'light';
/** shows this much of a picture, 0..1 */
type Draw = (k: number) => void;

interface Layer {
  id: Id;
  name: string;
  group: THREE.Group;
  draw: Draw;
  /** how much of its picture is there */
  k: number;
  /** what the visitor wants with it; null: up to the scene */
  want: boolean | null;
  /** where it is on the rods (m toward the viewer), how fast it goes, and where it belongs */
  z: number;
  v: number;
  home: number;
  /** the first and the last frame carry the rods */
  fixed: boolean;
  hit: THREE.Mesh;
  frame: THREE.ShaderMaterial;
  glow: Spring;
  tab: Print;
  label: THREE.Mesh;
}

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const N = new THREE.Vector3();
const EYE = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/** half the length of the rods */
const LONG = 1.14;
/** how far it swings round to be seen from the side (rad) */
const OPEN = -1.33;
/** the least there may be between two frames */
const GAP = 0.085;
const LAYERS: { id: Id; name: string; home: number }[] = [
  { id: 'camera', name: 'Camera', home: LONG },
  { id: 'touch', name: 'Touch', home: 0.88 },
  { id: 'mesh', name: 'Mesh', home: 0.41 },
  { id: 'ink', name: 'Ink', home: -0.08 },
  { id: 'dots', name: 'Dots', home: -0.6 },
  { id: 'light', name: 'Light', home: -LONG },
];
const FRAME: [string, string] = ['#C9CEC9', '#E3E7E2'];
/** the light: where it comes from with the lamp at the left and at the right end of its frame (rad) */
const FROM_LEFT = -1.205;
const FROM_RIGHT = 1.205;

const wrap = (a: number) => a - Math.round(a / TAU) * TAU;

export async function createWebsite(ctx: SceneContext): Promise<StageScene> {
  const s = new Website(ctx);
  await s.build();
  return s;
}

class Website extends Sculpture {
  readonly origin = new THREE.Vector3(0, 0.95, 0);
  readonly posts: Post[] = [
    { x: 0, z: 0.75, r: 0.34, y0: 0, y1: 1.3 },
    { x: 0, z: 0, r: 0.4, y0: 0, y1: 1.2 },
    { x: 0, z: -0.75, r: 0.44, y0: 0, y1: 1.2 },
  ];

  private fonts!: Fonts;
  private readonly bench = new THREE.Group();
  private readonly layers: Layer[] = [];
  private readonly rods: { mesh: THREE.Mesh; x: number; y: number }[] = [];
  private readonly legs: THREE.Mesh[] = [];
  /** things made here rather than by the kit */
  private readonly made: (THREE.Material | THREE.BufferGeometry | THREE.Texture)[] = [];
  private readonly solid: THREE.ShaderMaterial[] = [];
  private rod = { x: 0.36, low: 0.39, high: 1.47 };

  /** the eye the layers line up for (turntable frame), and whether it has been looked for yet */
  private readonly eye = new THREE.Vector3(0, 2, 6);
  private seen = false;

  /** it swings apart (true) or into line; how far it has swung round, and whether the visitor sees it from the side */
  private apart = false;
  private readonly swing = new Spring(0, { frequency: 0.52, damping: 0.86 });
  private side = false;
  /** the visitor is lining it up by hand: for how long it has been nearly there, and whether it has clicked into place */
  private nearly = 0;
  private locked = false;
  /** they let go of it like that, so it turns along until the turntable is back at the front */
  private follow = false;
  /** how closely it keeps to the visitor's line of sight once it has clicked into place (1/s) */
  private grip = 0;
  private pushed: { layer: Layer; to: number } | null = null;

  /** the lamp: where on its frame (-1..1), and whether it is on */
  private lamp!: THREE.Mesh;
  private bulb!: THREE.ShaderMaterial;
  private readonly slide = new Spring(-1, { frequency: 2.6, damping: 0.8 });
  private lit = true;
  private lamped = false;

  private hovered: Id | null = null;
  private readonly bones = { mesh: 0, box: 0, until: 0, which: null as Id | null };

  private busy = 0;
  private wait = 0;
  private show = 0;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.5, el: 12.5 } : { top: 1.7, el: 12 };
  }

  private layer(id: Id) {
    return this.layers.find((l) => l.id === id)!;
  }

  async build() {
    const [kit, fonts] = await Promise.all([
      Kit.load(this.ctx, 'website', { base: { depth: 0.4 }, scale: { hull: 0 }, finder: { hull: 0 }, leg: { hull: 0.8 * this.pen }, foot: { hull: 0.8 * this.pen } }),
      printFonts(),
    ]);
    this.fonts = fonts;
    this.use(kit);
    const { rod } = kit.get('frame').userData as { rod: [number, number, number] };
    this.rod = { x: rod[0], low: rod[1], high: rod[2] };
    for (const n of ['g_wall', 'g_rim', 'g_milk', 'g_tea', 'g_top', 'g_ice', 'g_straw', 'g_bend', 'm_glass', 'm_flat', 'i_ice', 't_glass', 'frame', 'label', 'leg', 'hit_layer']) kit.get(n).visible = false;
    kit.root.add(this.bench);
    for (const n of ['base', 'scale', 'foot']) this.bench.add(kit.get(n));
    for (const l of LAYERS) await this.frame(l);
    this.structure();
    this.handles();
    this.offer();
    this.pose(0);
  }

  // -------------------------------------------------------------------------
  // putting it together
  // -------------------------------------------------------------------------

  private own<T extends THREE.Material | THREE.BufferGeometry | THREE.Texture>(x: T) {
    this.made.push(x);
    return x;
  }

  /** lines are finer where the picture is small */
  private get pen() {
    return this.ctx.compact() ? 0.66 : 1;
  }

  private async frame({ id, name, home }: (typeof LAYERS)[number]) {
    const { kit } = this;
    const group = new THREE.Group();
    group.name = `layer:${id}`;
    const from = kit.get('frame');
    const frame = this.own(createSolidMaterial({ face: FRAME, side: FRAME, baked: true, paints: PAINTS, depth: 0.35, spec: 0.2, poked: true }));
    frame.uniforms.uTintColor.value.set('#26D980');
    this.solid.push(frame);
    const bars = new THREE.Mesh(from.geometry, frame);
    addOutlineNormals(from.geometry);
    bars.add(new THREE.Mesh(from.geometry, this.own(createHullMaterial(0.8 * this.pen))));
    bars.children[0].name = `frame_${id}:hull`;
    group.add(bars);

    const [w, h] = kit.get('label').userData.size as [number, number];
    const tab = createPrint(w * 1000, h * 1000, 1.6);
    const paper = this.own(createPicture(tab.texture, { lit: 0.35 }));
    this.solid.push(paper);
    const label = new THREE.Mesh(kit.get('label').geometry, paper);
    label.position.copy(kit.get('label').position);
    // the first one points the other way, out of the next one's face; the last one leaves the lamp its rail
    if (id === 'camera') label.position.z = w - 0.012;
    if (id === 'light') label.position.z = -0.022;
    group.add(label);
    label.name = `label_${id}`;

    const hit = new THREE.Mesh(kit.get('hit_layer').geometry, UNSEEN);
    hit.name = `hit_${id}`;
    group.add(hit);
    this.bench.add(group);
    const draw = await this.pictures[id](group);
    const l: Layer = { id, name, group, draw, k: 0, want: null, z: home, v: 0, home, fixed: Math.abs(home) >= LONG, hit, frame, glow: new Spring(0, { frequency: 3, damping: 1 }), tab, label };
    this.layers.push(l);
    this.print(l);
  }

  /** what is in each frame */
  private readonly pictures: Record<Id, (group: THREE.Group) => Draw | Promise<Draw>> = {
    camera: (g) => this.finder(g),
    touch: (g) => this.cage(g),
    mesh: (g) => this.wires(g),
    ink: (g) => this.contour(g),
    dots: (g) => this.stipple(g),
    light: (g) => this.body(g),
  }

  /** the glass (or a part of it) as a picture of one kind, standing in a frame */
  private stand(group: THREE.Group, o: THREE.Object3D) {
    o.position.y += this.kit.get('frame').userData.stand as number;
    group.add(o);
    return o;
  }

  private lines(group: THREE.Group, name: string, o: WireOpts & { edges?: 'quads' | 'faces' }) {
    const w = createWire(edgesOf(this.kit.get(name).geometry, o.as === 'contour' ? 'all' : o.edges), { ...o, width: (o.width ?? 1) * this.pen });
    this.own(w.geometry);
    this.own(w.material);
    this.stand(group, w);
    return w;
  }

  /** the viewfinder: what is in the picture */
  private finder(group: THREE.Group): Draw {
    const f = this.kit.get('finder');
    group.add(f);
    return (k: number) => {
      f.visible = k > 0.02;
      (f.material as THREE.ShaderMaterial).uniforms.uAppear.value = k;
    };
  }

  /** the shape that stands in for the glass when something is clicked */
  private cage(group: THREE.Group): Draw {
    const cage = this.lines(group, 't_glass', { as: 'all', width: 1.4, edges: 'faces', color: ['#26D980', '#12A364'] });
    const veil = this.own(new THREE.MeshBasicMaterial({ color: '#26D980', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    const skin = new THREE.Mesh(this.kit.get('t_glass').geometry, veil);
    skin.renderOrder = 1;
    this.stand(group, skin);
    return (k: number) => {
      cage.material.uniforms.uAppear.value = k;
      cage.visible = skin.visible = k > 0.005;
      veil.opacity = 0.1 * smooth(clamp01(k * 2 - 1));
    };
  }

  private wires(group: THREE.Group): Draw {
    const list = [this.lines(group, 'm_glass', { as: 'mesh', width: 1 }), this.lines(group, 'm_flat', { as: 'mesh', width: 1, edges: 'faces' })];
    return (k: number) => {
      for (const w of list) {
        w.material.uniforms.uAppear.value = k;
        w.visible = k > 0.005;
      }
    };
  }

  private contour(group: THREE.Group): Draw {
    const list = [
      this.lines(group, 'g_wall', { as: 'contour', width: 1.7, through: true }),
      this.lines(group, 'g_top', { as: 'contour', width: 1.3, through: true }),
      this.lines(group, 'g_tea', { as: 'contour', width: 1.2 }),
      this.lines(group, 'g_milk', { as: 'contour', width: 1.1 }),
      this.lines(group, 'i_ice', { as: 'mesh', width: 1.4, edges: 'faces' }),
      this.lines(group, 'g_straw', { as: 'contour', width: 1.5 }),
    ];
    // the pen leaves out what is behind the ice and the straw. Drawn after the layers further back, so these stay whole
    const cover = this.own(new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }));
    const covers = ['i_ice', 'g_straw'].map((n) => {
      const m = new THREE.Mesh(this.kit.get(n).geometry, cover);
      m.renderOrder = 2;
      this.stand(group, m);
      return m;
    });
    return (k: number) => {
      for (const w of list) {
        w.material.uniforms.uAppear.value = k;
        w.visible = k > 0.005;
      }
      for (const m of covers) m.visible = k > 0.5;
    };
  }

  private grain: Dotted[] = [];
  private async stipple(group: THREE.Group): Promise<Draw> {
    const looks: Record<string, Omit<DotSpec, 'spacing'> & { k?: number }> = {
      g_wall: { glass: true, haze: 0.02, k: 0.82 },
      g_rim: { albedo: 0.5, k: 0.6, size: 0.8 },
      g_milk: { albedo: 0.9, rim: 0.25, k: 0.82 },
      g_tea: { albedo: 0.42, rim: 0.3, matcha: true, k: 0.8, density: 1.2 },
      g_top: { albedo: 0.62, matcha: true, k: 0.8 },
      g_ice: { albedo: 1.1, rim: 0.4, k: 0.7, ao: 0.4 },
      g_straw: { albedo: 0.3, accent: 1, k: 0.6, density: 1.3 },
    };
    this.grain = await Promise.all(
      Object.entries(looks).map(async ([name, { k = 1, ...spec }]) => {
        const m = new THREE.Mesh(this.kit.get(name).geometry);
        m.name = `dots:${name}`;
        this.stand(group, m);
        return dotMesh(m, { ...spec, paper: false, hull: 0, spacing: this.ctx.spacing * k });
      }),
    );
    this.dots.push(...this.grain);
    return (k: number) => {
      for (const d of this.grain) {
        d.material.uniforms.uAppear.value = k;
        d.material.uniforms.uScatter.value = 0.16;
        d.points.visible = k > 0.005;
      }
    };
  }

  private body(group: THREE.Group): Draw {
    const skin = (name: string, tone: [string, string], o: { depth?: number; spec?: number; far?: boolean } = {}) => {
      const m = this.own(createSolidMaterial({ face: tone, side: tone, baked: true, depth: o.depth ?? 0.62, spec: o.spec ?? 0.05, twoSided: o.far, poked: true }));
      // of the glass only the far wall: whatever is in it stands in front of that
      if (o.far) m.side = THREE.BackSide;
      this.stand(group, new THREE.Mesh(this.kit.get(name).geometry, m));
      return m;
    };
    const list = [
      skin('g_wall', ['#BFC6C0', '#EEF2EC'], { far: true, depth: 0.12 }),
      skin('g_rim', ['#DfE4DE', '#FFFFFF'], { spec: 0.4 }),
      skin('g_milk', ['#E9E7DE', '#FBFAF3'], { depth: 0.5 }),
      skin('g_tea', ['#91C96A', '#93CC6B'], { depth: 0.66, spec: 0.1 }),
      skin('g_top', ['#A5D684', '#A9D888'], { depth: 0.3 }),
      skin('g_ice', ['#F2F4F0', '#FFFFFF'], { depth: 0.7, spec: 0.5 }),
      skin('g_straw', TONE.green as [string, string], { depth: 0.7, spec: 0.3 }),
      skin('g_bend', TONE.green as [string, string], { depth: 0.7, spec: 0.3 }),
    ];
    return (k: number) => {
      for (const m of list) m.uniforms.uAppear.value = k;
      group.children.forEach((c) => {
        if (list.includes((c as THREE.Mesh).material as THREE.ShaderMaterial)) c.visible = k > 0.005;
      });
    };
  }

  private structure() {
    const { kit, bench } = this;
    const g = this.own(new THREE.CylinderGeometry(0.0055, 0.0055, 1, 12).translate(0, 0.5, 0));
    const steel = this.own(createSolidMaterial({ face: TONE.steel as [string, string], side: TONE.steel as [string, string], spec: 0.35, poked: true }));
    this.solid.push(steel);
    addOutlineNormals(g);
    const line = this.own(createHullMaterial(0.7 * this.pen));
    for (const x of [-1, 1])
      for (const y of [this.rod.low, this.rod.high]) {
        const mesh = new THREE.Mesh(g, steel);
        mesh.add(new THREE.Mesh(g, line));
        mesh.children[0].name = 'rod:hull';
        bench.add(mesh);
        this.rods.push({ mesh, x: x * this.rod.x, y });
      }
    for (let i = 0; i < 2; i++) {
      const leg = kit.get('leg').clone();
      leg.visible = true;
      leg.name = `leg_${i}`;
      bench.add(leg);
      this.legs.push(leg);
    }
    // the lamp belongs to the last frame
    this.lamp = kit.get('lamp');
    this.layer('light').group.add(this.lamp);
    this.bulb = createSolidMaterial({ face: ['#6A716C', '#8D9590'], side: ['#6A716C', '#8D9590'], spec: 0.2 });
    this.bulb.uniforms.uTintColor.value.set('#5BE3A2');
    kit.get('bulb').material = kit.own(this.bulb);
  }

  private print(l: Layer) {
    const { fonts } = this;
    const on = this.shown(l);
    l.tab.draw((g, w, h) => {
      g.fillStyle = on ? '#FBFBF8' : '#E4E7E2';
      g.fillRect(0, 0, w, h);
      g.lineWidth = 7;
      g.strokeStyle = '#141815';
      g.strokeRect(3.5, 3.5, w - 7, h - 7);
      g.beginPath();
      g.arc(36, h / 2, 11, 0, TAU);
      g.fillStyle = '#12A364';
      g.lineWidth = 5;
      g.strokeStyle = on ? '#12A364' : '#8A918C';
      if (on) g.fill();
      g.stroke();
      g.fillStyle = on ? '#141815' : '#6B736E';
      g.font = fonts.sans(780, 50);
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillText(l.name, 60, h / 2 + 3);
    });
  }

  // -------------------------------------------------------------------------
  // the pointer
  // -------------------------------------------------------------------------

  private handles() {
    for (const l of this.layers)
      this.parts.push({
        meshes: [l.hit],
        hint: () => (!this.side ? 'Take it apart' : l.id === 'camera' ? 'Line it up' : this.shown(l) ? `Take out: ${l.name}` : `Put back: ${l.name}`),
        click: () => {
          if (!this.side) this.open(true, true);
          else if (l.id === 'camera') this.open(false, true);
          else this.toggle(l);
        },
        hover: (on) => {
          this.hovered = on ? l.id : this.hovered === l.id ? null : this.hovered;
        },
        grab: (h) => this.push(l, h),
        liftable: true,
      });
    this.parts.push({
      meshes: [this.kit.get('hit_lamp')],
      hint: () => (this.lit ? 'Move the light' : 'Light'),
      click: () => this.switch(),
      grab: (h) => this.pull(h),
      liftable: true,
    });
  }

  /** how far the rods are turned from the visitor's line of sight (rad) */
  private get turned() {
    return wrap(this.motion.yaw + this.swing.value);
  }

  /** a direction of the bench as the hand sees it: along the plane that faces the viewer */
  private seenAlong(h: Hand, along: THREE.Vector3) {
    this.art.worldToLocal(N.copy(this.ctx.camera.position)).sub(h.at).normalize();
    const u = along.applyAxisAngle(UP, this.swing.value);
    u.addScaledVector(N, -u.dot(N));
    const l = u.lengthSq();
    return l > 0.09 ? { at: h.at.clone(), u: u.clone().divideScalar(l) } : null;
  }

  private push(l: Layer, h: Hand) {
    if (l.fixed) return null;
    const s = this.seenAlong(h, U.set(0, 0, 1));
    if (!s) return null;
    this.busy = 14;
    const z0 = l.z;
    // it can go as far as there is room for the frames between it and the ends
    const i = this.layers.indexOf(l);
    const far = -LONG + GAP * (this.layers.length - 1 - i);
    const near = LONG - GAP * i;
    const to = (q: Hand) => THREE.MathUtils.clamp(z0 + V.copy(q.at).sub(s.at).dot(s.u), far, near);
    this.pushed = { layer: l, to: z0 };
    this.tasks.stop('tidy');
    return {
      move: (q: Hand) => {
        if (this.pushed) this.pushed.to = to(q);
      },
      release: (q: Hand) => {
        this.pushed = null;
        l.v = THREE.MathUtils.clamp(q.v.dot(s.u), -3.4, 3.4);
      },
    };
  }

  private pull(h: Hand) {
    const s = this.seenAlong(h, U.set(1, 0, 0));
    if (!s) return null;
    this.busy = 14;
    const from = this.slide.value;
    this.lit = true;
    const move = (q: Hand) => {
      this.slide.target = THREE.MathUtils.clamp(from + V.copy(q.at).sub(s.at).dot(s.u) / 0.23, -1, 1);
    };
    return { move, release: move };
  }

  // -------------------------------------------------------------------------
  // what can be done
  // -------------------------------------------------------------------------

  private shown(l: Layer) {
    // the mesh and the touch area don't belong to the finished picture
    return l.want ?? (l.id === 'mesh' || l.id === 'touch' ? this.side : true);
  }

  private open(on: boolean, byHand = false) {
    if (byHand) this.busy = 13;
    this.follow = this.locked = false;
    this.apart = on;
    if (byHand)
      this.ctx.say(
        on
          ? 'The drawing swings round and comes apart into six frames: the camera’s viewfinder, the shape that is touched, the mesh, the ink, the dots, and the light and colour.'
          : 'The frames line up again into one picture of an iced matcha.',
      );
    if (this.reduced) this.still();
    this.offer();
  }

  private toggle(l: Layer) {
    this.busy = 14;
    l.want = !this.shown(l);
    l.v += (Math.random() < 0.5 ? -1 : 1) * 0.1;
    this.reveal(l.id);
    this.offer();
    this.ctx.say(`${l.name}: ${l.want ? 'back in the picture' : 'taken out of the picture'}.`);
    if (this.reduced) this.still();
  }

  /** the letters show what they are made of as well, for a while */
  private reveal(id: Id) {
    this.bones.which = id;
    this.bones.until = this.t + 3.2;
  }

  /** the plates and the list of things to do say what is so now */
  private offer() {
    for (const l of this.layers) this.print(l);
    const list = this.actions;
    list.length = 0;
    const flip = (id: Id, what: string) => {
      const l = this.layer(id);
      const on = this.shown(l);
      list.push({ id, label: `${on ? 'Take' : 'Put'} ${what} ${on ? 'out of' : 'back into'} the picture`, run: () => this.toggle(l) });
    };
    list.push({ id: 'apart', label: this.apart ? 'Line the layers up' : 'Take the drawing apart', run: () => this.open(!this.apart, true) });
    flip('mesh', 'the mesh');
    flip('ink', 'the ink');
    flip('dots', 'the dots');
    flip('light', 'the light and colour');
    flip('touch', 'the touch area');
    list.push({ id: 'lamp', label: this.lit ? 'Turn the lamp off' : 'Turn the lamp on', run: () => this.switch() });
    this.ctx.changed();
  }

  private switch() {
    this.busy = 14;
    this.lit = !this.lit;
    this.ctx.say(this.lit ? 'The lamp is on: the light falls from one side again.' : 'The lamp is off: everything on the stage goes flat.');
    this.offer();
    if (this.reduced) this.still();
  }

  tech(id: string | null) {
    if (!id) return;
    this.busy = 12;
    if (!this.apart) this.open(true);
    if (id === 'blender') this.reveal('mesh');
    else if (id === 'threejs') {
      for (const n of ['dots', 'light', 'ink'] as const) this.layer(n).k = 0;
    } else if (id === 'nextjs') this.open(false);
    else if (id === 'typescript') this.reveal('touch');
    if (this.reduced) this.still();
  }

  // -------------------------------------------------------------------------
  // a visit
  // -------------------------------------------------------------------------

  protected begin(mode: EnterMode) {
    this.busy = 0;
    this.show = 0;
    if (mode === 'still') {
      this.apart = true;
      this.still();
      return;
    }
    this.wait = mode === 'first' ? 1.5 : 2.6;
  }

  leave() {
    super.leave();
    this.apart = this.follow = this.locked = false;
    this.pushed = null;
    this.hovered = null;
    this.bones.which = null;
    this.lit = true;
    this.slide.target = -1;
    this.lamped = false;
    for (const l of this.layers) l.want = null;
    this.tidy();
    this.offer();
    this.ctx.xray(0, 0);
  }

  /** every frame back to where it belongs */
  private tidy() {
    const from = this.layers.map((l) => l.z);
    this.tasks.run('tidy', 0.9, (u) => this.layers.forEach((l, i) => {
      l.z = lerp(from[i], l.home, smooth(u));
      l.v = 0;
    }));
  }

  /** nobody is playing: it comes apart, the light goes over it, the frames run together, and it is a drawing again */
  private perform(dt: number) {
    if (this.busy > 0) {
      this.busy -= dt;
      if (this.busy <= 0) {
        this.wait = 1.2;
        this.show = this.apart ? 3 : 0;
      }
      return;
    }
    if (this.hovered && this.side) this.wait = Math.max(this.wait, 1.4);
    this.wait -= dt;
    if (this.wait > 0) return;
    const step = this.show++ % 6;
    if (step === 0) {
      for (const l of this.layers) l.want = null;
      this.open(true);
      this.wait = 3.6;
    } else if (step === 1) {
      this.lit = true;
      this.slide.target = 1;
      this.tasks.after('back', 2.6, () => (this.slide.target = -1));
      this.wait = 5.4;
    } else if (step === 2) {
      // a push at one end runs through all of them
      const l = this.layer('touch');
      l.v = -2.6;
      this.wait = 2.8;
    } else if (step === 3) {
      this.tidy();
      this.wait = 2.2;
    } else if (step === 4) {
      for (const l of this.layers) l.want = null;
      this.open(false);
      this.wait = 6;
    } else this.wait = 0.1;
  }

  protected tick(dt: number, _: Motion) {
    if (this.here && !this.reduced && dt) this.perform(dt);
    this.pose(dt);
  }

  // -------------------------------------------------------------------------
  // where everything is
  // -------------------------------------------------------------------------

  /** the eye the layers line up for: it follows the visitor's, a little late, so a moving pointer pulls them apart for a moment */
  private look(dt: number) {
    const { camera } = this.ctx;
    EYE.copy(camera.position).divideScalar(this.art.parent?.scale.x ?? 1);
    if (EYE.z < 2) return;
    if (!this.seen || this.motion.near < 0.97 || this.reduced) {
      this.eye.copy(EYE);
      this.seen = true;
    } else if (this.follow || this.locked) this.eye.lerp(EYE, 1 - Math.exp(-dt * 7));
    else if (Math.abs(this.motion.yaw) < 0.02 && Math.abs(this.motion.tip) < 0.2) this.eye.lerp(EYE, 1 - Math.exp(-dt * 2.2));
  }

  /** frames on their rods: they push each other, and stop at the ends */
  private run(dt: number) {
    const list = this.layers;
    const n = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / n;
    const held = this.pushed;
    for (let k = 0; k < n && h > 0; k++) {
      for (const l of list) {
        if (l.fixed) continue;
        if (held?.layer === l) l.v = THREE.MathUtils.clamp((held.to - l.z) * 26, -5, 5);
        else {
          l.v *= Math.exp(-h * 1.5);
          l.v -= Math.sign(l.v) * Math.min(Math.abs(l.v), h * 0.5);
        }
        l.z += l.v * h;
      }
      for (let pass = 0; pass < 3; pass++)
        for (let i = 0; i + 1 < list.length; i++) {
          const a = list[i], b = list[i + 1];
          const over = GAP - (a.z - b.z);
          if (over <= 0) continue;
          const wa = a.fixed || held?.layer === a ? 0 : 1;
          const wb = b.fixed || held?.layer === b ? 0 : 1;
          if (!(wa + wb)) continue;
          a.z += (over * wa) / (wa + wb);
          b.z -= (over * wb) / (wa + wb);
          const rel = a.v - b.v;
          if (rel >= 0) continue;
          const j = (-rel * 1.45) / (wa + wb);
          a.v += j * wa;
          b.v -= j * wb;
          if (rel < -0.5) {
            a.glow.kick(1.4);
            b.glow.kick(1.4);
          }
        }
    }
  }

  /** how far it is swung round: by itself, or by the visitor who turns it until the layers fall into place */
  private lineUp(dt: number) {
    const { yaw, held } = this.motion;
    const { swing } = this;
    const off = Math.abs(wrap(yaw + OPEN));
    if (this.follow && (held || Math.abs(wrap(yaw)) < 0.01)) this.follow = false;
    if (this.apart && this.here && !this.reduced && Math.abs(yaw) > 0.4) {
      this.nearly = held && off < 0.13 ? this.nearly + dt : 0;
      if (!this.locked && this.nearly > 0.09) {
        this.locked = true;
        this.grip = 14;
        this.busy = 9;
        for (const l of this.layers) l.glow.kick(9);
        this.ctx.say('The frames line up into one picture.');
      } else if (this.locked && held && off > 0.32) this.locked = false;
      if (this.locked && !held) {
        this.open(false);
        this.follow = true;
        this.busy = 9;
      }
    } else this.locked = false;
    if (this.follow || this.locked) {
      // the last bit it goes by itself
      if (this.follow) this.grip += dt * 400;
      swing.snap(toward(swing.value, swing.value + wrap(-yaw - swing.value), this.grip, dt));
      return;
    }
    // back the short way, whichever side it is on
    swing.target = this.apart ? OPEN : 0;
    if (swing.value - swing.target > Math.PI) swing.snap(swing.value - TAU);
    if (swing.target - swing.value > Math.PI) swing.snap(swing.value + TAU);
    swing.step(dt);
  }

  private pose(dt: number) {
    const { eye, bench, motion } = this;
    this.look(dt);
    this.lineUp(dt);
    bench.rotation.y = this.swing.value;
    const aside = Math.abs(Math.sin(this.turned));
    if (this.side ? aside < 0.2 : aside > 0.3) {
      this.side = !this.side;
      this.offer();
    }
    this.run(dt);

    // the plates come up out of the frames once there is something to tell apart
    const [, plate] = this.kit.get('label').userData.size as [number, number];
    const up = smooth(clamp01((Math.abs(Math.sin(this.turned)) - 0.12) / 0.4));
    for (const l of this.layers) {
      l.label.visible = up > 0.01;
      l.label.scale.y = Math.max(0.01, up);
      l.label.position.y = this.kit.get('label').position.y - (plate / 2) * (1 - up);
      const s = 1 - l.z / eye.z;
      l.group.position.set(eye.x * (1 - s), eye.y * (1 - s), l.z);
      l.group.scale.setScalar(s);
      const to = this.shown(l) ? 1 : 0;
      l.k = this.reduced || !dt ? (dt || this.reduced ? to : l.k) : to > l.k ? Math.min(to, l.k + dt / 0.8) : Math.max(to, l.k - dt / 0.5);
      l.draw(l.k * this.whole);
      l.glow.target = this.hovered === l.id && this.side ? 0.7 : 0;
      l.glow.step(dt || 0.016);
      l.frame.uniforms.uTint.value = clamp01(l.glow.value);
    }
    // the rods go where lines from the eye go
    const at = (x: number, y: number, z: number, out: THREE.Vector3) => {
      const s = 1 - z / eye.z;
      return out.set(eye.x + (x - eye.x) * s, eye.y + (y - eye.y) * s, z);
    };
    for (const r of this.rods) {
      at(r.x, r.y, -LONG - 0.03, U);
      at(r.x, r.y, LONG + 0.03, V);
      r.mesh.position.copy(U);
      V.sub(U);
      r.mesh.scale.set(1, V.length(), 1);
      r.mesh.quaternion.setFromUnitVectors(UP, V.normalize());
    }
    const top = this.kit.get('base').userData.top as number;
    this.legs.forEach((leg, i) => {
      at((i ? 1 : -1) * this.rod.x, this.rod.low, LONG, V);
      leg.position.set(V.x, top, V.z);
      leg.scale.y = Math.max(0.01, V.y - top);
    });
    at(0, this.rod.low, -LONG, V);
    this.kit.get('foot').position.set(V.x, Math.max(top + 0.014, V.y - 0.022), V.z);

    // the lamp, and the light of the stage
    this.slide.step(dt);
    this.lamp.position.x = this.slide.value * 0.23;
    const on = this.lit ? 1 : 0;
    const b = this.bulb.uniforms.uTint;
    b.value = dt ? toward(b.value, on, 14, dt) : on;
    if (this.here) {
      const usual = this.lit && this.slide.value < -0.97 && this.slide.target === -1;
      if (!usual || this.lamped) this.ctx.light(usual ? null : lerp(FROM_LEFT, FROM_RIGHT, (this.slide.value + 1) / 2), this.lit ? 1 : 0);
      this.lamped = !usual;
      // the real letters have a mesh and a box too
      const still = Math.abs(motion.yawV) < 0.3 && !motion.held;
      const which = this.hovered && this.side && still ? this.hovered : this.t < this.bones.until ? this.bones.which : null;
      const { bones } = this;
      const m = which === 'mesh' ? 1 : 0, x = which === 'touch' ? 1 : 0;
      if (bones.mesh !== m || bones.box !== x) {
        const step = this.reduced ? 1 : (dt || 0.016) / 0.55;
        bones.mesh += THREE.MathUtils.clamp(m - bones.mesh, -step, step);
        bones.box += THREE.MathUtils.clamp(x - bones.box, -step, step);
        this.ctx.xray(bones.mesh, bones.box);
      }
    }
  }

  /** reduced motion: straight to where it ends */
  private still() {
    this.swing.snap(this.apart ? OPEN : 0);
    this.slide.snap(this.slide.target);
    for (const l of this.layers) {
      l.z = l.home;
      l.v = 0;
      l.k = this.shown(l) ? 1 : 0;
    }
    this.pose(0);
  }

  /** how much of all of it is there */
  private whole = 1;
  assemble(k: number) {
    this.whole = k;
    super.assemble(k);
    for (const m of this.solid) if (m.uniforms.uAppear) m.uniforms.uAppear.value = k;
    for (const l of this.layers) l.draw(l.k * k);
  }

  shadows(pen: ShadowPen) {
    pen(0, 0, 0.4, 1.14, this.swing.value, 0.6, 1);
  }

  dispose() {
    super.dispose();
    for (const x of this.made) x.dispose();
    for (const l of this.layers) l.tab.texture.dispose();
    for (const d of this.grain) {
      d.points.geometry.dispose();
      d.material.dispose();
    }
  }
}
