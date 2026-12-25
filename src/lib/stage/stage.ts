import * as THREE from 'three';
import { Engine } from './engine';
import { Room, ROOM } from './room';
import { SHARED } from './shared';
import { ENV } from './palette';
import { PIVOT, VIEW, VIEW_COMPACT, blendViews, type Frame, type View } from './camera';
import { COMPACT, Platform, WIDE, disposePlatforms, type PlatformSize } from './platform';
import { Word, type GlyphSet, type Letter } from './letters';
import { titleOf, type Cut } from './titles.ts';
import { setGrain } from './stipple/ink';
import { Rail } from './rail.ts';
import { Labels, type LabelSpot } from './labels';
import { Turn } from './turn';
import { Pointer, rayAt, shown, type Grab, type PointerState, type Target } from './pointer';
import { FRONT_X, FRONT_Y, type Drive } from './drive.ts';
import { loadGlyphs } from './assets';
import { start as startWorkers } from './stipple/pool';
import { SCENE_LOADERS, emptyScene } from './scenes';
import type { Action, EnterMode, Hand, Motion, Part, SceneContext, StageScene } from './scenes/types';
import { clamp01, easeOut, smooth } from './scenes/motion';
import { onTick } from '../motion/ticker';
import type { SceneKey, Theme } from '@/content/stops';
import type { TechId } from '@/content/tech';

/**
 * The stage: one canvas for the whole site, holding a row of platforms the
 * visitor travels along. Each platform (a cell) carries a sculpture on its
 * turntable, a title of solid letters along its front, and a few nameplates
 * of technologies that float round it.
 *
 * Where the visitor is comes from the drive (drive.ts), which the page moves.
 * Everything here follows it frame by frame: the platforms come in from the
 * side on a long curve, rolling as if they stood on one great carousel, and
 * go out the other way. A partial pull on the wheel moves them partly; a long
 * journey passes everything on the way. Entries that share a stop stand above
 * one another: the next one rises out of the floor as this one leaves upward.
 *
 * With reduced motion nothing travels: the picture fades out, changes while
 * nothing shows, and fades back in.
 */

export interface StageEntry {
  id: string;
  /** 'empty': a bare platform with its title, for the letters' test page (app/lab) */
  scene: SceneKey | 'empty';
  word: string;
  tech: readonly TechId[];
  spots?: readonly LabelSpot[];
}

export interface StageStop {
  theme: Theme;
  entries: StageEntry[];
}

export interface StageOptions {
  drive: Drive;
  stops: StageStop[];
  reduced: boolean;
  /** play the opening first (homepage entries only) */
  intro: boolean;
  /** when the browser called back (ms) while there was nothing to draw: its own pace, which no resolution beats (pace.ts) */
  beats?: readonly number[];
  /** the opening is over; navigation may begin */
  onIntroDone?: () => void;
  /** it can't draw on this device after all; the page has to do without */
  onBroken?: () => void;
  /** a scene could not be built: the page should show its still instead */
  onSceneError?: (entry: string) => void;
  /** a finger or a sideways wheel wants to turn the page */
  page: { start(): void; move(dy: number): void; end(dy: number, v: number): void };
  /** letters lie about where the visitor has left them, or all of them are home again */
  onStray?: (stray: boolean) => void;
  /** something happened that a visitor who can't see the stage should hear */
  onSay?: (text: string) => void;
  /** what can be done with the current artwork changed */
  onActions?: () => void;
}

const DEG = Math.PI / 180;
/** how far a platform turns on the way to the next stop, and how far back its curve goes */
const ROLL = 0.95;
const DEPTH = 1.15;
/** from one entry's platform to the next one under it, where they share a stop (m) */
const STOREY = 2.45;
/** a narrow screen: from the artwork to the labels above it (what stands further back looks higher up), and how high they reach until they are there to be measured (m) */
const LABELS_GAP = 0.13;
const LABELS_TOP = 1.7;
/** seconds a scene takes to gather when it arrives after the visitor did */
const GATHER = 0.7;
/**
 * The opening (s): the stage fades up, the scene plays its own part, the title
 * stands up and everything is at rest. Nothing slides and the camera holds
 * still: a picture that moves as a whole looks like a page that scrolls.
 */
const OPEN = { light: 0.35, letters: 1.5, apart: 0.024, done: 2.4 };
/** it waits this long for what it is made of (s), and then begins without */
const HOLD = 3.5;
/** reduced motion: seconds to fade out and in (the words' fades in globals.css match), and to wait in between */
const FADE_OUT = 0.14;
const FADE_IN = 0.22;
const FADE_WAIT = 0.4;
const FADE_WAIT_FIRST = 1.5;
/** what a waiting scene hands to the graphics card per frame: bytes of its shapes, or pictures for this long (ms) */
const WARM_BYTES = 1.6e6;
const WARM_MS = 2;

/** this many frames in a row that could not be drawn, and the stage gives up */
const BROKEN = 30;
/** px of the pointer's way between two looks at what lies under it: no letter is narrower */
const STRIDE = 7;

/** a drag that takes hold of nothing */
const STILL: Grab = { move() {}, release() {} };

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const N = new THREE.Vector3();
const PLANE = new THREE.Plane();
const LOCAL = new THREE.Ray();
const INV = new THREE.Matrix4();
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
const PRINT = { x: 0, z: 0, yaw: 0, w: 0, high: 0, floor: false };

const paced = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/** nothing below this has its matrices worked out while it can't be seen; three.js does that in every frame */
const restful = (o: THREE.Object3D) => {
  const all = o.updateMatrixWorld;
  o.updateMatrixWorld = (force) => {
    if (o.visible) all.call(o, force);
  };
};

/** the pictures a material shows */
const mapsOf = (m: THREE.Material | THREE.Material[]) =>
  (Array.isArray(m) ? m : [m]).flatMap((one) => Object.values((one as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u.value as THREE.Texture)).filter((t) => t?.isTexture && t.image && !t.isRenderTargetTexture);

class Cell {
  readonly root = new THREE.Group();
  /** what turns with the sculpture */
  readonly table = new THREE.Group();
  readonly platform: Platform;
  readonly turn = new Turn();
  /** stands in for the sculpture under the pointer */
  readonly hull: THREE.Mesh;
  word: Word | null = null;
  scene: StageScene | null = null;
  labels: Labels | null = null;
  state: 'empty' | 'loading' | 'ready' | 'failed' = 'empty';
  /** how much of the scene is there */
  made = 0;
  /** the visitor is here */
  here = false;
  visits = 0;
  /** it was entered as a still because the visitor had paused */
  owed = false;
  /** how far letters may be taken along their rail, and up (m) */
  readonly limits = { left: -2.6, right: 2.6, top: 1.6 };
  /** how far away it is: along the row, and up or down among its stop's entries */
  d = 99;
  lift = 99;
  lod = 1;
  /** a narrow screen: how high it is with its labels above it */
  tall = LABELS_TOP;
  readonly view: View = { ...VIEW };
  readonly motion: Motion = { yaw: 0, yawV: 0, held: false, tip: 0, ax: 0, az: 0, near: 0 };

  constructor(
    readonly stop: number,
    readonly index: number,
    readonly entry: StageEntry,
    size: PlatformSize,
  ) {
    this.root.name = `cell:${entry.id}`;
    this.platform = new Platform(size);
    this.hull = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20), UNSEEN);
    this.root.add(this.platform.group, this.table, this.hull);
    this.root.visible = false;
    restful(this.root);
  }

  get far() {
    return Math.max(Math.abs(this.d), Math.abs(this.lift));
  }

  /** draw only a share of the dots while they rush past */
  detail(k: number) {
    if (k === this.lod || !this.scene) return;
    this.lod = k;
    for (const p of this.scene.dots) p.points.geometry.setDrawRange(0, k >= 1 ? Infinity : Math.ceil(p.count * k));
  }
}

/** free a scene, and any texture its materials still hold (no texture is shared between scenes) */
function release(scene: StageScene) {
  const textures = new Set<THREE.Texture>();
  for (const g of [scene.art, scene.ground])
    g?.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) textures.add(v as THREE.Texture);
        const u = (m as THREE.ShaderMaterial).uniforms;
        if (u) for (const k in u) if ((u[k].value as THREE.Texture | null)?.isTexture) textures.add(u[k].value);
      }
    });
  scene.dispose();
  for (const t of textures) t.dispose();
}

export class Stage {
  readonly engine: Engine;
  readonly room = new Room();
  readonly cells: Cell[] = [];
  private readonly stops: Cell[][] = [];
  private readonly drive: Drive;
  private readonly pointer: Pointer;
  private readonly glyphs = new Map<Cut, GlyphSet>();
  private glyphsFailed = false;
  private rail!: Rail;
  private compact = false;
  private reduced: boolean;
  private frame: Frame = { low: -0.8, high: 0.8, x: 0.2, reach: 0.72, centre: 0 };
  /** metres between two stops */
  private span = 6.5;
  private readonly view: View = { ...VIEW };
  private queue: Cell[] = [];
  private loading: Cell | null = null;
  private warming: { cell: Cell; items: { geo: THREE.BufferGeometry; mat: THREE.Material; points: boolean; bytes: number }[]; maps: THREE.Texture[] } | null = null;
  private readonly warmScene = new THREE.Scene();
  private readonly lag = new THREE.Vector3();
  private intro: { t: number; held: number; begun: boolean; stood: boolean } | null = null;
  private fade: { phase: 'out' | 'wait' | 'in'; alpha: number; waited: number; limit: number; then: (() => void) | null } | null = null;
  /** the letter in the visitor's hand */
  private carrying: Letter | null = null;
  /** where the pointer was when it was last asked what it touches (CSS px) */
  private last: { x: number; y: number } | null = null;
  /** the share of the window a panel covers from the right, and how far the picture has moved over for it (NDC) */
  private share = 0;
  private aside = 0;
  private veilReady: Promise<unknown> | null = null;
  private disposers: (() => void)[] = [];
  private alive = true;
  private started = 0;
  private lastFrame = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly opts: StageOptions,
  ) {
    this.drive = opts.drive;
    this.reduced = opts.reduced;
    this.engine = new Engine(canvas, undefined, opts.beats);
    this.engine.scene.add(this.room.mesh);
    this.engine.cam.parallax = opts.reduced ? 0 : 1;
    this.compact = this.isCompact();
    const size = this.compact ? COMPACT : WIDE;
    this.rail = new Rail(size.letters, size.radius);
    opts.stops.forEach((s, i) => {
      const cells = s.entries.map((e, k) => new Cell(i, k, e, size));
      this.stops.push(cells);
      this.cells.push(...cells);
      for (const c of cells) this.engine.scene.add(c.root);
    });
    this.layout();
    this.pointer = new Pointer(canvas, {
      // (while the opening plays there is nothing to take hold of, but a finger may still turn the page)
      find: (p) => (this.intro ? null : this.find(p)),
      turn: () => (this.intro ? STILL : this.turning()),
      page: opts.page,
    });
    if (opts.intro && !opts.reduced) {
      this.intro = { t: 0, held: 0, begun: false, stood: false };
      canvas.style.opacity = '0';
    } else if (opts.reduced) this.fade = { phase: 'wait', alpha: 0, waited: 0, limit: FADE_WAIT_FIRST, then: null };
    startWorkers();
    // the platform is up before its shaders are needed, and so are the first letters
    this.engine
      .precompile([this.current.root])
      .then((built) => built || !this.alive || this.opts.onBroken?.())
      .catch(() => {});
    this.fetchLetters();
    this.engine.add({ order: 0, update: (dt, _t, real) => this.update(dt, real) });
    let bad = 0;
    this.disposers.push(
      onTick((dt) => {
        try {
          this.engine.frame(dt);
          bad = 0;
        } catch (e) {
          if (process.env.NODE_ENV !== 'production' && !bad) console.error(e);
          // one frame that goes wrong is nothing, but a stage that can't draw any is no use
          if (++bad === BROKEN) this.opts.onBroken?.();
        }
      }, 100),
    );
    const onResize = () => this.layout();
    window.addEventListener('resize', onResize);
    this.disposers.push(() => window.removeEventListener('resize', onResize));
    this.enqueue();
  }

  /** the cell the visitor is at or heading for */
  get current(): Cell {
    const s = this.drive.row.at;
    return this.stops[s][this.drive.picks[s].at];
  }

  // -------------------------------------------------------------------------
  // what the page asks for
  // -------------------------------------------------------------------------

  /** the drive has a new destination: have it ready first */
  went() {
    this.engine.resting = false;
    if (this.intro) this.endIntro();
    this.pointer.cancel();
    this.enqueue();
    this.opts.onStray?.(false);
    this.opts.onActions?.();
  }

  /** reduced motion: fade out, let the page put everything where it belongs, fade in */
  cutTo(then: () => void) {
    this.engine.resting = false;
    this.fade = { phase: 'out', alpha: this.fade?.alpha ?? 1, waited: 0, limit: FADE_WAIT, then };
  }

  /**
   * A panel covers this share of the window, from the right: the picture moves
   * to the middle of what is left, slows down and stops. Then the stage
   * finishes what it is loading and rests.
   */
  makeRoom(share: number) {
    this.engine.resting = false;
    if (share === this.share) return;
    this.share = share;
    this.pointer.cancel();
    this.pointer.enabled = !share;
  }

  /** the opening is under way (and not stuck: a stage that has stopped drawing must not hold the page) */
  get introPlaying() {
    return !!this.intro?.begun && performance.now() - this.lastFrame < 400;
  }

  /** what can be done with the artwork in front, as plain controls */
  get actions(): Action[] {
    return this.current.scene?.actions ?? [];
  }

  /** the way the artwork is looked at (an entry's `choices`), and another one */
  get chosen(): string | undefined {
    return this.current.scene?.chosen;
  }
  choose(id: string) {
    this.current.scene?.choose?.(id);
  }

  /** turn the sculpture without a pointer: a push, in rad/s */
  spin(v: number) {
    this.current.turn.push(v);
  }

  /** put the letters that lie about back in their places */
  tidy() {
    this.current.word?.tidy();
  }

  setReduced(r: boolean) {
    if (r === this.reduced) return;
    if (this.intro) this.endIntro();
    this.reduced = r;
    this.engine.cam.parallax = r ? 0 : 1;
    this.fade = null;
    this.canvas.style.opacity = '';
    const c = this.current;
    if (c.here) this.enter(c);
  }

  /** stop and resume the scenes' own motion (WCAG 2.2.2); what the visitor moves still moves */
  setPaused(p: boolean) {
    if (this.engine.paused === p) return;
    this.engine.paused = p;
    if (p && this.intro) this.endIntro();
    const c = this.current;
    if (!p && c.here && c.owed) this.enter(c);
  }

  // -------------------------------------------------------------------------
  // layout
  // -------------------------------------------------------------------------

  private isCompact() {
    return innerWidth / Math.max(1, innerHeight) < 1.05;
  }

  /** the room the page leaves for the picture, and everything that follows from it */
  private layout() {
    this.engine.resting = false;
    const compact = this.isCompact();
    const changed = compact !== this.compact || !this.started;
    this.compact = compact;
    const size = compact ? COMPACT : WIDE;
    if (changed) this.rail = new Rail(size.letters, size.radius);
    this.engine.resize();
    const { w, h } = this.engine.size;
    const cs = getComputedStyle(document.documentElement);
    const px = (name: string, or: number) => parseFloat(cs.getPropertyValue(name)) || or;
    const top = px('--top-h', 60);
    const nav = px('--nav-h', 72);
    if (compact) {
      // the picture has the upper part of the screen, the words the rest
      const share = px('--stage-share', 0.47);
      this.frame = { high: 1 - (2 * (top + 2)) / h, low: 1 - 2 * share, x: 0, reach: 0.97, centre: 1 };
    } else {
      const x = THREE.MathUtils.clamp(0.31 - (w / h - 1.3) * 0.11, 0.21, 0.3);
      this.frame = { high: 1 - (2 * (top + 4)) / h, low: -1 + (2 * (nav + 8)) / h, x, reach: 1 - x - 0.035, centre: 0 };
    }
    const base = compact ? VIEW_COMPACT : VIEW;
    this.room.ceiling = compact ? ROOM.high : ROOM.ceil;
    const words = document.querySelector<HTMLElement>('.panel:not(.picker)');
    if (words) this.room.words(words.offsetLeft, h - words.offsetTop - words.offsetHeight, words.offsetLeft + words.offsetWidth, h - words.offsetTop);
    const cam = this.engine.cam;
    const { distance } = cam.solve(base, this.frame, size.radius, size.height);
    // the sculptures' dots are as large on every screen
    setGrain((2 * distance * Math.tan((base.fov * DEG) / 2)) / h / this.artScale);
    const half = (distance + DEPTH) * Math.tan((base.fov * DEG) / 2) * (w / h);
    this.span = half * (1 + Math.abs(this.frame.x)) + size.radius + 0.2;
    for (const c of this.cells) {
      if (changed) {
        c.platform.resize(size);
        c.word?.place(this.setting);
        c.table.scale.setScalar(this.artScale);
      }
      this.fence(c);
      Object.assign(c.view, this.framing(c));
      this.enclose(c);
      c.hull.scale.set(size.table * 0.9, c.view.top * 0.92, size.table * 0.9);
      c.hull.position.y = (c.view.top * 0.92) / 2;
    }
  }

  private get setting() {
    return { rail: this.rail, scale: this.compact ? COMPACT.letters.scale : 1 };
  }

  /** where on the window (NDC) a point of the row's own room is while its stop is in view: x, and y */
  private project(v: View, at: { x: number; y: number; z: number }) {
    const { w, h } = this.engine.size;
    const f = this.frame;
    const size = this.compact ? COMPACT : WIDE;
    const { distance, shift } = this.engine.cam.solve(v, f, size.radius, size.height);
    const tall = Math.tan((v.fov * DEG) / 2);
    const s = Math.sin(v.el * DEG);
    const k = Math.cos(v.el * DEG);
    const d = distance - (at.y - PIVOT) * s - at.z * k;
    return { x: at.x / (d * tall * (w / h)) + f.x, y: ((at.y - PIVOT) * k - at.z * s) / (d * tall) + shift, d };
  }

  /** letters can be carried as far as the words on one side, the window's edge on the other and the bar at the top */
  private enclose(c: Cell) {
    const { w, h } = this.engine.size;
    const v = this.framing(c);
    const words = document.querySelector<HTMLElement>('.panel:not(.picker)');
    const from = this.compact || !words ? 10 : words.offsetLeft + words.offsetWidth + 14;
    const left = (from / w) * 2 - 1;
    const right = 1 - 20 / w;
    const at = (s: number) => this.project(v, { ...this.rail.at(s), y: 0.15 }).x;
    c.limits.left = this.rail.find((s) => at(s) - left);
    c.limits.right = this.rail.find((s) => at(s) - right);
    // up to where a letter would pass under the bar
    const bar = this.frame.high - 8 / h;
    let top = 0.4;
    while (top < 3 && this.project(v, { x: 0, y: top + 0.05, z: this.rail.size.front }).y < bar) top += 0.05;
    c.limits.top = top;
    c.word?.fence(c.limits.left, c.limits.right, c.limits.top);
  }

  /**
   * A stop's labels stay between the words and the edge of the window, and
   * under the bar. On a narrow screen they stand above the artwork, and the
   * picture leaves room for them.
   */
  private fence(c: Cell) {
    if (!c.labels) return;
    const { w, h } = this.engine.size;
    const f = this.frame;
    const v = { ...(this.compact ? VIEW_COMPACT : VIEW), ...c.scene?.view?.(this.compact) };
    if (this.compact) {
      const half = Math.tan((v.fov * DEG) / 2) * (w / h);
      c.tall = LABELS_TOP;
      // their size depends on how far away the camera stands, and that on how high they reach
      for (let i = 0; i < 3; i++) {
        const { distance } = this.engine.cam.solve({ ...v, top: c.tall }, f, COMPACT.radius, COMPACT.height);
        const wide = 2 * half * (distance - (c.tall - PIVOT) * Math.sin(v.el * DEG));
        c.tall = c.labels.rows(wide * (1 - 36 / w), wide / w, v.top + LABELS_GAP);
      }
      return;
    }
    const { distance, shift } = this.engine.cam.solve(v, f, WIDE.radius, WIDE.height);
    const tall = Math.tan((v.fov * DEG) / 2);
    const wide = tall * (w / h);
    const s = Math.sin(v.el * DEG);
    const k = Math.cos(v.el * DEG);
    const words = document.querySelector<HTMLElement>('.panel:not(.picker)');
    const left = ((words ? words.offsetLeft + words.offsetWidth : w * 0.32) / w) * 2 - 1 + 40 / w;
    const right = 1 - 48 / w;
    const px = (2 * tall * (distance - 0.3 * s)) / h;
    c.labels.fence(px, h, (at, hw, hh) => {
      const d = distance - (at.y - PIVOT) * s - at.z * k;
      const lo = (left - f.x) * d * wide + hw;
      const hi = (right - f.x) * d * wide - hw;
      at.x = lo > hi ? (lo + hi) / 2 : THREE.MathUtils.clamp(at.x, lo, hi);
      const top = ((f.high - shift) * d * tall + at.z * s) / k + PIVOT - hh;
      at.y = Math.min(at.y, top);
    });
  }

  /** how a stop is framed */
  private framing(c: Cell): View {
    const base = this.compact ? VIEW_COMPACT : VIEW;
    const view = { ...base, ...c.scene?.view?.(this.compact) };
    if (this.compact && c.entry.tech.length) view.top = Math.max(view.top, c.tall);
    return view;
  }

  private get artScale() {
    return this.compact ? 0.86 : 1;
  }

  // -------------------------------------------------------------------------
  // loading
  // -------------------------------------------------------------------------

  /** what to build next: here, then next door, then the rest while nothing is happening */
  private enqueue() {
    const { row, picks } = this.drive;
    const order = this.cells
      .filter((c) => c.state === 'empty')
      .map((c) => {
        const d = Math.abs(c.stop - row.at);
        const chosen = picks[c.stop].at === c.index;
        return { c, cost: d * 2 + (chosen ? 0 : d === 0 ? 1 : 3) + (c.stop < row.at ? 0.5 : 0) };
      })
      .sort((a, b) => a.cost - b.cost);
    this.queue = order.map((o) => o.c);
    this.pump();
  }

  private get busy() {
    return !!this.intro || !this.drive.still || this.pointer.dragging || this.engine.veil.on;
  }

  private pump() {
    if (this.loading || !this.queue.length || !this.alive) return;
    const next = this.queue[0];
    // everything that isn't wanted this moment waits until nothing moves
    if (next !== this.current && (this.busy || this.warming)) return;
    this.queue.shift();
    this.load(next);
  }

  private async load(c: Cell) {
    this.loading = c;
    c.state = 'loading';
    try {
      const [scene, labels] = await Promise.all([
        c.entry.scene === 'empty' ? emptyScene() : SCENE_LOADERS[c.entry.scene](this.context(c)),
        c.entry.tech.length ? Labels.create(c.entry.tech, c.entry.spots) : null,
      ]);
      if (!this.alive) {
        release(scene);
        labels?.dispose();
        return;
      }
      let built = true;
      try {
        const parts = [scene.art, ...(scene.ground ? [scene.ground] : []), ...(labels ? [labels.group] : [])];
        if (labels) labels.group.visible = true;
        built = await this.engine.precompile(parts);
        if (labels) labels.group.visible = false;
      } catch {
        // compiling up front is only an optimisation
      }
      if (!this.alive) return;
      // a driver that refuses a shader would leave a hole in the picture
      if (!built) {
        release(scene);
        labels?.dispose();
        throw new Error('a shader did not build');
      }
      c.scene = scene;
      c.labels = labels;
      c.table.add(scene.art);
      c.table.scale.setScalar(this.artScale);
      if (scene.ground) c.root.add(scene.ground);
      if (labels) {
        labels.origin.copy(scene.origin);
        restful(labels.group);
        this.engine.scene.add(labels.group);
      }
      this.fence(c);
      Object.assign(c.view, this.framing(c));
      const wanted = c === this.current;
      c.state = 'ready';
      if (wanted && !this.intro && c.root.visible) {
        // the visitor is waiting for it: it gathers in front of them
        c.made = 0;
        scene.assemble(this.reduced ? 1 : 0);
        if (this.reduced) c.made = 1;
      } else {
        c.made = 1;
        scene.assemble(1);
        if (!this.intro) this.warm(c);
      }
      if (wanted) this.opts.onActions?.();
    } catch (e) {
      c.state = 'failed';
      if (process.env.NODE_ENV !== 'production') console.error(`scene ${c.entry.id}`, e);
      if (this.alive) this.opts.onSceneError?.(c.entry.id);
    } finally {
      this.loading = null;
      this.pump();
    }
  }

  /** hand a scene's buffers and pictures to the graphics card a little at a time, so its first frame doesn't stall */
  private warm(c: Cell) {
    const items: NonNullable<typeof this.warming>['items'] = [];
    const seen = new Set<THREE.BufferGeometry>();
    const maps = new Set<THREE.Texture>();
    for (const g of [c.table, c.scene?.ground, c.labels?.group])
      g?.traverse((o) => {
        const m = o as THREE.Mesh & { isPoints?: boolean };
        if (m.material) for (const t of mapsOf(m.material)) maps.add(t);
        if ((!m.isMesh && !m.isPoints) || !m.geometry || seen.has(m.geometry) || Array.isArray(m.material) || !m.material?.visible) return;
        if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
        seen.add(m.geometry);
        let bytes = 0;
        for (const a of Object.values(m.geometry.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
        items.push({ geo: m.geometry, mat: m.material as THREE.Material, points: !!m.isPoints, bytes });
      });
    this.warming = { cell: c, items, maps: [...maps] };
  }

  private warmSome() {
    const w = this.warming;
    if (!w) return;
    if ((!w.items.length && !w.maps.length) || w.cell.root.visible) {
      this.warming = null;
      this.pump();
      return;
    }
    if (this.busy) return;
    const r = this.engine.renderer;
    for (const t0 = performance.now(); w.maps.length; ) {
      r.initTexture(w.maps.pop()!);
      if (performance.now() - t0 > WARM_MS || !w.maps.length) return;
    }
    let bytes = 0;
    while (w.items.length && bytes < WARM_BYTES) {
      const it = w.items.shift()!;
      bytes += it.bytes;
      const o = it.points ? new THREE.Points(it.geo, it.mat) : new THREE.Mesh(it.geo, it.mat);
      o.frustumCulled = false;
      this.warmScene.add(o);
    }
    this.engine.upload(this.warmScene);
    this.warmScene.clear();
  }

  /** the letters of the stop in view first, the other two cuts after them */
  private fetchLetters() {
    const own = titleOf(this.current.entry.word).cut;
    const load = (cut: Cut) =>
      loadGlyphs(cut).then(async (g) => {
        if (!this.alive || this.glyphs.has(cut)) return;
        const c = this.current;
        if (titleOf(c.entry.word).cut === cut && !c.word) {
          const word = new Word(c.entry.word, g, this.setting);
          await this.engine.precompile([word.group]).catch(() => {});
          if (!this.alive) return word.dispose();
          this.spell(c, word);
        }
        this.glyphs.set(cut, g);
        for (const o of this.cells) if (o.root.visible) this.spell(o);
      });
    load(own)
      .catch(() => (this.glyphsFailed = true)) // the page's own heading still names the stop
      .then(() => Promise.all((['narrow', 'mid', 'wide'] as const).filter((cut) => cut !== own).map(load)))
      .catch(() => {});
  }

  private spell(c: Cell, word?: Word) {
    if (c.word) return;
    const glyphs = this.glyphs.get(titleOf(c.entry.word).cut);
    if (!word && !glyphs) return;
    // one that was waiting may belong to a window of another size
    word?.place(this.setting);
    c.word = word ?? new Word(c.entry.word, glyphs!, this.setting);
    c.word.fence(c.limits.left, c.limits.right, c.limits.top);
    c.word.onStray = (stray) => {
      if (c === this.current) this.opts.onStray?.(stray);
    };
    c.root.add(c.word.group);
    if (this.intro) c.word.lieDown();
  }

  private context(c: Cell): SceneContext {
    return {
      spacing: 0.0046 * this.engine.tier.spacing,
      reduced: () => this.reduced,
      compact: () => this.compact,
      prepare: (o) => void this.engine.precompile([o]).catch(() => {}),
      camera: this.engine.cam.camera,
      pointer: () => (c === this.current && !this.pointer.at.touch && (this.pointer.inside || this.pointer.holding) ? this.pointer.at : null),
      light: (az, k) => {
        if (c === this.current) this.engine.light(az, k);
      },
      tint: (color) => {
        if (c === this.current) this.room.tint(color);
      },
      veil: (k, front = false) => {
        const { veil, renderer } = this.engine;
        if (!this.veilReady) this.veilReady = veil.prepare(renderer);
        if (c !== this.current) return;
        veil.k = k;
        veil.front = front;
      },
      say: (text) => {
        if (c === this.current) this.opts.onSay?.(text);
      },
      changed: () => {
        if (c === this.current) this.opts.onActions?.();
      },
      poke() {},
      kick() {},
      splash() {},
      push() {},
      topple() {},
      xray() {},
    };
  }

  // -------------------------------------------------------------------------
  // the opening
  // -------------------------------------------------------------------------

  private updateIntro(real: number) {
    const it = this.intro!;
    const c = this.current;
    // nothing begins before everything is there: a part that arrived late would jump into the picture
    const ready = (c.word || this.glyphsFailed) && (c.state === 'ready' || c.state === 'failed');
    if (!it.begun) {
      it.held += real;
      if (!ready && it.held < HOLD) return;
      it.begun = true;
      c.made = c.scene ? 1 : 0;
      c.scene?.assemble(1);
      c.word?.lieDown();
      this.enter(c, 'intro');
      return;
    }
    it.t += real;
    this.canvas.style.opacity = it.t < OPEN.light ? easeOut(it.t / OPEN.light).toFixed(3) : '';
    if (!it.stood && it.t >= OPEN.letters) {
      it.stood = true;
      c.word?.standUp(OPEN.apart);
    }
    if (it.t >= OPEN.done) this.endIntro();
  }

  /** the opening has run its course, or something ended it */
  private endIntro() {
    const it = this.intro;
    if (!it) return;
    this.intro = null;
    this.canvas.style.opacity = '';
    if (!it.stood) for (const o of this.cells) o.word?.reset();
    if (!it.begun) this.enqueue();
    this.opts.onIntroDone?.();
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  private updateFade(real: number) {
    const f = this.fade;
    if (!f) return;
    if (f.phase === 'out') {
      f.alpha = Math.max(0, f.alpha - real / FADE_OUT);
      if (f.alpha === 0) {
        f.then?.();
        f.then = null;
        f.phase = 'wait';
      }
    } else if (f.phase === 'wait') {
      f.waited += real;
      const c = this.current;
      if ((c.scene && c.word) || c.state === 'failed' || f.waited > f.limit) f.phase = 'in';
    } else {
      f.alpha = Math.min(1, f.alpha + real / FADE_IN);
      if (f.alpha === 1) this.fade = null;
    }
    this.canvas.style.opacity = f.alpha < 1 ? f.alpha.toFixed(3) : '';
  }

  /** the picture makes room for a panel, at its own pace whatever the scenes' is */
  private moveOver() {
    const { share, engine, current } = this;
    const k = paced(engine.wall, 7);
    const to = share > 0 && share < 1 ? -share - this.frame.x : 0;
    this.aside += (to - this.aside) * (this.reduced ? 1 : k);
    engine.timeScale += ((share ? 0 : 1) - engine.timeScale) * paced(engine.wall, 4);
    // behind a panel it comes to a stop, and is then not drawn at all
    if (!share || Math.abs(this.aside - to) > 5e-4 || engine.timeScale > 0.004) return;
    if (!this.drive.still || this.loading || this.queue.length || this.warming || this.fade) return;
    engine.resting = current.state === 'ready' || current.state === 'failed';
  }

  /** dt: scene time (stops while paused); real: for whatever the visitor set moving */
  private update(dt: number, real: number) {
    this.started++;
    this.lastFrame = performance.now();
    const { drive } = this;
    const { row } = drive;
    if (this.reduced) this.updateFade(real);
    this.moveOver();
    if (this.intro) this.updateIntro(real);
    this.theme();
    this.aim(real);

    const x = row.x;
    const speed = Math.abs(row.v);
    const cam = this.engine.cam.camera;
    // the loosest dots trail behind
    A.set(THREE.MathUtils.clamp(-row.v * this.span * 0.1, -1.1, 1.1), 0, 0);
    this.lag.lerp(A, paced(real, 16));
    SHARED.uLag.value.copy(this.reduced ? A.set(0, 0, 0) : this.lag);
    this.room.move(-x * this.span);
    this.room.update(this.reduced ? 1 : real);

    this.stops.forEach((cells, s) => {
      const d = s - x;
      const pick = drive.picks[s];
      const near = Math.abs(d) < 0.999;
      for (const c of cells) {
        const lift = c.index - pick.x;
        const seen = near && Math.abs(lift) < 0.999;
        c.d = d;
        c.lift = lift;
        if (!seen) {
          this.away(c, real);
          continue;
        }
        this.spell(c);
        c.root.visible = true;
        const a = Math.max(-1, Math.min(1, d));
        c.root.position.x = d * this.span;
        c.root.position.z = -DEPTH * (1 - Math.cos((a * Math.PI) / 2));
        c.root.rotation.y = d * ROLL;
        c.root.position.y = -STOREY * lift;
        c.root.updateWorldMatrix(false, false);
        this.tick(c, dt, real, speed);
      }
    });
    this.feel();
    this.pointer.frame();
    if (!this.busy) {
      this.warmSome();
      if (!this.loading && this.queue.length && !this.warming) this.pump();
    }
    cam.updateMatrixWorld();
  }

  /**
   * The letters under the pointer: every one it has passed since the last
   * frame, however fast it was, and nothing that it only came near to. A
   * nameplate or a part of the sculpture in front of a letter covers it.
   */
  private feel() {
    const c = this.current;
    const { word } = c;
    const { pointer } = this;
    const { at } = pointer;
    if (!word) return;
    if (this.carrying) {
      word.carry(this.carrying, rayAt(at.x, at.y, this.engine.cam.camera).ray);
      this.last = null;
      return;
    }
    if (!pointer.inside || pointer.holding || at.touch || !c.here || c.far > 0.06 || this.intro || pointer.covered) {
      if (this.last) word.touch(null, null, 0);
      this.last = null;
      return;
    }
    const from = this.last ?? { x: at.px, y: at.py };
    const dx = at.px - from.x;
    const dy = at.py - from.y;
    const steps = Math.min(48, Math.max(1, Math.ceil(Math.hypot(dx, dy) / STRIDE)));
    const { w, h } = this.engine.size;
    let on: Letter | null = null;
    let where: THREE.Vector3 | null = null;
    for (let i = 1; i <= steps; i++) {
      const x = from.x + (dx * i) / steps;
      const y = from.y + (dy * i) / steps;
      const hit = word.pick(rayAt((x / w) * 2 - 1, 1 - (y / h) * 2, this.engine.cam.camera).ray);
      on = hit?.letter ?? null;
      where = hit?.point ?? null;
      word.touch(on, where, dx / steps);
    }
    this.last = { x: at.px, y: at.py };
  }

  /** one platform that can be seen */
  private tick(c: Cell, dt: number, real: number, speed: number) {
    const { row, picks } = this.drive;
    const wanted = c.stop === row.at && c.index === picks[c.stop].at;
    if (wanted && c.far < 0.3 && c.scene && !c.here && !this.intro) this.arrive(c);
    else if (c.here && (!wanted || c.far > 0.5)) this.depart(c);
    const { scene, word, labels, turn } = c;

    // its acceleration, in its own frame
    const ax = -row.a * this.span * 0.55;
    const cos = Math.cos(c.root.rotation.y);
    const sin = Math.sin(c.root.rotation.y);
    const lx = THREE.MathUtils.clamp(cos * ax, -45, 45);
    const lz = THREE.MathUtils.clamp(sin * ax, -45, 45);

    turn.update(real);
    c.table.rotation.y = turn.yaw;
    // what hangs from these follows when the frame is drawn
    c.table.updateWorldMatrix(false, false);
    scene?.art.updateWorldMatrix(false, false);

    if (scene) {
      if (c.made < 1 && !this.intro) {
        c.made = Math.min(1, c.made + real / GATHER);
        scene.assemble(c.made);
      }
      c.detail(speed > 3.2 ? 0.42 : 1);
      const m = c.motion;
      const cy = Math.cos(turn.yaw);
      const sy = Math.sin(turn.yaw);
      m.yaw = turn.yaw;
      m.yawV = turn.v;
      m.held = turn.held;
      m.tip = turn.tip;
      m.ax = cy * lx - sy * lz;
      m.az = sy * lx + cy * lz;
      m.near = clamp01(1 - c.far * 2);
      scene.update(dt, this.engine.time, m);
    }

    word?.update(real, this.reduced ? 0 : lx);
    labels?.update(real, dt, c.root.matrixWorld, this.engine.cam.camera, this.reduced ? 0 : 1);

    // contact shadows
    const sh = c.platform.shadows;
    sh.begin();
    if (scene && c.made > 0.02) {
      const k = this.artScale;
      const cy = Math.cos(turn.yaw);
      const sy = Math.sin(turn.yaw);
      scene.shadows((px, pz, rx, rz, angle = 0, strength = 0.6, box = 0) =>
        sh.add((px * cy + pz * sy) * k, (-px * sy + pz * cy) * k, rx * k, rz * k, angle + turn.yaw, strength * c.made, box),
      );
    }
    const under = c.platform.under;
    under.begin();
    if (word)
      for (const l of word.letters) {
        const p = word.footprint(l, PRINT);
        const soft = 1 + p.high * 1.6;
        const pen = p.floor ? under : sh;
        const deep = word.cap * (l.lie ? 0.16 + 0.42 * l.lie : 0.16);
        pen.add(p.x, p.z, p.w * 1.1 * soft, deep * 1.5 * soft, p.yaw, (p.floor ? 0.5 : 0.7) / (1 + p.high * 5), 1);
      }
    sh.end();
    under.end();
  }

  /** out of sight */
  private away(c: Cell, real: number) {
    c.root.visible = false;
    if (this.intro) return;
    if (c.here) this.depart(c);
    if (c.word?.busy) c.word.reset();
    if (!c.turn.resting) c.turn.snap();
    // its labels may still be on their way in
    if (c.labels?.group.visible) c.labels.update(real, 0, c.root.matrixWorld, this.engine.cam.camera, 0);
  }

  private arrive(c: Cell) {
    c.here = true;
    this.enter(c);
    this.opts.onActions?.();
  }

  private enter(c: Cell, mode?: EnterMode) {
    c.here = true;
    c.owed = this.engine.paused && !this.reduced;
    const how: EnterMode = this.reduced || c.owed ? 'still' : (mode ?? (c.visits ? 'again' : 'first'));
    c.visits++;
    c.scene?.enter(how);
    if (!c.labels) return;
    if (this.reduced) c.labels.settle(true, c.root.matrixWorld);
    else c.labels.launch(0.05);
  }

  private depart(c: Cell) {
    c.here = false;
    c.scene?.leave?.();
    this.engine.light(null);
    this.engine.veil.k = 0;
    this.engine.veil.front = false;
    this.room.tint(null);
    if (this.reduced) c.labels?.settle(false, c.root.matrixWorld);
    else c.labels?.tuck();
    c.turn.recall();
  }

  /** the colours on both sides of the halftone front, and where it is */
  private theme() {
    const d = this.drive;
    const { x: W, y: H } = SHARED.uRes.value;
    SHARED.uThemeA.value = d.a;
    SHARED.uThemeB.value = d.b;
    const { at, band } = d.frontIn(W, H);
    SHARED.uWave.value.set(W, 0, at, band);
    SHARED.uWaveDir.value.set(FRONT_X, FRONT_Y).normalize();
    SHARED.uWaveCell.value = 21 * SHARED.uPx.value;
    this.engine.renderer.setClearColor(d.a > 0.5 ? ENV.light.bg : ENV.dark.bg);
  }

  /** the camera for this moment: between the views of the two stops it is between */
  private aim(real: number) {
    const { row, picks } = this.drive;
    const cam = this.engine.cam;
    const i = Math.max(0, Math.min(this.stops.length - 1, Math.floor(row.x)));
    for (const s of [i, Math.min(this.stops.length - 1, i + 1)]) {
      const c = this.stops[s][picks[s].at];
      const want = this.framing(c);
      const k = c.root.visible ? paced(real, 5) : 1;
      blendViews(c.view, want, k, c.view);
    }
    const a = this.stops[i][picks[i].at];
    const b = this.stops[Math.min(this.stops.length - 1, i + 1)];
    blendViews(a.view, b[picks[b[0].stop].at].view, smooth(clamp01(row.x - i)), this.view);
    const c = this.current;
    cam.tip = c.turn.tip * Math.max(0, 1 - c.far * 2);
    // it draws back a little at speed, and steps in again
    cam.back += (1 + Math.min(0.1, Math.abs(row.v) * 0.017) - cam.back) * paced(real, 9);
    cam.aside = this.aside;
    const p = this.pointer.at;
    const looks = this.pointer.inside || this.pointer.holding;
    cam.setPointer(looks ? p.x : 0, looks ? p.y : 0);
    const size = this.compact ? COMPACT : WIDE;
    cam.update(real, this.view, this.frame, size.radius, size.height);
  }

  // -------------------------------------------------------------------------
  // the pointer
  // -------------------------------------------------------------------------

  /** CSS pixels per metre at a point of the room */
  private pixels(at: THREE.Vector3) {
    const cam = this.engine.cam.camera;
    const depth = Math.max(0.1, -B.copy(at).applyMatrix4(cam.matrixWorldInverse).z);
    return this.engine.size.h / (2 * Math.tan((cam.fov * DEG) / 2) * depth);
  }

  /** where the pointer is on a plane through `at` that faces the viewer, `closer` metres toward them */
  private reach(p: PointerState, at: THREE.Vector3, closer: number, out: THREE.Vector3) {
    const cam = this.engine.cam.camera;
    cam.getWorldDirection(N).negate();
    PLANE.setFromNormalAndCoplanarPoint(N, B.copy(at).addScaledVector(N, closer));
    return rayAt(p.x, p.y, cam).ray.intersectPlane(PLANE, out) ?? out.copy(at);
  }

  /** the pointer's speed (px/s) as a speed in the room at a point */
  private throwSpeed(p: PointerState, at: THREE.Vector3, out: THREE.Vector3) {
    const m = 1 / this.pixels(at);
    const cam = this.engine.cam.camera;
    cam.matrixWorld.extractBasis(A, B, N);
    const v = Math.hypot(p.vx, p.vy) * m;
    // a flick goes where the hand went, and a little away from the viewer
    return out.copy(A).multiplyScalar(p.vx * m).addScaledVector(B, -p.vy * m).addScaledVector(N, -v * 0.16);
  }

  private find(p: PointerState): Target | null {
    const c = this.current;
    if (this.intro || !c.here || c.far > 0.06) return null;
    const { word, labels, scene } = c;
    const ray = rayAt(p.x, p.y, this.engine.cam.camera);
    const owner = new Map<THREE.Object3D, Part>();
    for (const part of scene?.parts ?? []) for (const m of part.meshes) owner.set(m, part);
    const list = [...(labels?.group.visible ? labels.bodies : []), ...owner.keys()];
    const hit = ray.intersectObjects(list, false).find((h) => shown(h.object));
    const l = word?.pick(ray.ray);
    if (l && (!hit || l.distance <= hit.distance)) return this.letterTarget(c, l.letter, l.point);
    if (hit) {
      const part = owner.get(hit.object);
      if (part) return this.partTarget(c, part, hit.point.clone());
      return this.labelTarget(c, hit.object, hit.point.clone());
    }
    return ray.intersectObjects([c.platform.mesh, c.hull], false).length ? { key: c, cursor: 'grab' } : null;
  }

  /** a letter: it can be carried off, and nothing else happens to it (what it does under the pointer: feel) */
  private letterTarget(c: Cell, l: Letter, at: THREE.Vector3): Target {
    const word = c.word!;
    return {
      key: l,
      cursor: 'grab',
      letter: true,
      liftable: true,
      grab: () => {
        word.grab(l, at);
        this.carrying = l;
        return {
          // (it follows in feel(), once a frame)
          move() {},
          release: () => {
            this.carrying = null;
            word.release(l);
          },
        };
      },
    };
  }

  private labelTarget(c: Cell, body: THREE.Object3D, at: THREE.Vector3): Target {
    const labels = c.labels!;
    return {
      key: body,
      cursor: 'grab',
      liftable: true,
      rest: () => labels.hover(body, at),
      hover: (on) => labels.hover(on ? body : null, at),
      grab: () => {
        const g = labels.grab(body, at);
        if (!g) return null;
        const to = new THREE.Vector3();
        return { move: (p) => g.move(this.reach(p, at, 0, to)), release: () => g.release() };
      },
    };
  }

  private partTarget(c: Cell, part: Part, at: THREE.Vector3): Target {
    const local = c.table.worldToLocal(at.clone());
    const hand: Hand = { at: new THREE.Vector3(), v: new THREE.Vector3() };
    const read = (p: PointerState, done = false) => {
      c.table.worldToLocal(this.reach(p, at, 0, hand.at));
      hand.v.set(0, 0, 0);
      if (done) {
        this.throwSpeed(p, at, hand.v);
        hand.v.transformDirection(INV.copy(c.table.matrixWorld).invert()).multiplyScalar((Math.hypot(p.vx, p.vy) / this.pixels(at)) || 0);
      }
      return hand;
    };
    return {
      key: part,
      cursor: part.cursor ?? 'pointer',
      liftable: part.liftable,
      hover: (on) => part.hover?.(on),
      press: () => part.press?.(local),
      click: () => part.click?.(local),
      grab: part.grab
        ? (p) => {
            const g = part.grab!(read(p), p);
            return g ? { move: (q) => g.move(read(q), q), release: (q) => g.release(read(q, true), q) } : null;
          }
        : undefined,
    };
  }

  /** a drag nobody else wanted turns the sculpture */
  private turning(): Grab {
    const c = this.current;
    const { turn } = c;
    turn.hold();
    // dragging across the platform is half a turn
    const wide = this.pixels(A.set(0, 0.4, 0)) * c.platform.size.radius * 2;
    const k = Math.PI / Math.max(120, wide);
    return {
      move: (q) => turn.move(q.dx * k, q.touch ? 0 : q.dy * 0.13),
      release: (q) => turn.release(q.vx * k, q.touch ? 0 : q.vy * 0.05),
    };
  }

  dispose() {
    this.alive = false;
    this.pointer.dispose();
    this.disposers.forEach((d) => d());
    this.canvas.style.opacity = '';
    for (const c of this.cells) {
      if (c.scene) release(c.scene);
      c.labels?.dispose();
      c.word?.dispose();
      c.platform.dispose();
      c.hull.geometry.dispose();
    }
    this.room.dispose();
    disposePlatforms();
    SHARED.uLag.value.set(0, 0, 0);
    this.engine.dispose();
  }
}
