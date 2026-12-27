import * as THREE from 'three';
import { Engine } from './engine';
import { Room } from './room';
import { ROOM, wallAt } from './space.ts';
import { SHARED } from './shared';
import { ENV } from './palette';
import { PIVOT, RAISED, VIEW, VIEW_COMPACT, blendFrames, blendViews, type Frame, type Stand, type View } from './camera';
import { PLATE, Platform } from './platform';
import { Word, type GlyphSet, type Letter } from './letters';
import { grainTexture, setGrain } from './stipple/ink';
import { Labels, type LabelSpot } from './labels';
import { Outline } from './outline.ts';
import { SWEEPS } from './sweeps.ts';
import { solids } from './solid.ts';
import { Swell, type Shape } from './swell';
import { Turn } from './turn';
import { Follow } from './follow.ts';
import { Ripple } from './ripple.ts';
import { LetterGuide } from './guide';
import { Pointer, rayAt, shown, type Grab, type PointerState, type Target } from './pointer';
import { FAN_SOFT, type Drive } from './drive.ts';
import { loadGlyphs } from './assets';
import type { Opening } from './opening';
import { DOME, WHEN, coming, lights, lines, settles } from './opening.times.ts';
import { SCENE_LOADERS, emptyScene } from './scenes';
import type { Action, EnterMode, Hand, Motion, Part, SceneContext, StageScene } from './scenes/types';
import { clamp01, easeOut, lerp, smooth } from './scenes/motion';
import { onTick } from '../motion/ticker';
import type { Drag } from '@/lib/analytics/attention.ts';
import type { SceneKey } from '@/content/stops';
import type { TechId } from '@/content/tech';

/**
 * The stage: one canvas for the whole site, and in it one round plate that
 * never leaves its place in the middle. What stands on it changes.
 *
 * Every entry has a sculpture, a title of solid letters and a few nameplates
 * of technologies that float round the sculpture (together: a cell). Where the
 * visitor is comes from the drive (drive.ts), which the page moves, and
 * everything here follows it frame by frame:
 *
 * - the titles stand on one circle round the plate, each a good way on from
 *   the last, and the plate turns under the visitor: one title goes round to
 *   the left and sinks into it while the next rises out of it on the right;
 * - the room turns over with them, from dark to light or back (drive.ts), and
 *   what stands in the middle with the room: the sculptures turn too, and the
 *   one is seen up to the edge between the two halves, the next one beyond it.
 *
 * So a partial pull on the wheel moves both a little, going back turns
 * everything the other way, and a long journey lets every entry between go by.
 *
 * With reduced motion nothing travels: the picture fades out, changes while
 * nothing shows, and fades back in.
 *
 * Whatever moves a sculpture has a layer of its own, one inside the other, so
 * that none of them undoes what another has done: it turns a little towards
 * the pointer (Cell.look), and stands on the turntable (Cell.table), which
 * goes round with the plate from entry to entry and as the visitor turns it.
 * What the scene itself does is inside. The ring that runs through it when it
 * is touched (Cell.ripple) moves none of them: it only shows in the drawing.
 */

export interface StageEntry {
  id: string;
  /** 'empty': a bare plate with a title, for the letters' test page (app/lab) */
  scene: SceneKey | 'empty';
  word: string;
  tech: readonly TechId[];
  spots?: readonly LabelSpot[];
}

/** what a visitor's hand has been on */
export type Use = 'letter' | 'technology' | 'model' | 'seal' | 'strawberry';
export interface StageOptions {
  drive: Drive;
  entries: StageEntry[];
  reduced: boolean;
  /** play the opening first (homepage only) */
  intro: boolean;
  /** when the browser called back (ms) while there was nothing to draw: its own pace, which no resolution beats (pace.ts) */
  beats?: readonly number[];
  /** the opening: it begins, the words may be read, it is over (or won't be shown) and navigation may begin */
  onIntro?: (phase: 'on' | 'words' | 'done') => void;
  /** it can't draw on this device after all; the page has to do without */
  onBroken?: () => void;
  /** a scene could not be built: the page should show its still instead */
  onSceneError?: (entry: string) => void;
  /** a finger or a sideways wheel wants to turn the page */
  page: { start(): void; move(dy: number): void; end(dy: number, v: number, dx: number): void };
  /** letters lie about where the visitor has left them, or all of them are home again */
  onStray?: (stray: boolean) => void;
  /** the visitor has taken a letter by the hand, or has been shown that it can be done: that is known now */
  onLetter?: () => void;
  /** the visitor has done something with what stands here, by hand and to the end: what moves by itself is never told */
  onUse?: (what: Use, drag?: Drag) => void;
  /** something happened that a visitor who can't see the stage should hear */
  onSay?: (text: string) => void;
  /** what can be done with the current artwork changed */
  onActions?: () => void;
}

const DEG = Math.PI / 180;
/** from one title to the next round the circle; at speed they stand closer together, or a long journey would only be a blur (rad) */
const STEP = 150 * DEG;
const TIGHT = 104 * DEG;
/** stops per second from which they begin to, and at which they do */
const FAST = [3, 10] as const;
/** how far the sculpture turns along with them */
const ALONG = 0.42;
/** a window as low as this one is a phone held sideways (CSS px, the same in globals.css) */
const SHORT = 480;
/** the share of the window the plate is wide, and of its height where its foot stands */
const WIDE = 0.675;
const FOOT = 0.868;
/** a portrait screen: the plate runs past both its sides, so that what stands on it can be larger */
const WIDE_COMPACT = 1.2;
/** and how much smaller letters are there */
const LETTERS_COMPACT = 0.98;
/** a narrow screen: from the artwork to the labels above it, and how high they reach until they are there to be measured (m) */
const LABELS_GAP = 0.13;
const LABELS_TOP = 1.7;
/** seconds a scene takes to gather when it arrives after the visitor did */
const GATHER = 0.7;
/** a finger that swipes exhibits across, and doesn't turn the one in front: this far (px), this fast (px/ms) */
const ACROSS = { least: 40, v: 0.25 };
/** what was only picked up, or turned by a hair, hasn't been used (px) */
const USED = 24;
/** the opening (opening.ts): the picture comes out of the white of the page this fast (s) */
const LIT = 0.24;
/** the dome waits this long for the rest of the homepage before the hand comes down (s), and this long altogether before it goes up without */
const REST = 0.6;
const PATIENT = 3;
/** where the plate and its dome are on the window meanwhile: in the middle of it */
const ALONE: Frame = { low: -0.72, high: 0.74, x: 0, reach: 0.62, centre: 1 };
const ALONE_COMPACT: Frame = { low: -0.7, high: 0.7, x: 0, reach: 0.94, centre: 1 };
/** reduced motion: seconds to fade out and in (the words' fades in globals.css match), and to wait in between */
const FADE_OUT = 0.14;
const FADE_IN = 0.22;
const FADE_WAIT = 0.4;
const FADE_WAIT_FIRST = 1.5;
/** what a waiting scene hands to the graphics card per frame: bytes of its shapes, or pictures for this long (ms) */
const WARM_BYTES = 1.6e6;
const WARM_MS = 2;
/** surfaces of a scene somebody waits for that are drawn for the first time in one frame */
const PIECES = 3;

/** this many frames in a row that could not be drawn, and the stage gives up */
const BROKEN = 30;
/** px of the pointer's way between two looks at what lies under it: no letter is narrower */
const STRIDE = 7;
/** a finger takes a letter it passes this closely (cap heights) */
const THUMB = 0.14;

/** a drag that takes hold of nothing */
const STILL: Grab = { move() {}, release() {} };
/** the letter that shows what can be done with all of them: the N of JOHN, which has the gap beside it and the bare plate behind; and how long nothing must have been going on before (s) */
const SHOWN = 3;
const CALM = 0.9;

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const N = new THREE.Vector3();
/** how far inside the sculpture a ring begins (m) */
const INSIDE = 0.12;
/** for how long in a frame its finer surfaces are worked out ahead (ms); and at least, when a ring is waiting for them: then they get all the frame has to spare */
const FINER_MS = 2;
const FINER_NOW = 4;
const PLANE = new THREE.Plane();
const INV = new THREE.Matrix4();
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
const PRINT = { x: 0, z: 0, yaw: 0, w: 0, high: 0, floor: false };

const paced = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
/** degrees: how much further from above this one is seen than the others */
const raised = (c: Cell) => (RAISED[c.entry.scene] ?? 0) + (c.scene?.raised ?? 0);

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
  /** the layers round the sculpture, from the outermost: what the pointer does to it, and the turntable */
  readonly look = new THREE.Group();
  readonly table = new THREE.Group();
  readonly follow = new Follow();
  /** the rings that run through it when it is touched, and how they do */
  readonly ripple = new Ripple();
  readonly swell: Swell;
  readonly turn = new Turn();
  /** stands in for the sculpture under the pointer */
  readonly hull: THREE.Mesh;
  word: Word | null = null;
  scene: StageScene | null = null;
  labels: Labels | null = null;
  /** where the sculpture is, for its labels */
  outline: Outline | null = null;
  state: 'empty' | 'loading' | 'ready' | 'failed' = 'empty';
  /** how much of the scene is there: one that arrives after the visitor gathers in front of them */
  made = 0;
  private shown = -1;
  /**
   * The part of the window its sculpture is seen in: all of it, or while the
   * room turns over what is on its side of the edge (`on`; device px). `k` is
   * how much of the plate's middle that is.
   */
  readonly part = { seen: true, on: false, k: 1, box: new THREE.Vector4() };
  private readonly confined = new WeakSet<THREE.Object3D>();
  /** its sculpture has made its entrance, and the visitor is here */
  met = false;
  here = false;
  visits = 0;
  /** it was entered as a still because the visitor had paused */
  owed = false;
  /** how far letters may be taken along their line, and up (m) */
  readonly limits = { left: -2.6, right: 2.6, top: 1.4 };
  /** how far away it is along the line */
  d = 99;
  /** a narrow screen: how high it is with its labels above it */
  tall = LABELS_TOP;
  readonly motion: Motion = { yaw: 0, yawV: 0, held: false, tip: 0, ax: 0, az: 0, near: 0 };

  constructor(
    readonly index: number,
    readonly entry: StageEntry,
    fine: number,
  ) {
    this.swell = new Swell(fine);
    this.root.name = `cell:${entry.id}`;
    this.hull = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20), UNSEEN);
    this.root.add(this.look, this.hull);
    this.look.add(this.table);
    this.root.visible = false;
    restful(this.root);
    restful(this.table);
  }

  get far() {
    return Math.abs(this.d);
  }

  /** show as much of the scene as there is, if it is seen from here */
  dress() {
    this.table.visible = !!this.scene && this.made > 0.01 && this.part.seen;
    if (!this.scene || this.made === this.shown) return;
    this.shown = this.made;
    this.scene.assemble(this.made);
  }

  /** put the layers where they are now; `yaw`: the turntable (rad) */
  pose(yaw: number) {
    this.look.rotation.set(this.follow.pitch, this.follow.yaw, 0);
    this.table.rotation.y = yaw;
    this.table.updateWorldMatrix(true, false);
  }

  /** everything of its sculpture is drawn in its part of the window only */
  confine() {
    const { part, confined } = this;
    this.scene?.art.traverse((o) => {
      if (confined.has(o) || !(o as THREE.Mesh).geometry) return;
      confined.add(o);
      const { onBeforeRender: before, onAfterRender: after } = o;
      o.onBeforeRender = (r, ...rest) => {
        before.call(o, r, ...rest);
        if (!part.on) return;
        r.state.setScissorTest(true);
        r.state.scissor(part.box);
      };
      o.onAfterRender = (r, ...rest) => {
        if (part.on) r.state.setScissorTest(false);
        after.call(o, r, ...rest);
      };
    });
  }
}

/** free a scene, and any texture its materials still hold (no texture is shared between scenes) */
function release(scene: StageScene) {
  const textures = new Set<THREE.Texture>();
  scene.art.traverse((o) => {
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
  readonly plate = new Platform();
  readonly cells: Cell[];
  private readonly drive: Drive;
  private readonly pointer: Pointer;
  private glyphs: GlyphSet | null = null;
  private glyphsFailed = false;
  private compact = false;
  private reduced: boolean;
  /** where the picture belongs on the window: by itself, beside an open panel, and now */
  private readonly own: Frame = { low: -0.74, high: 0.86, x: 0, reach: 0.67, centre: 0 };
  private readonly beside: Frame = { ...this.own };
  private readonly frame: Frame = { ...this.own };
  /** and where the camera has to stand for that */
  private readonly stand: Stand = { distance: 5, height: 1, shift: 0 };
  private readonly view: View = { ...VIEW };
  private queue: Cell[] = [];
  private loading: Cell | null = null;
  /** what is being built, and waits until nothing moves (`quiet`) */
  private waiting: (() => void)[] = [];
  private warming: { cell: Cell; items: (Shape & { bytes: number })[]; maps: THREE.Texture[] } | null = null;
  /** the one that is about to show, and what waits for that */
  private piece: { cell: Cell; items: Shape[]; maps: THREE.Texture[]; done(): void } | null = null;
  private readonly warmScene = new THREE.Scene();
  private intro: { t: number; held: number; begun: boolean; failed: boolean; words: boolean; it: Opening | null } | null = null;
  private fade: { phase: 'out' | 'wait' | 'in'; alpha: number; waited: number; limit: number; then: (() => void) | null } | null = null;
  /** the letter in the visitor's hand */
  private carrying: Letter | null = null;
  /** what shows how that is done, while it does; and before: the element it waits with, and for how long nothing has been going on (s) */
  private guide: LetterGuide | null = null;
  private ring: HTMLElement | null = null;
  private calm = 0;
  /** where the pointer was when it was last asked what it touches (CSS px) */
  private last: { x: number; y: number } | null = null;
  /** the share of the window a panel covers from the right, and how far the picture has moved over for it (0..1) */
  private share = 0;
  private aside = 0;
  private disposers: (() => void)[] = [];
  private alive = true;
  private lastFrame = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly opts: StageOptions,
  ) {
    this.drive = opts.drive;
    this.reduced = opts.reduced;
    this.engine = new Engine(canvas, undefined, opts.beats);
    this.engine.scene.add(this.room.mesh, this.plate.group);
    this.compact = this.isCompact();
    this.cells = opts.entries.map((e, i) => new Cell(i, e, this.engine.tier.fine));
    for (const c of this.cells) this.engine.scene.add(c.root);
    this.layout();
    this.pointer = new Pointer(canvas, {
      // (while the opening plays there is nothing to take hold of, but a finger may still turn the page)
      down: () => this.guide?.stop(),
      find: (p) => (this.intro ? null : this.find(p)),
      turn: (p) => (this.intro ? STILL : this.turning(p)),
      page: opts.page,
    });
    if (opts.intro && !opts.reduced) {
      this.intro = { t: 0, held: 0, begun: false, failed: false, words: false, it: null };
      canvas.style.opacity = '0';
      this.build();
    } else if (opts.reduced) this.fade = { phase: 'wait', alpha: 0, waited: 0, limit: FADE_WAIT_FIRST, then: null };
    // the plate is up before its shaders are needed, and so are the first letters
    this.engine
      .precompile([this.room.mesh, this.plate.group])
      .then((built) => built || !this.alive || this.opts.onBroken?.())
      .catch(() => {});
    this.fetchLetters();
    grainTexture();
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
    return this.cells[this.drive.row.at];
  }

  // -------------------------------------------------------------------------
  // what the page asks for
  // -------------------------------------------------------------------------

  /** the drive has a new destination: have it ready first */
  went() {
    this.engine.resting = false;
    if (this.intro) this.endIntro();
    this.guide?.stop();
    this.pointer.cancel();
    // letters that lie about are home before the title has got anywhere
    for (const c of this.cells) if (c.word?.busy) c.word.gather();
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
   * into what is left and gets as large as that allows, slows down and stops.
   * Then the stage finishes what it is loading and rests.
   */
  makeRoom(share: number) {
    this.engine.resting = false;
    if (share === this.share) return;
    this.share = share;
    this.setBeside();
    this.guide?.stop();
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

  /**
   * Show once, and without a word, that the letters can be picked up: as soon
   * as the homepage has shown what it shows by itself and the visitor's hands
   * are free (guide.ts). `ring` is the element that goes with it.
   */
  showLetters(ring: HTMLElement) {
    if (!this.guide) this.ring = ring;
  }

  setReduced(r: boolean) {
    if (r === this.reduced) return;
    if (this.intro) this.endIntro();
    this.reduced = r;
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

  /** the labels stand in rows above the artwork: there is no room beside it */
  private get rowed() {
    return this.compact || this.engine.size.h <= SHORT;
  }

  /** the columns of words that are up: how far they reach into the window from both sides (CSS px); 0: there is none */
  private columns() {
    const { w } = this.engine.size;
    const box = (side: string) => document.querySelector<HTMLElement>(`.panel[data-current] .col-${side}, .panel .col-${side}`)?.getBoundingClientRect();
    if (this.compact) return { left: 0, right: 0 };
    const l = box('left');
    const r = box('right');
    return { left: l?.width ? l.right : 0, right: r?.width && r.left > w / 2 ? w - r.left : 0 };
  }

  /** the room the page leaves for the picture, and everything that follows from it */
  private layout() {
    this.engine.resting = false;
    const compact = this.isCompact();
    const changed = compact !== this.compact || !this.lastFrame;
    this.compact = compact;
    this.engine.resize();
    const { w, h } = this.engine.size;
    const cs = getComputedStyle(document.documentElement);
    const px = (name: string, or: number) => parseFloat(cs.getPropertyValue(name)) || or;
    const top = px('--top-h', 60);
    const f = this.own;
    if (compact) {
      // the picture has the upper part of the screen, the words the rest, and a note fits between them
      const share = px('--stage-share', 0.5);
      Object.assign(f, { high: 1 - (2 * (top + 2)) / h, low: 1 - 2 * share + 40 / h, x: 0, reach: WIDE_COMPACT, centre: 0.75 });
    } else {
      const nav = px('--nav-h', 84);
      const foot = Math.min(FOOT, 1 - (nav + 14) / h);
      Object.assign(f, { high: 1 - (2 * (top + 12)) / h, low: 1 - 2 * foot, x: 0, reach: WIDE, centre: 0 });
      if (h <= SHORT) {
        // a phone held sideways: the words have the left, the picture what is beside them
        const from = (2 * this.columns().left) / w - 1;
        const x = (from + 1) / 2;
        Object.assign(f, { high: 1 - (2 * (top - 8)) / h, low: 1 - 2 * (1 - (nav + 4) / h), x, reach: (1 - x) * 1.02 });
      }
    }
    this.setBeside();
    this.room.ceiling = this.rowed ? ROOM.high : ROOM.ceil;
    Object.assign(this.view, compact ? VIEW_COMPACT : VIEW);
    // on a narrow screen the labels stand above the artwork, and the picture leaves room for them
    for (const c of this.cells) {
      if (changed) c.word?.place(this.setting);
      this.fence(c);
    }
    this.aim(0);
    // the sculptures' dots are as large on every screen, and at every entry
    const { distance } = this.engine.cam.solve({ ...this.view, el: this.plain.el }, f, PLATE.radius, PLATE.height);
    setGrain((2 * distance * Math.tan((this.view.fov * DEG) / 2)) / h);
    for (const c of this.cells) {
      this.enclose(c);
      c.hull.scale.set(PLATE.table * 0.86, 1.3, PLATE.table * 0.86);
      c.hull.position.y = 0.65;
    }
  }

  /** what is left of the window beside an open panel */
  private setBeside() {
    const { share, own, beside } = this;
    if (share > 0 && share < 1 && !this.compact) Object.assign(beside, own, { x: -share, reach: (1 - share) * 0.95, centre: 0.78 });
  }

  /** how the plate is seen on this kind of window, before an entry asks for something else */
  private get plain(): View {
    return this.compact ? VIEW_COMPACT : VIEW;
  }

  /** how a certain entry is seen */
  private viewOf(c: Cell): View {
    return { ...this.plain, el: this.plain.el + raised(c) };
  }

  private get setting() {
    return { ring: PLATE.ring, radius: PLATE.radius, scale: this.compact ? LETTERS_COMPACT : 1 };
  }

  /** where on the window (NDC) a point of the room is while the camera stands where it belongs */
  private project(at: { x: number; y: number; z: number }, stand = this.stand) {
    const { w, h } = this.engine.size;
    const { distance, height, shift } = stand;
    const tall = Math.tan((this.view.fov * DEG) / 2);
    const d = Math.max(0.1, distance - at.z);
    return { x: at.x / (d * tall * (w / h)) + this.own.x, y: (at.y - height) / (d * tall) + shift, d };
  }

  /** letters can be carried as far as the words on either side, and up to the bar at the top */
  private enclose(c: Cell) {
    const { word } = c;
    if (!word) return;
    const { w, h } = this.engine.size;
    const words = this.columns();
    const stand = this.engine.cam.solve({ ...this.viewOf(c), top: this.view.top }, this.own, PLATE.radius, PLATE.height);
    const left = ((words.left ? words.left + 14 : 10) / w) * 2 - 1;
    const right = 1 - ((words.right ? words.right + 14 : 10) / w) * 2;
    // (its front, when it is in the hand: far round the circle that is a good deal further out than the letter)
    const at = (s: number) => {
      const { x, z, yaw } = word.spot(s);
      return this.project({ x: x + Math.sin(yaw) * word.reach, y: 0.15, z: z + Math.cos(yaw) * word.reach }, stand).x;
    };
    c.limits.left = word.find((s) => at(s) - left);
    c.limits.right = word.find((s) => at(s) - right);
    // up to where a letter would pass under the bar
    const bar = this.own.high - 8 / h;
    const under = (y: number) => [c.limits.left, 0, c.limits.right].every((s) => this.project({ ...word.spot(s), y }, stand).y < bar);
    let top = 0.4;
    while (top < 3 && under(top + 0.02)) top += 0.02;
    c.limits.top = top;
    word.fence(c.limits.left, c.limits.right, c.limits.top);
  }

  /**
   * An entry's labels stay between the two columns of words and under the bar.
   * On a phone, upright or held sideways, they stand in rows above the artwork.
   */
  private fence(c: Cell) {
    if (!c.labels) return;
    const { w, h } = this.engine.size;
    const f = this.own;
    const cam = this.engine.cam;
    const v = this.view;
    const tall = Math.tan((v.fov * DEG) / 2);
    const wide = tall * (w / h);
    if (this.rowed) {
      const view = this.viewOf(c);
      const from = Math.max(view.top, c.scene?.tall ?? 0) + LABELS_GAP;
      c.tall = Math.max(LABELS_TOP, from);
      // their size depends on how far away the camera stands, and that on how high they reach
      for (let i = 0; i < 3; i++) {
        const { distance } = cam.solve({ ...view, top: c.tall }, f, PLATE.radius, PLATE.height);
        const room = 2 * wide * distance;
        // (18 px from the edge of the window; sideways the artwork stands on the right, and they are as wide as its side is)
        c.tall = c.labels.rows(room * ((this.compact ? 1 : 1 - f.x) - 36 / w), room / w, from);
      }
      return;
    }
    const { distance, height, shift } = cam.solve(this.viewOf(c), f, PLATE.radius, PLATE.height);
    const words = this.columns();
    const px = (2 * tall * distance) / h;
    const left = ((words.left || w * 0.02) / w) * 2 - 1 + 36 / w;
    const right = 1 - ((words.right || w * 0.02) / w) * 2 - 36 / w;
    c.labels.fence(
      px,
      h,
      (at, hw, hh) => {
        const d = distance - at.z;
        const lo = (left - f.x) * d * wide + hw;
        const hi = (right - f.x) * d * wide - hw;
        at.x = lo > hi ? (lo + hi) / 2 : THREE.MathUtils.clamp(at.x, lo, hi);
        // under the bar (they may come nearer to it than the sculpture), and not much higher than the room
        at.y = Math.min(at.y, (f.high + 20 / h - shift) * d * tall + height - hh, ROOM.ceil + 0.16 - hh);
      },
      (x, y, hw, hh) => c.outline?.taken(x, y, hw, hh) ?? 0,
    );
  }

  // -------------------------------------------------------------------------
  // loading
  // -------------------------------------------------------------------------

  /** what to build next: here, then next door, then the rest while nothing is happening */
  private enqueue() {
    const { at } = this.drive.row;
    this.queue = this.cells
      .filter((c) => c.state === 'empty')
      // (the last one is where a visitor jumps to from anywhere, to get in touch: it comes after those next door)
      .map((c) => ({ c, cost: c.index === this.cells.length - 1 ? Math.min(3.5, Math.abs(c.index - at) * 2) : Math.abs(c.index - at) * 2 + (c.index < at ? 1 : 0) }))
      .sort((a, b) => a.cost - b.cost)
      .map((o) => o.c);
    this.pump();
  }

  /** something is moving that one long frame would show in: the other scenes wait */
  private get busy() {
    const { ripple, labels, scene } = this.current;
    return !!this.intro || !!this.guide || !this.drive.still || this.pointer.dragging || this.engine.veil.on || !ripple.still || !!labels?.tipping || !!scene?.moving;
  }

  /** the others wait, but not while the one in front does: it can't begin before the one that is under way is done */
  private get held() {
    return this.busy && this.current.state === 'ready';
  }

  /** a scene asks before every long piece of its building: the one in front goes on at once, the others when nothing moves */
  private quiet(c: Cell) {
    return c === this.current || !this.alive ? Promise.resolve() : new Promise<void>((go) => this.waiting.push(go));
  }

  private goOn() {
    if (!this.waiting.length || this.held) return;
    for (const go of this.waiting.splice(0)) go();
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
      await this.quiet(c);
      if (!this.alive) {
        release(scene);
        labels?.dispose();
        return;
      }
      let built = true;
      try {
        c.swell.let(scene.art);
        const parts = [scene.art, ...(labels ? [labels.group] : [])];
        if (labels) labels.group.visible = true;
        built = await this.engine.precompile(parts, this.intro ? undefined : () => !this.alive || !this.held);
        if (labels) labels.group.visible = false;
      } catch {
        // compiling up front is only an optimisation
      }
      await this.quiet(c);
      if (!this.alive) return;
      // a driver that refuses a shader would leave a hole in the picture
      if (!built) {
        release(scene);
        labels?.dispose();
        throw new Error('a shader did not build');
      }
      // (somebody who jumps to it on a phone would see its first frame take a second)
      if (c === this.current && !this.intro && this.engine.tier.name === 'low') await this.piecemeal(c, [scene.art, labels?.group]);
      if (!this.alive) {
        release(scene);
        labels?.dispose();
        return;
      }
      c.scene = scene;
      if (this.intro && c === this.current && this.intro.t < WHEN.lifts) scene.doze?.();
      c.labels = labels;
      c.table.add(scene.art);
      c.table.scale.setScalar(scene.scale ?? 1);
      c.confine();
      if (labels) {
        c.outline = new Outline(scene.art, c.table, SWEEPS[c.entry.scene]);
        labels.origin.copy(scene.origin);
        restful(labels.group);
        this.engine.scene.add(labels.group);
      }
      this.fence(c);
      const wanted = c === this.current;
      c.state = 'ready';
      // the visitor is waiting for it: it gathers in front of them
      c.made = wanted && !this.reduced ? 0 : 1;
      c.dress();
      if (!wanted && !this.intro) this.warm(c);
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
    this.warming = { cell: c, ...this.pieces([c.table, c.labels?.group]) };
  }

  /** the same for the one that is wanted now, before it shows: a few pieces a frame, each surface once */
  private piecemeal(c: Cell, from: (THREE.Object3D | undefined)[]) {
    const { items, maps } = this.pieces(from);
    const seen = new Set<THREE.Material>();
    const first = items.filter((i) => !seen.has(i.material) && seen.add(i.material));
    return new Promise<void>((done) => (this.piece = { cell: c, items: first, maps, done }));
  }

  private pieceSome() {
    const p = this.piece;
    if (!p) return;
    if (p.cell !== this.current || (!p.items.length && !p.maps.length)) {
      this.piece = null;
      p.done();
      return;
    }
    if (p.maps.length) this.engine.renderer.initTexture(p.maps.pop()!);
    if (p.items.length) this.hand(p.items.splice(0, PIECES));
  }

  private pieces(from: (THREE.Object3D | undefined)[]) {
    const items: NonNullable<typeof this.warming>['items'] = [];
    const seen = new Set<THREE.BufferGeometry>();
    const maps = new Set<THREE.Texture>();
    for (const g of from)
      g?.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.material) for (const t of mapsOf(m.material)) maps.add(t);
        if (!m.isMesh || !m.geometry || seen.has(m.geometry) || Array.isArray(m.material) || !m.material?.visible) return;
        if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
        seen.add(m.geometry);
        let bytes = 0;
        for (const a of Object.values(m.geometry.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
        items.push({ geometry: m.geometry, material: m.material as THREE.Material, bytes });
      });
    return { items, maps: [...maps] };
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
    let n = 0;
    for (let bytes = 0; n < w.items.length && bytes < WARM_BYTES; n++) bytes += w.items[n].bytes;
    this.hand(w.items.splice(0, n));
  }

  /** the graphics card gets shapes before they are needed */
  private readonly hand = (shapes: readonly Shape[]) => {
    for (const { geometry, material } of shapes) {
      const o = new THREE.Mesh(geometry, material);
      o.frustumCulled = false;
      this.warmScene.add(o);
    }
    this.engine.upload(this.warmScene);
    this.warmScene.clear();
  };

  /** the surfaces a ring needs: a little more of them, for so many ms */
  private finer(c: Cell, ms: number) {
    const t0 = performance.now();
    c.swell.ahead(c.scene!.art, ms, this.hand);
    this.engine.extra += performance.now() - t0;
  }

  private fetchLetters() {
    loadGlyphs()
      .then(async (g) => {
        if (!this.alive) return;
        const c = this.current;
        const word = new Word(c.entry.word, g, this.setting);
        await this.engine.precompile([word.group]).catch(() => {});
        if (!this.alive) return word.dispose();
        this.glyphs = g;
        this.spell(c, word);
      })
      .catch(() => (this.glyphsFailed = true)); // the page's own heading still names the entry
  }

  private spell(c: Cell, word?: Word) {
    if (c.word || (!word && !this.glyphs)) return;
    // one that was waiting may belong to a window of another size
    word?.place(this.setting);
    c.word = word ?? new Word(c.entry.word, this.glyphs!, this.setting);
    c.word.onStray = (stray) => {
      if (c === this.current) this.opts.onStray?.(stray);
    };
    c.root.add(c.word.group);
    this.enclose(c);
  }

  private context(c: Cell): SceneContext {
    return {
      reduced: () => this.reduced,
      compact: () => this.compact,
      prepare: (o) => {
        c.swell.let(o);
        void this.engine.precompile([o]).catch(() => {});
      },
      quiet: () => this.quiet(c),
      camera: this.engine.cam.camera,
      pointer: () => (c === this.current && !this.pointer.at.touch && (this.pointer.inside || this.pointer.holding) ? this.pointer.at : null),
      tint: (color) => {
        if (c === this.current) this.room.tint(color);
      },
      veil: (k, front = false) => {
        const { veil, renderer } = this.engine;
        veil.prepare(renderer);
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
    };
  }

  // -------------------------------------------------------------------------
  // the opening
  // -------------------------------------------------------------------------

  /** the dome on the plate, ready to be shown; the hand that lifts it may be a moment later */
  private async build() {
    const it = this.intro!;
    try {
      const { Opening } = await import('./opening');
      const opening = new Opening(this.context(this.cells[0]));
      const built = await this.engine.precompile([opening.group, this.room.mesh, this.plate.group]);
      if (!this.alive || this.intro !== it || !built) {
        it.failed = true;
        return opening.dispose();
      }
      this.engine.scene.add(opening.group);
      it.it = opening;
      await opening.hand();
    } catch (e) {
      it.failed = true;
      if (process.env.NODE_ENV !== 'production') console.error('the opening', e);
    }
  }

  private updateIntro(real: number) {
    const it = this.intro!;
    const c = this.current;
    if (!it.begun) {
      // where it takes too long the page shows itself without (app/layout.tsx), and so does the stage
      if (it.failed || document.documentElement.dataset.intro === undefined) return this.endIntro();
      if (!it.it) return;
      it.begun = true;
      this.opts.onIntro?.('on');
    }
    // what it needs may still be on its way. A dome that just stands there is a good place to wait
    // for the hand; with the hand on it, for what is under it
    const { armed } = it.it!;
    const rest = (c.word || this.glyphsFailed) && (c.state === 'ready' || c.state === 'failed');
    const stop = (armed && rest) || it.held > PATIENT ? Infinity : it.held < REST ? 0 : armed ? WHEN.lifts : WHEN.comes;
    const t = Math.min(it.t + real, Math.max(it.t, stop));
    it.held += real - (t - it.t);
    it.t = t;
    const seen = it.held + t;
    this.canvas.style.opacity = seen < LIT ? easeOut(seen / LIT).toFixed(3) : '';
    // (the upper edge of the window, over the middle of the plate)
    const { distance, height, shift } = this.engine.cam.stand;
    it.it!.at(t, height + (1 - shift) * distance * Math.tan((this.view.fov * DEG) / 2));
    if (t >= WHEN.lifts && c.scene && !c.here) this.enter(c, 'intro');
    if (t >= WHEN.words && !it.words) {
      it.words = true;
      this.opts.onIntro?.('words');
    }
    if (t >= WHEN.done) this.endIntro();
  }

  /** the opening has run its course, or something ended it */
  private endIntro() {
    const it = this.intro;
    if (!it) return;
    this.intro = null;
    this.canvas.style.opacity = '';
    if (!it.begun) this.enqueue();
    if (it.it) {
      it.it.group.removeFromParent();
      // (a moment later, when nothing moves)
      setTimeout(() => it.it!.dispose(), 1500);
    }
    this.opts.onIntro?.('done');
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
    const to = share > 0 && share < 1 && !this.compact ? 1 : 0;
    this.aside += (to - this.aside) * (this.reduced ? 1 : paced(engine.wall, 7));
    if (!to && this.aside < 1e-4) this.aside = 0;
    engine.timeScale += ((share ? 0 : 1) - engine.timeScale) * paced(engine.wall, 4);
    // behind a panel it comes to a stop, and is then not drawn at all
    if (!share || Math.abs(this.aside - to) > 5e-4 || engine.timeScale > 0.004) return;
    if (!this.drive.still || this.loading || this.queue.length || this.warming || this.fade || current.labels?.flying) return;
    engine.resting = (current.state === 'ready' && current.made >= 1) || current.state === 'failed';
  }

  /** dt: scene time (stops while paused); real: for whatever the visitor set moving */
  private update(dt: number, real: number) {
    this.lastFrame = performance.now();
    const { row } = this.drive;
    if (this.reduced) this.updateFade(real);
    this.moveOver();
    if (this.intro) this.updateIntro(real);
    this.aim(real);
    this.theme();
    this.divide();
    this.room.update(this.reduced ? 1 : real);

    // from one title to the next: closer together the faster they go by
    const step = STEP + (TIGHT - STEP) * smooth(clamp01((Math.abs(row.v) - FAST[0]) / (FAST[1] - FAST[0])));
    const late = this.intro ? coming(this.intro.t) : 0;

    this.guiding(real);
    const { shadows, under } = this.plate;
    shadows.begin();
    under.begin();
    for (const c of this.cells) {
      c.d = c.index - row.x;
      const angle = c.d * step + (c.d === 0 ? late : 0);
      // (what is further round than this has sunk into the plate, title and all)
      if (c.far >= 0.999 && Math.abs(angle) > 2.6) {
        this.away(c, real);
        continue;
      }
      this.spell(c);
      c.root.visible = true;
      this.tick(c, angle, dt, real);
    }
    shadows.end();
    under.end();
    this.feel();
    this.pointer.frame();
    this.goOn();
    this.pieceSome();
    if (!this.busy) {
      const { current: c } = this;
      if (c.scene && c.here && !this.loading && !this.warming && !this.reduced) this.finer(c, FINER_MS);
      this.warmSome();
      if (!this.loading && this.queue.length && !this.warming) this.pump();
    }
    this.engine.cam.camera.updateMatrixWorld();
  }

  /** the letter guide: when it may begin, and what puts an end to it */
  private guiding(real: number) {
    if (!this.guide && !this.ring) return;
    const { current: c, engine, pointer } = this;
    const { word, scene } = c;
    const html = document.documentElement;
    // (nothing lies over the page, and nobody asked for less motion)
    const free = c.here && this.drive.still && !this.share && !this.reduced && !engine.paused && !pointer.pressed && !('overlay' in html.dataset || 'menu' in html.dataset || 'card' in html.dataset);
    if (this.guide) {
      if (!free) this.guide.stop();
      if (!this.guide.update(real, engine.cam.camera, engine.size)) this.guide = null;
      return;
    }
    this.calm = free && !this.intro && !this.fade && !!scene?.performed && !!word && !word.busy ? this.calm + real : 0;
    if (this.calm < CALM) return;
    this.guide = new LetterGuide(word!, word!.letters[SHOWN], this.ring!);
    this.ring = null;
    this.opts.onLetter?.();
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

  /** one entry of which something can be seen; `angle`: how far round the circle its title is */
  private tick(c: Cell, angle: number, dt: number, real: number) {
    const { row } = this.drive;
    const wanted = c.index === row.at;
    // (behind an open panel nobody would see it: it waits until the panel goes)
    if (wanted && c.scene && !this.intro && !this.share) {
      if (!c.met && c.part.seen) this.meet(c);
      if (!c.here && c.far < 0.42) {
        this.arrive(c);
        this.opts.onActions?.();
      }
    } else if (!wanted && (c.met || c.here)) this.depart(c);
    const { scene, word, labels, turn } = c;

    word?.turn(angle);
    word?.update(real, this.reduced ? 0 : THREE.MathUtils.clamp(-row.a * STEP * PLATE.ring * 0.16, -30, 30));

    // (what is under the dome is simply there)
    if (c.made < 1 && scene && this.intro && this.intro.t < WHEN.lifts) c.made = 1;
    // (however slow everything else is: behind an open panel time stands still)
    else if (c.made < 1 && scene) c.made = Math.min(1, c.made + this.engine.wall / GATHER);
    c.dress();
    turn.update(real);
    // (clicked the moment somebody got here: the ring sets off once its surfaces are there, so no frame has to wait for them)
    if (scene && !c.ripple.still && !c.swell.fit) this.finer(c, Math.max(FINER_NOW, this.engine.spare));
    if (c.ripple.still || c.swell.fit) c.ripple.update(real);
    const { pointer: hand } = this;
    const watched = wanted && c.here && hand.there && !this.intro && !this.share && !this.reduced;
    c.follow.update(real, watched ? hand.at : null, !hand.inside, hand.holding);
    const table = (scene?.turnsOne ? 0 : turn.yaw) + c.d * STEP * ALONG;
    c.pose(table);
    scene?.art.updateWorldMatrix(false, false);
    // (how it stands on the plate, whatever turns it)
    const yaw = table + c.follow.yaw;
    if (scene && c.table.visible) {
      const m = c.motion;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const push = this.reduced ? 0 : THREE.MathUtils.clamp(-row.a * 0.55, -24, 24);
      m.yaw = turn.yaw;
      m.yawV = turn.v;
      m.held = turn.held;
      m.tip = turn.tip;
      m.ax = cy * push;
      m.az = sy * push;
      m.near = clamp01(1 - c.far * 2);
      scene.update(dt, this.engine.time, m);
      c.swell.update(c.ripple, scene.art, c.table.matrixWorld);
    }
    // (they finish their way out even while a panel slides over them)
    labels?.update(this.engine.wall, dt, c.root.matrixWorld, this.engine.cam.camera, this.reduced ? 0 : 1);

    // contact shadows
    const { shadows, under } = this.plate;
    const there = c.made * c.part.k;
    if (scene && there > 0.02) {
      const k = c.table.scale.x;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      scene.shadows((px, pz, rx, rz, turnedBy = 0, strength = 0.6, box = 0) =>
        shadows.add((px * cy + pz * sy) * k, (-px * sy + pz * cy) * k, rx * k, rz * k, turnedBy + yaw, strength * there, box),
      );
    }
    if (word?.group.visible) {
      const cy = Math.cos(angle);
      const sy = Math.sin(angle);
      for (const l of word.letters) {
        if (l.sunk >= 1) continue;
        const p = word.footprint(l, PRINT);
        const soft = 1 + p.high * 1.6;
        const pen = p.floor ? under : shadows;
        const deep = word.cap * 0.21;
        pen.add(p.x * cy + p.z * sy, -p.x * sy + p.z * cy, p.w * 1.1 * soft, deep * 1.4 * soft, p.yaw + angle, ((p.floor ? 0.5 : 0.7) / (1 + p.high * 5)) * (1 - l.sunk), 1);
      }
    }
  }

  /** out of sight */
  private away(c: Cell, real: number) {
    c.root.visible = false;
    if (this.intro) return;
    if (c.met || c.here) this.depart(c);
    if (c.word?.busy) c.word.reset();
    // next time it shows its front again
    c.turn.snap();
    c.follow.reset();
    c.ripple.stop();
    c.swell.forget();
    // its labels may still be on their way in
    if (c.labels?.group.visible) c.labels.update(real, 0, c.root.matrixWorld, this.engine.cam.camera, 0);
  }

  /** its sculpture comes into view, and makes its entrance */
  private meet(c: Cell, mode?: EnterMode) {
    c.met = true;
    c.owed = this.engine.paused && !this.reduced;
    const how: EnterMode = this.reduced || c.owed ? 'still' : (mode ?? (c.visits ? 'again' : 'first'));
    c.visits++;
    c.scene?.enter(how);
  }

  /** it has the middle of the room to itself: its labels come out, and it can be used */
  private arrive(c: Cell) {
    c.here = true;
    if (this.reduced) c.labels?.settle(true, c.root.matrixWorld);
    else c.labels?.launch(0.04);
  }

  /** both at once: the opening, and one that has to begin again */
  private enter(c: Cell, mode?: EnterMode) {
    this.meet(c, mode);
    this.arrive(c);
  }

  private depart(c: Cell) {
    c.met = c.here = false;
    c.scene?.leave?.();
    this.engine.veil.k = 0;
    this.engine.veil.front = false;
    this.room.tint(null);
    if (this.reduced) c.labels?.settle(false, c.root.matrixWorld);
    else c.labels?.tuck();
  }

  /** the colours of the room, and how far it has turned over */
  private theme() {
    const d = this.drive;
    SHARED.uThemeA.value = d.a;
    SHARED.uThemeB.value = d.b;
    SHARED.uFan.value.set(d.fan, FAN_SOFT);
    // from a point of the window to where that is in the room
    const { x: W, y: H } = SHARED.uRes.value;
    const { camera, stand } = this.engine.cam;
    SHARED.uFromWindow.value
      .set(2 / W, 0, 0, -1, 0, 2 / H, 0, -1, 0, 0, 2, -1, 0, 0, 0, 1)
      .premultiply(camera.projectionMatrixInverse)
      .premultiply(camera.matrixWorld);
    // (the page's own parts ask the drive what is behind them)
    const tall = Math.tan((camera.fov * DEG) / 2);
    Object.assign(d.eye, { distance: stand.distance, height: stand.height, wide: tall * camera.aspect, tall, x: this.frame.x, y: stand.shift, ceil: this.rowed ? ROOM.high : ROOM.ceil });
    // the opening begins with the lights up, and they go down all at once
    const { intro } = this;
    if (intro) SHARED.uThemeA.value = SHARED.uThemeB.value = lights(intro.t);
    this.room.drawn = intro ? lines(intro.t) : 1;
    this.engine.renderer.setClearColor(SHARED.uThemeA.value > 0.5 ? ENV.light.bg : ENV.dark.bg);
  }

  /**
   * While the room turns over, the sculpture of the one entry is seen as far
   * as the edge on the wall behind it, and that of the next from there on.
   */
  private divide() {
    const { drive } = this;
    const { x: W, y: H } = SHARED.uRes.value;
    // (pulled back beyond the first entry, that is still the one that is seen)
    const i = Math.max(0, Math.floor(drive.row.x));
    const [x, z] = wallAt(clamp01(drive.fan / Math.PI) * Math.PI);
    const at = drive.k <= 0 ? W : drive.k >= 1 ? 0 : Math.round(clamp01(A.set(x, PIVOT, z).project(this.engine.cam.camera).x * 0.5 + 0.5) * W);
    // (its middle is what counts for a shadow)
    const k = smooth(clamp01((at / W - 0.3) / 0.4));
    for (const c of this.cells) {
      const { part } = c;
      const left = c.index === i;
      part.seen = left ? at > 0 : c.index === i + 1 && at < W;
      part.on = part.seen && at > 0 && at < W;
      part.k = part.seen ? (left ? k : 1 - k) : 0;
      if (left) part.box.set(0, 0, at, H);
      else part.box.set(at, 0, W - at, H);
    }
  }

  /** the camera for this moment */
  private aim(real: number) {
    const { row } = this.drive;
    const cam = this.engine.cam;
    const c = this.current;
    const base = this.plain;
    blendViews(this.view, { ...base, top: this.rowed && c.entry.tech.length ? Math.max(base.top, c.tall) : base.top }, real ? paced(real, 5) : 1, this.view);
    // how high it stands belongs to where the visitor is on the line, not to the time
    const i = Math.min(this.cells.length - 1, Math.max(0, Math.floor(row.x)));
    const [here, next] = [this.cells[i], this.cells[Math.min(this.cells.length - 1, i + 1)]].map(raised);
    this.view.el = base.el + lerp(here, next, smooth(clamp01(row.x - i)));
    blendFrames(this.own, this.beside, this.aside, this.frame);
    if (this.intro) {
      // from the middle of the window to where the site has its plate
      const k = settles(this.intro.t);
      blendFrames(this.compact ? ALONE_COMPACT : ALONE, this.own, k, this.frame);
      this.view.top = lerp(DOME.knob + 0.1, base.top, k);
      this.view.el = lerp(base.el, this.view.el, k);
    }
    // so does how far it was tipped, only that this takes a moment; in the visitor's hand it follows at once
    const tip = lerp(this.cells[i].turn.tip, this.cells[Math.min(this.cells.length - 1, i + 1)].turn.tip, smooth(clamp01(row.x - i)));
    cam.tip += (tip - cam.tip) * (c.turn.held ? 1 : paced(real, 14));
    // it steps in a little while the plate turns, and out again
    const f = Math.abs(row.x - Math.round(row.x)) * 2;
    cam.back += (1 - 0.028 * smooth(f) - cam.back) * paced(real, 14);
    cam.solve(this.view, this.own, PLATE.radius, PLATE.height, this.stand);
    cam.update(real, this.view, this.frame, PLATE.radius, PLATE.height);
    this.room.middle(this.frame.x, this.compact ? (this.own.high + this.own.low) / 2 : 0.18);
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
    const l = word?.pick(ray.ray, p.touch ? THUMB : 0);
    if (l && (!hit || l.distance <= hit.distance)) return this.letterTarget(c, l.letter, l.point);
    if (hit) {
      const part = owner.get(hit.object);
      if (part) return this.partTarget(c, part, hit.point.clone());
      return this.labelTarget(c, hit.object, hit.point.clone());
    }
    // the rest: a drag turns the sculpture wherever it begins, and shows so where the sculpture and the plate are.
    // (whether a click has landed on the sculpture is only looked at then: its shapes are too fine to ask in every frame)
    const on = ray.intersectObjects([this.plate.mesh, c.hull], false).length > 0;
    return { key: on ? c : null, cursor: on ? 'grab' : '', click: () => this.touch(c) && this.opts.onUse?.('model') };
  }

  /** a click that nothing else has an answer to: if it landed on the sculpture, a ring runs through that from there */
  private touch(c: Cell) {
    if (!c.scene || !c.here || this.reduced) return false;
    const { x, y } = this.pointer.at;
    const ray = rayAt(x, y, this.engine.cam.camera);
    const hit = ray.intersectObjects(solids(c.scene.art), false).find((h) => shown(h.object));
    if (!hit) return false;
    // (it begins a little inside, so what is in front of it swells toward the viewer)
    const { x: X, y: Y, z: Z } = A.copy(hit.point).addScaledVector(ray.ray.direction, INSIDE);
    const { scale, position } = c.hull;
    const far = Math.hypot(Math.hypot(X, Z) + scale.x, Math.max(Y, position.y + scale.y / 2 - Y));
    const at = c.table.worldToLocal(A);
    c.ripple.hit(at.x, at.y, at.z, far);
    return true;
  }

  /** a drag has begun; the returned function says when it is over whether it was one */
  private using(what: Use, { px, py, t }: PointerState) {
    return (p: PointerState) => {
      const [dx, dy] = [p.px - px, p.py - py];
      if (!p.void && Math.hypot(dx, dy) >= USED) this.opts.onUse?.(what, { dx, dy, ms: p.t - t, touch: p.touch });
    };
  }

  /** a letter: it can be carried off, and nothing else happens to it (what it does under the pointer: feel) */
  private letterTarget(c: Cell, l: Letter, at: THREE.Vector3): Target {
    const word = c.word!;
    return {
      key: l,
      cursor: 'grab',
      letter: true,
      liftable: true,
      grab: (p) => {
        const used = this.using('letter', p);
        word.grab(l, at);
        this.carrying = l;
        this.ring = null;
        this.opts.onLetter?.();
        return {
          // (it follows in feel(), once a frame)
          move() {},
          release: (q) => {
            this.carrying = null;
            word.release(l);
            used(q);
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
      press: (on) => labels.press(body, on),
      click: () => {
        labels.flip(body, this.reduced);
        this.opts.onUse?.('technology');
      },
      grab: (p) => {
        const used = this.using('technology', p);
        const g = labels.grab(body, at);
        if (!g) return null;
        const to = new THREE.Vector3();
        return {
          move: (q) => g.move(this.reach(q, at, 0, to)),
          release: (q) => {
            g.release();
            used(q);
          },
        };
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
        hand.v.transformDirection(INV.copy(c.table.matrixWorld).invert()).multiplyScalar(Math.hypot(p.vx, p.vy) / this.pixels(at) || 0);
      }
      return hand;
    };
    return {
      key: part,
      cursor: part.cursor ?? 'pointer',
      liftable: part.liftable,
      hover: (on) => part.hover?.(on),
      click: () => {
        part.click?.(local);
        if (!part.click || part.rings) this.touch(c);
        this.opts.onUse?.(part.name ?? 'model');
      },
      grab: part.grab
        ? (p) => {
            const used = this.using(part.name ?? 'model', p);
            const g = part.grab!(read(p), p);
            return g
              ? {
                  move: (q) => g.move(read(q), q),
                  release: (q) => {
                    g.release(read(q, true), q);
                    used(q);
                  },
                }
              : null;
          }
        : undefined,
    };
  }

  /** a drag nobody else wanted turns the sculpture */
  private turning(at: PointerState): Grab {
    const c = this.current;
    const { turn } = c;
    turn.hold();
    // dragging across the plate is half a turn
    const wide = this.pixels(A.set(0, 0.4, 0)) * PLATE.radius * 2;
    const k = Math.PI / Math.max(120, wide * 0.75);
    const t0 = at.t;
    let went = 0;
    const used = this.using('model', at);
    return {
      move: (q) => {
        went += q.dx;
        turn.move(q.dx * k, q.touch ? 0 : q.dy * 0.13);
      },
      release: (q) => {
        // a finger that swipes a row of exhibits across asks for the next one of them (all of its way counts: many a thumb stops before it lifts)
        if (q.touch && c.scene?.swipe && Math.abs(went) > ACROSS.least && Math.abs(went) > ACROSS.v * (q.t - t0) && q.vx * went >= 0) c.scene.swipe(went < 0 ? 1 : -1);
        // (what the pointer had turned it by is part of what the visitor sees, and keeps; where only a part is turned, the rest goes on following it)
        if (!c.scene?.turnsOne) turn.yaw += c.follow.hand(q);
        turn.release(q.vx * k, q.touch ? 0 : q.vy * 0.05);
        used(q);
      },
    };
  }

  dispose() {
    this.alive = false;
    for (const go of this.waiting.splice(0)) go();
    this.piece?.done();
    this.guide?.end();
    this.pointer.dispose();
    this.disposers.forEach((d) => d());
    this.canvas.style.opacity = '';
    for (const c of this.cells) {
      c.swell.forget();
      if (c.scene) release(c.scene);
      c.labels?.dispose();
      c.word?.dispose();
      c.hull.geometry.dispose();
    }
    this.room.dispose();
    this.plate.dispose();
    this.engine.dispose();
  }
}
