import * as THREE from 'three';
import { Engine, type TierName } from './engine';
import { loadModel, MODELS } from './assets';
import { Deck } from './deck';
import { Actor } from './actor';
import { Lettering } from './letters';
import { Cable } from './cable';
import { Notes } from './props/notes';
import { SHARED } from './materials';
import { Spring } from '../motion/spring';
import { CHAPTERS, type ChapterId, type Chapter } from './chapters';
import { HOME_CLIPS, dropTheNeedle } from './scenes/home';
import { KARBON_CLIPS } from './scenes/karbon';
import { KAL_CLIPS } from './scenes/kal';
import { GUELPH_CLIPS } from './scenes/guelph';
import { CN_CLIPS } from './scenes/codeninjas';
import { STUDY_CLIPS } from './scenes/studypet';
import { AASHA_CLIPS } from './scenes/aasha';
import { CHROMA_CLIPS } from './scenes/chromaticity';
import { GS_CLIPS } from './scenes/greenshift';
import { WEB_CLIPS } from './scenes/website';
import { ABOUT_CLIPS } from './scenes/about';
import { CONTACT_CLIPS } from './scenes/contact';
import { Intro, INTRO_POSE } from './intro';
import { Transitions } from './transitions';
import { EXPERIENCE } from '@/content/experience';
import { PROJECTS } from '@/content/projects';
import type { CameraPose } from './camera';

const ORDER = Object.keys(CHAPTERS) as ChapterId[];
const DARK_BG = new THREE.Color('#0d0d0d');
const LIGHT_BG = new THREE.Color('#f3f2ee');
const _bg = new THREE.Color();

/**
 * The studio: the persistent cast (turntable, John, the lettering, the
 * headphone cable) plus the chapter currently on stage. Chapters are small
 * scene definitions; switching between them is always interruptible, and a
 * chapter's own props load only when it is about to appear.
 */

export type Listener = () => void;

/** which chapters are jobs and which are projects (for the transitions between them) */
const JOBS = new Set<ChapterId>(EXPERIENCE.map((e) => e.chapter));
const WORKS: ChapterId[] = PROJECTS.map((p) => p.chapter);

/** John is modelled at 1 m; on stage he is a little larger than life next to the deck */
export const ACTOR_SCALE = 1.15;

/**
 * Width over height of the phone the compact framings were composed on (390 × 844). Anything wider for its
 * height gets the same composition measured against its height, so what clears the words there clears them here.
 */
const PHONE_ASPECT = 390 / 844;

/**
 * The wide framings were composed on a 1440 × 900 window. A window wider for its height is framed as if it were
 * only that wide, so the subject keeps its size against the height instead of growing with the width until the
 * lettering runs under the nav (16:9 and wider). The top bar and the nav keep their size in pixels, so on a shorter
 * window the subject shrinks with the band between them, which was this share of the height there.
 */
const WIDE_ASPECT = 1440 / 900;
const WIDE_BAND = (900 - 72 - 76) / 900;

export class Studio {
  readonly engine: Engine;
  deck: Deck | null = null;
  actor: Actor | null = null;
  letters: Lettering | null = null;
  cable: Cable | null = null;
  notes: Notes | null = null;
  readonly stage = new THREE.Group();
  readonly deckHolder = new THREE.Group();
  chapter: Chapter = CHAPTERS.home;
  private previous: Chapter | null = null;
  private pending: Chapter | null = null;
  private anticipation = 0;
  /** things that cross the lens between chapters */
  readonly transitions: Transitions;
  /** where a page in flight will land us (it can be retargeted until it covers the view) */
  private pageTarget: Chapter | null = null;
  /** 0..1: the record surges and its grooves print as halftone (transition anticipation) */
  readonly surge = new Spring(0, { frequency: 3, damping: 1 });
  /** scene props currently on stage (arriving, present or leaving) */
  private live: NonNullable<Chapter['props']>[] = [];
  private listeners = new Set<Listener>();
  readonly theme = new Spring(0, { frequency: 0.9, damping: 1 });
  compact = false;
  ready = false;
  /** true while the opening sequence plays (the DOM holds its UI back) */
  introPlaying = false;
  reduced = false;
  /** seconds since the current chapter became active */
  chapterTime = 0;
  /** scene-owned state, keyed by chapter */
  readonly state = new Map<ChapterId, Record<string, unknown>>();
  private pointerWorld = new THREE.Vector3(0, 0.8, 3);
  readonly visitor = new THREE.Vector3();
  readonly navPoint = new THREE.Vector3();
  private navHover = -1;
  private raycaster = new THREE.Raycaster();
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  intro: Intro | null = null;
  /** the canvas, for its size (it is as tall as the large viewport, so a browser's bars coming and going do not change it) */
  private readonly view: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, opts: { tier?: TierName; intro?: boolean } = {}) {
    this.view = canvas;
    this.compact = window.matchMedia('(max-width: 1023.98px)').matches;
    this.engine = new Engine(canvas, this.poseFor(CHAPTERS.home), opts.tier);
    this.engine.scene.add(this.stage);
    this.stage.add(this.deckHolder);
    this.engine.add({ order: 0, update: (dt) => this.update(dt) });
    // after the camera has moved this frame, so what flies past the lens stays glued to it
    this.transitions = new Transitions(this.engine);
    this.engine.onBeforeRender = (dt) => this.transitions.update(dt);
    if (opts.intro) this.startIntro();
  }

  /** begin the opening sequence; the particles need no models, so it starts at once */
  private startIntro() {
    this.intro = new Intro(this, this.engine.tier.particles);
    this.engine.scene.add(this.intro.points);
    this.introPlaying = true;
    this.engine.cam.jump(this.compact ? { ...INTRO_POSE, shift: [0, 0.2], frac: [0.9, 0.5] } : INTRO_POSE);
    this.engine.room.uniforms.uReveal.value = 0.18;
    if (this.ready) this.intro.prepare();
  }

  skipIntro() {
    this.intro?.finish();
  }

  replayIntro() {
    if (!this.ready || this.chapter.id !== 'home' || this.reduced) return;
    this.intro?.finish();
    this.letters?.clear();
    this.startIntro();
    const d = this.deck!;
    d.motor = false;
    d.armYaw.snap(0);
    d.stylusColor.snap(0);
    d.labelColor.snap(0);
    this.actor!.nod.snap(0);
    this.emitChange();
  }

  emitChange() {
    this.emit();
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  poseFor(ch: Chapter): CameraPose {
    if (this.compact) {
      // composed on a phone held upright: a screen wider for its height (a tablet, a phone on its side)
      // is framed as if it were only that narrow, so the subject keeps its headroom and its place above the words
      const pose = ch.camera.compact;
      const w = this.view.clientWidth || window.innerWidth;
      const h = this.view.clientHeight || window.innerHeight;
      const k = Math.min(1, (PHONE_ASPECT * h) / Math.max(1, w));
      return k < 1 ? { ...pose, frac: [pose.frac[0] * k, pose.frac[1]] } : pose;
    }
    // composed on a 16:10 window: a wider one is framed as if it were 16:10, and on a shorter one the subject
    // shrinks with the band the two bars leave it
    const w = this.view.clientWidth || window.innerWidth;
    const h = this.view.clientHeight || window.innerHeight;
    const bar = (sel: string, px: number) => document.querySelector(sel)?.getBoundingClientRect().height ?? px;
    const band = Math.max(0.5, Math.min(1, (h - bar('.topbar', 72) - bar('.tracknav', 76)) / Math.max(1, h) / WIDE_BAND));
    const k = Math.min(1, (WIDE_ASPECT * h) / Math.max(1, w)) * band;
    let pose = ch.camera.wide;
    if (k < 1) pose = { ...pose, frac: [pose.frac[0] * k, pose.frac[1] * band] };
    if (pose.panelEdge === undefined) return pose;
    const panel = document.querySelector(`[data-chapter="${ch.id}"] .panel`);
    if (!panel || w <= 0) return pose;
    const edge = (panel.getBoundingClientRect().right / w) * 2 - 1;
    return { ...pose, shift: [pose.shift[0] + Math.min(0, edge - pose.panelEdge), pose.shift[1]] };
  }

  async load() {
    // phones and small machines (the low tier) get a lighter John: he is drawn three times a frame
    // (his mesh, its outline and his shadow), most of the scene's triangles
    const johnUrl = this.engine.tier.name === 'low' ? MODELS.johnLow : MODELS.john;
    const [john, deck, letters] = await Promise.all([loadModel(johnUrl), loadModel(MODELS.deck), loadModel(MODELS.letters)]);
    this.deck = new Deck(deck.scene);
    this.deckHolder.add(this.deck.root);
    this.actor = new Actor(john.scene);
    this.actor.root.position.set(0, 0, -0.52);
    this.actor.root.scale.setScalar(ACTOR_SCALE);
    this.stage.add(this.actor.root);
    const ledge = this.deck.sockets.socket_letters;
    this.letters = new Lettering(letters.scene, 0);
    ledge.add(this.letters.group);
    this.cable = new Cable();
    this.stage.add(this.cable.mesh);
    this.notes = new Notes();
    this.stage.add(this.notes.group);
    this.actor.ctx = this;
    // the cable may not pass through the deck or his chest
    this.cable.boxes.push(new THREE.Box3(new THREE.Vector3(-0.72, 0, -0.35), new THREE.Vector3(0.72, 0.405, 0.35)));
    this.cable.colliders.push({ c: new THREE.Vector3(), r: 0.11 }, { c: new THREE.Vector3(), r: 0.06 });
    // compile everything new before it is first drawn (Engine.precompile); meanwhile the stage stays
    // hidden, the opening sequence keeps its knot and the page stays responsive. A deep link may have
    // chosen a chapter already: its set is built now and compiled with the rest.
    this.stage.updateMatrixWorld(true);
    this.stage.visible = false;
    await Promise.all([this.engine.warmUp(), this.chapter.props?.prepare?.(this)]);
    if (this.disposed) return;
    this.stage.visible = true;
    this.ready = true;
    // a deep link chose the chapter before there was a stage: its set comes up with it now
    const props = this.chapter.props;
    if (props) {
      if (!this.live.includes(props)) this.live.push(props);
      props.arrive(this, true);
    }
    this.chapter.enter(this, null, true);
    if (this.intro && !this.intro.done) this.intro.prepare();
    else this.engine.cam.jump(this.poseFor(this.chapter));
    this.emit();
    this.warmNext();
  }

  /**
   * While the visitor reads, build the sets of the chapters nearest ahead (and the one behind) and
   * compile their shaders, one at a time once the current chapter has settled, so that a first visit
   * doesn't stall its transition (Set.prepare). Chapters further off are built when they come up.
   */
  private warmNext() {
    if (this.warmTimer !== null || this.disposed) return;
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      if (this.disposed || !this.ready) return;
      if (this.introPlaying || this.pending || this.transitions.busy || this.chapterTime < 1.2) {
        this.warmNext();
        return;
      }
      const i = ORDER.indexOf(this.chapter.id);
      const near = [ORDER[i + 1], ORDER[i + 2], ORDER[i - 1]];
      const set = near.map((id) => (id ? CHAPTERS[id].props : undefined)).find((p) => p?.prepare && !p.prepared);
      if (!set) return;
      const build = () => {
        if (!this.disposed) void set.prepare!(this).then(() => this.warmNext());
      };
      if ('requestIdleCallback' in window) requestIdleCallback(build, { timeout: 1000 });
      else build();
    }, 600);
  }

  /**
   * Change chapter. A short anticipation (he glances, the record surges and
   * its grooves turn to halftone) leads into a halftone wipe from the record;
   * under the wipe the old props sink into the deck, the lettering flips,
   * the theme turns and the new props rise. A new request during the
   * anticipation simply retargets it; asking for the current chapter cancels.
   */
  go(id: ChapterId, opts: { instant?: boolean } = {}) {
    const next = CHAPTERS[id];
    if (!next) return;
    if (this.introPlaying && next.id !== 'home') this.intro?.finish();
    if (this.userPaused && this.ready) {
      // nothing may move while paused, so cut straight to it
      this.transitions.cancel();
      this.engine.wipe.value = 0;
      this.pending = null;
      this.pageTarget = null;
      this.surge.snap(0);
      if (next !== this.chapter) this.swap(next, true);
      return;
    }
    if (this.transitions.busy) {
      // the page in the air lands there instead, reprinted for it
      this.pageTarget = next;
      this.transitions.retarget(JOBS.has(next.id) ? 'A' : WORKS.includes(next.id) ? 'B' : null, next.theme > 0.5);
      return;
    }
    if (this.pending) {
      this.pending = next === this.chapter ? null : next;
      if (!this.pending) this.surge.target = 0;
      return;
    }
    if (next === this.chapter) return;
    if (opts.instant || !this.ready) {
      this.swap(next, true);
      return;
    }
    if (this.reduced) {
      this.engine.captureWipe('fade');
      this.swap(next, true);
      return;
    }
    this.pending = next;
    this.anticipation = 0.16;
    this.surge.target = 1;
    this.chapter.anticipate?.(this, next.id);
  }

  private swap(next: Chapter, instant: boolean) {
    const prev = this.chapter;
    if (this.ready) {
      prev.exit?.(this, next.id);
      if (prev.props && prev.props !== next.props) prev.props.leave(this, instant);
    }
    this.previous = prev;
    this.chapter = next;
    this.chapterTime = 0;
    if (this.ready) {
      if (next.props) {
        if (!this.live.includes(next.props)) this.live.push(next.props);
        next.props.arrive(this, instant);
      }
      next.enter(this, prev.id, instant);
      this.warmNext();
    }
    const pose = this.poseFor(next);
    if (instant) this.engine.cam.jump(pose);
    else this.engine.cam.go(pose, next.cameraHz ?? 0.85);
    this.theme.target = next.theme;
    if (instant) this.theme.snap(next.theme);
    this.emit();
  }

  /** on every resize: a new layout, or a framing that follows the screen's shape (and, wide, its column of words) */
  setCompact(c: boolean) {
    this.compact = c;
    // the opening sequence has the camera; it hands it over through poseFor when it is done
    if (this.introPlaying) return;
    this.engine.cam.go(this.poseFor(this.chapter), 1.4);
  }

  /** pointer in NDC; feeds parallax and his attention */
  setPointer(x: number, y: number) {
    this.engine.cam.setPointer(x, y);
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.engine.cam.camera);
    // a point on a plane a little in front of him
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.6);
    this.raycaster.ray.intersectPlane(plane, this.pointerWorld);
  }

  get pointer() {
    return this.pointerWorld;
  }

  /** the nav item under the pointer (or -1) so he can glance at it */
  setNavHover(i: number) {
    this.navHover = i;
  }

  get hoveredNav() {
    return this.navHover;
  }

  setReduced(r: boolean) {
    this.reduced = r;
    this.engine.reduced = r;
    this.engine.cam.parallaxAmount = r ? 0 : 1;
    if (this.actor) this.actor.reduced = r;
  }

  /** the visitor paused the animation (the engine can also be held for other reasons) */
  private userPaused = false;

  setPaused(p: boolean) {
    this.userPaused = p;
    this.engine.paused = p;
  }

  /**
   * Run a leaving set's tick. Its chapter has already handed the deck, John,
   * the lettering and the camera to the next one, so whatever the tick does to
   * them is undone or ignored: it can only move and fade its own things.
   */
  hushed(fn: () => void) {
    const d = this.deck;
    const a = this.actor;
    const l = this.letters;
    const n = this.notes;
    const cam = this.engine.cam;
    const kept = d && {
      motor: d.motor,
      hold: d.hold,
      pitch: d.pitch,
      rpm: d.rpm,
      speed: d.speed,
      scratch: d.scratch,
      scratchVel: d.scratchVel,
      armYaw: d.armYaw.target,
      armLift: d.armLift.target,
      labelColor: d.labelColor.target,
      stylusColor: d.stylusColor.target,
    };
    if (a) a.hushed = true;
    if (l) l.hushed = true;
    if (n) n.hushed = true;
    cam.hushed = true;
    try {
      fn();
    } finally {
      if (a) a.hushed = false;
      if (l) l.hushed = false;
      if (n) n.hushed = false;
      cam.hushed = false;
      if (d && kept) {
        d.motor = kept.motor;
        d.hold = kept.hold;
        d.pitch = kept.pitch;
        d.rpm = kept.rpm;
        d.speed = kept.speed;
        d.scratch = kept.scratch;
        d.scratchVel = kept.scratchVel;
        d.armYaw.target = kept.armYaw;
        d.armLift.target = kept.armLift;
        d.labelColor.target = kept.labelColor;
        d.stylusColor.target = kept.stylusColor;
      }
    }
  }

  private update(dt: number) {
    if (this.intro && !this.intro.done) this.intro.update(dt);
    if (!this.ready) return;
    this.chapterTime += dt;
    // transition anticipation -> wipe + swap
    if (this.pending) {
      this.anticipation -= dt;
      // a sleeve still crossing finishes first (the next one would need its seam)
      if (this.anticipation <= 0 && !this.transitions.sleeving) {
        const n = this.pending;
        this.pending = null;
        const from = this.chapter.id;
        const record = this.deck!.recordFixed(0, 0, new THREE.Vector3());
        const crossesSides = (JOBS.has(from) && WORKS.includes(n.id)) || (WORKS.includes(from) && JOBS.has(n.id));
        if (crossesSides) {
          // a page lifts off the record and flies at you; the chapter changes behind it
          this.pageTarget = n;
          this.transitions.startPage(record, WORKS.includes(n.id) ? 'B' : 'A', n.theme > 0.5, () => {
            const to = this.pageTarget ?? n;
            this.pageTarget = null;
            if (to !== this.chapter) this.swap(to, false);
            // hidden behind the page, so it can turn at once
            this.theme.snap(to.theme);
            this.surge.target = 0;
          });
        } else if (WORKS.includes(from) && WORKS.includes(n.id)) {
          // project to project: the next sleeve slides across the frame. Going
          // forward it crosses left to right, so the side with the words turns
          // over first; behind it the new scene is already in its light or dark.
          const dir = WORKS.indexOf(n.id) > WORKS.indexOf(from) ? -1 : 1;
          this.transitions.startSleeve(dir, n.title, n.label.side, n.theme > 0.5);
          this.swap(n, false);
          this.theme.snap(n.theme);
          this.surge.target = 0;
        } else {
          const o = record.project(this.engine.cam.camera);
          this.engine.captureWipe('dots');
          this.engine.setWipeOrigin(o.x * 0.5 + 0.5, o.y * 0.5 + 0.5);
          this.swap(n, false);
          this.surge.target = 0;
        }
      }
    }
    this.surge.step(dt);
    this.deck!.surge = this.surge.value;
    for (const p of this.live) p.update(this, dt);
    this.live = this.live.filter((p) => !p.gone);
    this.theme.step(dt);
    SHARED.uTheme.value = this.theme.value;
    this.engine.renderer.setClearColor(_bg.lerpColors(DARK_BG, LIGHT_BG, this.theme.value));
    const cam = this.engine.cam.camera;
    this.visitor.copy(cam.position);
    // a point just under the bottom edge of the screen, where the nav lives
    this.navPoint.set(0, -0.92, 0.5).unproject(cam);
    this.chapter.update?.(this, dt);
    this.actor!.step(dt);
    this.deck!.update(dt);
    this.notes!.update(dt);
    this.actor!.animate(dt);
    for (const p of this.live) if (!p.waiting) p.late?.(this);
    this.letters!.update(dt);
    // cable from the left cup to the jack on the back of the deck
    const a = this.actor!.socket('socket_cable', new THREE.Vector3());
    const b = this.deck!.socket('socket_cable', new THREE.Vector3());
    const rig = this.actor!.rig;
    rig.worldPos('chest', this.cable!.colliders[0].c);
    this.cable!.colliders[0].c.y += 0.06;
    rig.worldPos('upperarm_L', this.cable!.colliders[1].c);
    this.cable!.update(dt, a, b);
  }

  /** development: play a named clip ("needleDrop" restarts the record first) */
  debugPlay(name: string) {
    if (name === 'needleDrop') return dropTheNeedle(this);
    const c = HOME_CLIPS[name] ?? KARBON_CLIPS[name] ?? KAL_CLIPS[name] ?? GUELPH_CLIPS[name] ?? CN_CLIPS[name] ?? STUDY_CLIPS[name] ?? AASHA_CLIPS[name] ?? CHROMA_CLIPS[name] ?? GS_CLIPS[name] ?? WEB_CLIPS[name] ?? ABOUT_CLIPS[name] ?? CONTACT_CLIPS[name];
    if (c && this.actor) this.actor.play(c, { restart: true });
  }

  dispose() {
    this.disposed = true;
    if (this.warmTimer !== null) clearTimeout(this.warmTimer);
    this.transitions.dispose();
    this.engine.dispose();
    this.listeners.clear();
  }
}
