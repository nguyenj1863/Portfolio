import * as THREE from 'three';
import { Engine } from './engine';
import { Room, ROOM } from './room';
import { SHARED } from './shared';
import { ENV } from './palette';
import { PIVOT, VIEW, VIEW_COMPACT, blendViews, type Frame, type View } from './camera';
import { COMPACT, Platform, WIDE, disposePlatforms, type PlatformSize } from './platform';
import { Word, type Basin, type GlyphSet, type Letter } from './letters';
import { Labels, type LabelKind, type LabelSpot } from './labels';
import { Turn } from './turn';
import { Pointer, rayAt, shown, type Grab, type PointerState, type Target } from './pointer';
import { createWorld, type Post, type World } from './physics';
import { FRONT_X, FRONT_Y, type Drive } from './drive.ts';
import { loadGlyphs } from './assets';
import { start as startWorkers } from './stipple/pool';
import { SCENE_LOADERS } from './scenes';
import type { Handoffs, Side } from './handoffs';
import type { Action, EnterMode, Hand, Motion, Part, SceneContext, StageScene } from './scenes/types';
import { backOut, clamp01, easeOut, smooth, win } from './scenes/motion';
import { onTick } from '../motion/ticker';
import type { SceneKey, Theme } from '@/content/stops';
import type { TechId, TechUse } from '@/content/tech';

/**
 * The stage: one canvas for the whole site, holding a row of platforms the
 * visitor travels along. Each platform (a cell) carries an artwork on its
 * turntable, a title of loose letters along its front, and a handful of
 * technologies floating round it.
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
  scene: SceneKey;
  word: string;
  tech: readonly TechUse[];
  labels: LabelKind;
  spots?: LabelSpot[];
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
  /** the opening's words may appear now */
  onReveal?: () => void;
  /** the opening is over; navigation may begin */
  onIntroDone?: () => void;
  /** it can't draw on this device after all; the page has to do without */
  onBroken?: () => void;
  /** a scene could not be built: the page should show its still instead */
  onSceneError?: (entry: string) => void;
  /** a finger or a sideways wheel wants to turn the page */
  page: { start(): void; move(dy: number): void; end(dy: number, v: number): void };
  /** a word or two for the tag beside the pointer (null: none), and where the pointer is */
  onHint?: (text: string | null, x: number, y: number) => void;
  /** a technology was picked (null: put away) */
  onTech?: (entry: string, id: TechId | null) => void;
  /** something happened that a visitor who can't see the stage should hear */
  onSay?: (text: string) => void;
  /** what can be done with the current artwork changed */
  onActions?: () => void;
}

const DEG = Math.PI / 180;
/** how far a platform turns on the way to the next stop, and how far back its curve goes */
const ROLL = 1.15;
const DEPTH = 1.15;
/** from one entry's platform to the next one under it, where they share a stop (m) */
const STOREY = 2.45;
/** a narrow screen: from the artwork to the labels above it (what stands further back looks higher up), and how high they reach until they are there to be measured (m) */
const LABELS_GAP = 0.16;
const LABELS_TOP = 1.76;
/** seconds a scene takes to gather when it arrives after the visitor did */
const GATHER = 0.7;
/** the opening, in seconds */
const OPEN = { room: 0.55, rise: 0.26, risen: 0.74, letters: 0.46, make: 0.8, words: 1.08, done: 1.6 };
/** how long the opening's clock may wait for the letters and for the homepage's artwork (s) */
const HOLD_LETTERS = 0.9;
const HOLD_ART = 0.7;
/** the words come after this long at the latest, whatever is still missing (s) */
const WORDS_BY = 1.6;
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
/** s an untouched sculpture waits before it turns a little by itself */
const INVITE = 3.4;
const INVITE_HOME = 9;
/** a sculpture's small keyboard gets what the visitor types for this long after a press on it or the last key (ms) */
const TYPING = 9000;

/** a drag that takes hold of nothing */
const STILL: Grab = { move() {}, release() {} };

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const N = new THREE.Vector3();
const PLANE = new THREE.Plane();
const LOCAL = new THREE.Ray();
const INV = new THREE.Matrix4();
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
/** the stops on either side of the visitor, for what is handed from one to the other */
const LEFT: Side = { id: '', scene: null, table: new THREE.Object3D() };
const RIGHT: Side = { ...LEFT };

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
  readonly world: World = createWorld();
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
  private glyphs: GlyphSet | null = null;
  private glyphsFailed = false;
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
  private intro: { t: number; whole: number; heldLetters: number; heldArt: number; letters: boolean; made: boolean; words: boolean; free: boolean } | null = null;
  private fade: { phase: 'out' | 'wait' | 'in'; alpha: number; waited: number; limit: number; then: (() => void) | null } | null = null;
  private tech: TechId | null = null;
  /** the sculpture the visitor touched last: Space and Escape go to it first */
  private playing: Cell | null = null;
  /** until when what they type goes to its small keyboard, and whether the pointer rests on that */
  private typing = 0;
  private overKeys = false;
  /** how often a sculpture may still turn by itself, the last one that did, and how long nobody has touched this one (s) */
  private invites = matchMedia('(pointer: coarse)').matches ? 2 : 1;
  private invited: Cell | null = null;
  private alone = 0;
  /** the share of the window a panel covers from the right, and how far the picture has moved over for it (NDC) */
  private share = 0;
  private aside = 0;
  private veilReady: Promise<unknown> | null = null;
  /** what goes along from one stop to the next; made once the scenes are there */
  private handoffs: Handoffs | null = null;
  private handing = false;
  private disposers: (() => void)[] = [];
  private alive = true;
  private started = 0;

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
      over: (t, p) => this.hint(t, p),
      miss: () => this.showTech(null),
    });
    if (opts.intro && !opts.reduced) {
      this.intro = { t: 0, whole: 0, heldLetters: 0, heldArt: 0, letters: false, made: false, words: false, free: false };
      this.room.reveal.value = 0;
    } else if (opts.reduced) this.fade = { phase: 'wait', alpha: 0, waited: 0, limit: FADE_WAIT_FIRST, then: null };
    startWorkers();
    // the platform is up before its shaders are needed, and so are the first letters
    this.engine
      .precompile([this.current.root])
      .then((built) => built || !this.alive || this.opts.onBroken?.())
      .catch(() => {});
    loadGlyphs()
      .then(async (g) => {
        if (!this.alive) return;
        const c = this.current;
        const word = new Word(c.entry.word, g, c.platform.size.letters);
        await this.engine.precompile([word.group]).catch(() => {});
        if (!this.alive) return word.dispose();
        this.glyphs = g;
        this.spell(c, word);
        // the platform is already in view: they arrive on it, as in the opening
        if (!this.intro && !this.reduced && !this.engine.paused && c === this.current && c.root.visible && this.drive.still) c.word?.drop(0, 0.028);
        for (const o of this.cells) if (o.root.visible) this.spell(o);
      })
      .catch(() => (this.glyphsFailed = true)); // the page's own heading still names the stop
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
    // a press on the page itself: the keys belong to the page again
    const onPage = (e: PointerEvent) => {
      if (e.target === this.canvas) return;
      this.playing = null;
      this.typing = 0;
    };
    window.addEventListener('pointerdown', onPage);
    this.disposers.push(() => window.removeEventListener('pointerdown', onPage));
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
    this.showTech(null);
    this.playing = null;
    this.typing = 0;
    this.pointer.cancel();
    this.enqueue();
    this.opts.onActions?.();
  }

  /** reduced motion: fade out, let the page put everything where it belongs, fade in */
  cutTo(then: () => void) {
    this.engine.resting = false;
    this.showTech(null);
    this.fade = { phase: 'out', alpha: this.fade?.alpha ?? 1, waited: 0, limit: FADE_WAIT, then };
  }

  /**
   * A panel covers this share of the window, from the right: the picture moves
   * to the middle of what is left and slows down. Once a panel covers all of it
   * the stage finishes what it is loading and rests.
   */
  makeRoom(share: number) {
    this.engine.resting = false;
    if (share === this.share) return;
    this.share = share;
    this.pointer.cancel();
    this.pointer.enabled = !share;
    if (share) this.showTech(null);
  }

  get introPlaying() {
    return !!this.intro;
  }

  /** what can be done with the artwork in front, as plain controls */
  get actions(): Action[] {
    return this.current.scene?.actions ?? [];
  }

  /** a key pressed while the visitor is busy with this sculpture; true: it was taken */
  key(k: string) {
    const c = this.current;
    if (!c.here || this.intro || !c.scene) return false;
    // somebody who points at a small keyboard and starts typing means that one. A space alone
    // turns the page, so that is only a space once they have begun; Escape is the end of it
    const now = performance.now();
    if ((now < this.typing || (this.overKeys && k.length === 1 && k !== ' ')) && c.scene.type?.(k)) {
      this.typing = k === 'Escape' ? 0 : now + TYPING;
      return true;
    }
    return this.playing === c && !!c.scene.key?.(k);
  }

  /** turn the sculpture without a pointer: a push, in rad/s */
  spin(v: number) {
    this.current.turn.push(v);
  }

  /** show what a technology was used for (null: put it away) */
  showTech(id: TechId | null) {
    if (id === this.tech) return;
    this.tech = id;
    this.current.labels?.show(id);
    this.current.scene?.tech?.(id);
    this.opts.onTech?.(this.current.entry.id, id);
  }

  /** where the picked technology is on the window (px), and its half width there */
  techAt(): { x: number; y: number; hw: number; hh: number } | null {
    const c = this.current;
    if (!this.tech || !c.labels) return null;
    const half = c.labels.anchor(this.tech, A);
    if (!half) return null;
    const px = this.pixels(A);
    const { w, h } = this.engine.size;
    A.project(this.engine.cam.camera);
    return { x: ((A.x + 1) / 2) * w, y: ((1 - A.y) / 2) * h, hw: half.hw * px, hh: half.hh * px };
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
    const size = compact ? COMPACT : WIDE;
    const base = compact ? VIEW_COMPACT : VIEW;
    this.room.ceiling = compact ? ROOM.high : ROOM.ceil;
    const words = document.querySelector<HTMLElement>('.panel:not(.picker)');
    if (words) this.room.words(words.offsetLeft, h - words.offsetTop - words.offsetHeight, words.offsetLeft + words.offsetWidth, h - words.offsetTop);
    const cam = this.engine.cam;
    const { distance } = cam.solve(base, this.frame, size.radius, size.height);
    const half = (distance + DEPTH) * Math.tan((base.fov * DEG) / 2) * (w / h);
    this.span = half * (1 + Math.abs(this.frame.x)) + size.radius + 0.2;
    for (const c of this.cells) {
      if (changed) {
        c.platform.resize(size);
        c.word?.place(size.letters);
        c.table.scale.setScalar(this.artScale);
      }
      this.fence(c);
      Object.assign(c.view, this.framing(c));
      const { left, right } = { left: half * (1 + this.frame.x), right: half * (1 - this.frame.x) };
      Object.assign(c.world, {
        radius: size.radius,
        thick: size.height,
        floor: ROOM.floor,
        left: -Math.min(3.2, left * 0.86),
        right: Math.min(3.2, right * 0.86),
        front: size.radius + 0.55,
        back: -2.2,
      });
      c.hull.scale.set(size.table, c.view.top, size.table);
      c.hull.position.y = c.view.top / 2;
    }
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
    const words = document.querySelector<HTMLElement>('.panel');
    const left = ((words ? words.offsetLeft + words.offsetWidth : w * 0.32) / w) * 2 - 1 + 16 / w;
    const right = 1 - 40 / w;
    c.labels.fence((at, x0, x1, hh) => {
      const d = distance - (at.y - PIVOT) * s - at.z * k;
      const lo = (left - f.x) * d * wide - x0;
      const hi = (right - f.x) * d * wide - x1;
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
        SCENE_LOADERS[c.entry.scene](this.context(c)),
        c.entry.tech.length ? Labels.create(c.entry.labels, c.entry.tech, c.entry.spots) : null,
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
      if (wanted && (c.root.visible || this.intro)) {
        // the visitor is waiting for it: it gathers in front of them
        c.made = 0;
        scene.assemble(this.reduced ? 1 : 0);
        if (this.reduced) c.made = 1;
      } else {
        c.made = 1;
        scene.assemble(1);
        this.warm(c);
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

  private spell(c: Cell, word?: Word) {
    if (c.word || !this.glyphs) return;
    // one that was waiting may belong to a window of another size
    word?.place(c.platform.size.letters);
    c.word = word ?? new Word(c.entry.word, this.glyphs, c.platform.size.letters);
    c.word.onDomino = () => this.engine.cam.kick(0.5);
    c.root.add(c.word.group);
    if (this.intro) c.word.hide();
  }

  private context(c: Cell): SceneContext {
    const inRoot = (at: THREE.Vector3) => c.root.worldToLocal(c.table.localToWorld(A.copy(at)));
    return {
      spacing: 0.0046 * this.engine.tier.spacing,
      reduced: () => this.reduced,
      compact: () => this.compact,
      prepare: (o) => void this.engine.precompile([o]).catch(() => {}),
      camera: this.engine.cam.camera,
      pointer: () => (c === this.current && !this.pointer.at.touch && (this.pointer.inside || this.pointer.holding) ? this.pointer.at : null),
      poke: (at, k = 1) => this.poke(c.table.localToWorld(B.copy(at)), k),
      kick: (k) => {
        if (c === this.current && !this.reduced) this.engine.cam.kick(k);
      },
      splash: (at, reach, k) => {
        const p = inRoot(at);
        c.word?.splash(p.x, p.z, reach, this.reduced ? k * 0.4 : k);
      },
      push: (at, reach, k) => {
        const p = inRoot(at);
        c.word?.splash(p.x, p.z, reach, this.reduced ? k * 0.4 : k, false);
      },
      topple: (from) => c.word?.topple(from),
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
      xray: (mesh, box) => c.word?.xray(mesh, box),
      say: (text) => {
        if (c === this.current) this.opts.onSay?.(text);
      },
      changed: () => {
        if (c === this.current) this.opts.onActions?.();
      },
    };
  }

  // -------------------------------------------------------------------------
  // the opening
  // -------------------------------------------------------------------------

  private updateIntro(real: number) {
    const it = this.intro!;
    const c = this.current;
    // the clock waits a moment for what comes next rather than showing it late and out of order
    if (it.t >= OPEN.rise && !c.word && !this.glyphsFailed && it.heldLetters < HOLD_LETTERS) it.heldLetters += real;
    else if (it.t >= OPEN.make && !it.made && c.state !== 'ready' && c.state !== 'failed' && it.heldArt < HOLD_ART) it.heldArt += real;
    else it.t += real;
    it.whole += real;
    const t = it.t;
    this.room.reveal.value = easeOut(win(t, 0, OPEN.room));
    const up = win(t, OPEN.rise, OPEN.risen);
    c.root.position.y = -0.62 * (1 - backOut(up, 1.2));
    c.root.visible = up > 0;
    if (!it.letters && t >= OPEN.letters && c.word) {
      it.letters = true;
      c.word.drop(0, 0.028);
    }
    if (!it.made && t >= OPEN.make && c.scene) {
      it.made = true;
      c.made = 1;
      c.scene.assemble(1); // the scene brings its own pieces in
      this.enter(c, 'intro');
    }
    if (!it.words && (t >= OPEN.words || it.whole >= WORDS_BY)) {
      it.words = true;
      this.opts.onReveal?.();
    }
    if (!it.free && it.whole >= OPEN.done) {
      it.free = true;
      this.opts.onIntroDone?.();
    }
    this.engine.cam.back = 1 + 0.07 * (1 - easeOut(win(t, 0, 1.7)));
    if (t >= OPEN.done) this.endIntro();
  }

  /** the opening has run its course, or the visitor didn't wait for it */
  private endIntro() {
    const it = this.intro;
    if (!it) return;
    this.intro = null;
    this.room.reveal.value = 1;
    const c = this.current;
    c.root.position.y = 0;
    for (const o of this.cells) if (o.word && !it.letters) o.word.reset();
    if (!it.words) this.opts.onReveal?.();
    if (!it.free) this.opts.onIntroDone?.();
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
    engine.timeScale += ((share ? 0.28 : 1) - engine.timeScale) * k;
    if (share < 1 || !this.drive.still || this.loading || this.queue.length || this.warming || this.fade) return;
    engine.resting = current.state === 'ready' || current.state === 'failed';
  }

  /** dt: scene time (stops while paused); real: for whatever the visitor set moving */
  private update(dt: number, real: number) {
    this.started++;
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
    if (SHARED.uPoke.value.w >= 0) {
      SHARED.uPoke.value.w += real;
      if (SHARED.uPoke.value.w > 1.6) SHARED.uPoke.value.w = -1;
    }
    this.room.move(-x * this.span);
    this.room.update(this.reduced ? 1 : real);

    this.stops.forEach((cells, s) => {
      const d = s - x;
      const pick = drive.picks[s];
      const near = Math.abs(d) < 0.999;
      for (const c of cells) {
        const lift = c.index - pick.x;
        const seen = near && Math.abs(lift) < 0.999 && (!this.intro || c.root.visible);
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
        if (!this.intro) c.root.position.y = -STOREY * lift;
        c.root.updateWorldMatrix(false, false);
        this.tick(c, dt, real, speed);
      }
    });
    this.hand(real);
    this.invite(real);
    this.pointer.frame();
    if (!this.busy) {
      this.warmSome();
      if (!this.loading && this.queue.length && !this.warming) this.pump();
    }
    cam.updateMatrixWorld();
  }

  /**
   * Nothing on the page says that a sculpture can be turned, and a finger has
   * no cursor that would show it. So one that nobody touches does it by itself:
   * a little way and back, once, and on a touch screen once more at another
   * stop. Whoever has taken hold of anything needs no invitation.
   */
  private invite(real: number) {
    if (!this.invites) return;
    if (this.pointer.touched) {
      this.invites = 0;
      return;
    }
    const c = this.current;
    if (!c.here || !c.scene || c === this.invited || this.reduced || this.intro || this.engine.paused || this.share || this.tech || !this.drive.still) {
      this.alone = 0;
      return;
    }
    this.alone += real;
    // (at the first stop the drink is being made)
    if (this.alone < (c.stop ? INVITE : INVITE_HOME)) return;
    this.invites--;
    this.invited = c;
    c.turn.nudge(0.7);
  }

  /** something goes along with a visitor on the way to the next stop */
  private hand(real: number) {
    const { row, picks } = this.drive;
    if (!this.handoffs) {
      // nobody waits for it: it is made when everything else is
      if (this.handing || this.reduced || this.busy || this.loading || this.queue.length || this.warming) return;
      this.handing = true;
      import('./handoffs')
        .then(({ Handoffs }) => Handoffs.create())
        .then(async (h) => {
          if (this.alive) await this.engine.precompile([h.group]);
          if (!this.alive) return h.dispose();
          this.handoffs = h;
          this.engine.scene.add(h.group);
        })
        .catch(() => {});
      return;
    }
    const i = Math.min(this.stops.length - 2, Math.max(0, Math.floor(row.x)));
    if (this.reduced || this.intro) return this.handoffs.hide();
    const side = (s: number, out: Side) => {
      const c = this.stops[s][picks[s].at];
      out.id = c.entry.id;
      out.scene = c.scene;
      out.table = c.table;
      return out;
    };
    this.handoffs.update(row.x - i, side(i, LEFT), side(i + 1, RIGHT), Math.abs(row.at - row.from) < 1.001, row.at !== row.from, real, this.engine.cam.camera);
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
    c.platform.turn(turn.yaw, Math.max(turn.touch, Math.min(1, Math.abs(turn.v) * 0.5)));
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

    if (word) {
      const k = this.artScale;
      const cy = Math.cos(turn.yaw);
      const sy = Math.sin(turn.yaw);
      const round = <T extends { x: number; z: number; r: number }>(list: readonly T[] | undefined, out: T[]) => {
        out.length = 0;
        for (const p of list ?? []) out.push({ ...p, x: (p.x * cy + p.z * sy) * k, z: (-p.x * sy + p.z * cy) * k, r: p.r * k });
      };
      if (word.busy || this.pointer.holding) {
        round<Post>(scene?.posts, c.world.posts);
        round<Basin>(scene?.basins, word.basins);
      }
      c.world.gx = -lx * 0.5;
      c.world.gz = -lz * 0.5;
      let ray: THREE.Ray | null = null;
      if (this.pointer.inside && !this.pointer.holding && c.here && !this.reduced && !this.tech) {
        INV.copy(c.root.matrixWorld).invert();
        ray = LOCAL.copy(rayAt(this.pointer.at.x, this.pointer.at.y, this.engine.cam.camera).ray).applyMatrix4(INV);
      }
      word.update(real, { world: c.world, swayX: this.reduced ? 0 : lx, swayZ: this.reduced ? 0 : lz, ray });
      if (word.thud > 1.6 && !this.reduced) this.engine.cam.kick(word.thud * 0.12);
      word.thud = 0;
    }

    labels?.update(real, dt, c.root.matrixWorld, this.engine.cam.camera, this.compact, this.reduced ? 0 : 1, turn.v);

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
    if (word)
      for (const l of word.letters) {
        if (!l.group.visible || l.body.py < -0.05) continue;
        const up = Math.max(0, l.body.py - l.hy);
        const R = l.body.R;
        // the footprint of the box as it lies now
        const ex = Math.abs(R[0]) * l.hx + Math.abs(R[1]) * l.hy + Math.abs(R[2]) * l.hz;
        const ez = Math.abs(R[6]) * l.hx + Math.abs(R[7]) * l.hy + Math.abs(R[8]) * l.hz;
        const soft = 1 + up * 0.5;
        if (l.mode === 'home') sh.add(l.x, l.z, l.hx * 1.25, l.hz * 2.1, l.yaw, 0.62, 1);
        else sh.add(l.body.px, l.body.pz, (ex + 0.05) * soft, (ez + 0.05) * soft, 0, 0.62 / (1 + up * 2.6), 0.4);
      }
    sh.end();
  }

  /** out of sight */
  private away(c: Cell, real: number) {
    c.root.visible = false;
    if (this.intro) return;
    if (c.here) this.depart(c);
    if (c.word?.busy) c.word.reset();
    if (!c.turn.resting) c.turn.snap();
    // its labels may still be on their way in
    if (c.labels?.group.visible) c.labels.update(real, 0, c.root.matrixWorld, this.engine.cam.camera, this.compact, 0, 0);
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
    if (this.reduced) c.labels.settle(true, c.root.matrixWorld, this.compact);
    else c.labels.launch(mode === 'intro' ? 0.7 : 0.03);
  }

  private depart(c: Cell) {
    c.here = false;
    c.scene?.leave?.();
    this.engine.light(null);
    this.engine.veil.k = 0;
    this.engine.veil.front = false;
    this.room.tint(null);
    if (this.reduced) c.labels?.settle(false, c.root.matrixWorld, this.compact);
    else c.labels?.tuck();
    c.word?.recall();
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
    if (!this.intro) cam.back += (1 + Math.min(0.13, Math.abs(row.v) * 0.022) - cam.back) * paced(real, 9);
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

  private hint(t: Target | null, p: PointerState) {
    this.overKeys = !!t?.keys;
    this.opts.onHint?.(p.touch || this.pointer.dragging ? null : t?.hint || null, p.px, p.py);
  }

  /** a ring over the sculpture's surface, from a point of the room */
  private poke(at: THREE.Vector3, k = 1) {
    if (this.reduced) return;
    SHARED.uPoke.value.set(at.x, at.y, at.z, 0);
    SHARED.uPokeK.value = k;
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
    const list = [...(word?.meshes ?? []), ...(labels?.group.visible ? labels.bodies : []), ...owner.keys()];
    const hit = ray.intersectObjects(list, false).find((h) => shown(h.object));
    if (hit) {
      const l = word?.letterOf(hit.object);
      if (l) return this.letterTarget(c, l, hit.point.clone());
      const id = labels?.idOf(hit.object);
      if (id) return this.labelTarget(c, id, hit.object, hit.point.clone());
      const part = owner.get(hit.object);
      if (part) return this.partTarget(c, part, hit.point.clone());
    }
    const body = ray.intersectObjects([c.platform.mesh, c.hull], false)[0];
    if (!body) return null;
    return {
      key: c,
      cursor: 'grab',
      click: () => {
        this.showTech(null);
        // where on the sculpture? (its own surface, only asked for on a click)
        const on = rayAt(p.x, p.y, this.engine.cam.camera).intersectObjects(scene?.dots.map((d) => d.mesh) ?? [], false).find((h) => shown(h.object));
        if (on) this.poke(on.point);
      },
    };
  }

  private letterTarget(c: Cell, l: Letter, at: THREE.Vector3): Target {
    const word = c.word!;
    return {
      key: l,
      cursor: 'grab',
      liftable: true,
      click: () => {
        this.showTech(null);
        word.jump(l, this.reduced ? 0.45 : 1);
      },
      grab: () => {
        const to = new THREE.Vector3();
        let closer = 0;
        word.grab(l, c.root.worldToLocal(to.copy(at)));
        const follow = (p: PointerState) => {
          closer = Math.min(0.42, closer + 0.03);
          l.aim.copy(c.root.worldToLocal(this.reach(p, at, closer, to)));
        };
        return {
          move: follow,
          release: (p) => {
            this.throwSpeed(p, at, to);
            word.release(l, to.applyQuaternion(c.root.quaternion.clone().invert()));
          },
        };
      },
    };
  }

  private labelTarget(c: Cell, id: TechId, body: THREE.Object3D, at: THREE.Vector3): Target {
    const labels = c.labels!;
    return {
      key: body,
      cursor: 'pointer',
      liftable: true,
      hover: (on) => labels.hover(on ? body : null),
      click: () => this.showTech(this.tech === id ? null : id),
      grab: () => {
        const g = labels.grab(body, at);
        if (!g) return null;
        const to = new THREE.Vector3();
        return {
          move: (p) => g.move(this.reach(p, at, 0.2, to)),
          release: (p) => g.release(this.throwSpeed(p, at, to)),
        };
      },
    };
  }

  private partTarget(c: Cell, part: Part, at: THREE.Vector3): Target {
    const local = c.table.worldToLocal(at.clone());
    const hint = typeof part.hint === 'function' ? part.hint() : part.hint;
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
      hint,
      keys: part.keys,
      liftable: part.liftable,
      hover: (on) => part.hover?.(on),
      press: () => {
        this.playing = c;
        this.typing = part.keys ? performance.now() + TYPING : 0;
        part.press?.(local);
      },
      click: () => {
        this.showTech(null);
        if (part.click) part.click(local);
        else this.poke(at);
      },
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
    this.showTech(null);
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
    this.handoffs?.dispose();
    this.room.dispose();
    disposePlatforms();
    SHARED.uPoke.value.w = -1;
    SHARED.uLag.value.set(0, 0, 0);
    this.engine.dispose();
  }
}
