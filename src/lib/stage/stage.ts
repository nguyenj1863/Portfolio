import * as THREE from 'three';
import { Engine } from './engine';
import { Room } from './room';
import { SHARED } from './shared';
import { ENV } from './palette';
import { createLetterMaterial, createPlinth, PLINTH_SHADOWS, Word, type GlyphSet } from './type';
import { loadGlyphs } from './assets';
import { SCENE_LOADERS } from './scenes';
import type { EnterMode, StageScene } from './scenes/types';
import type { CameraPose } from './camera';
import { IntroFormation, INTRO } from './intro';
import { onTick } from '../motion/ticker';
import { backOut, clamp01, easeOut, win } from './scenes/motion';
import { WAVE, bandOf, frontAt, secondsTo } from './wave';
import type { SceneKey, Theme } from '@/content/stops';

/**
 * The stage: one persistent canvas for the whole site. It owns the room, the
 * plinth, the physical words and every scene, and moves between them:
 *
 * - the leaving scene's dots disperse while the arriving one assembles, a
 *   beat later, so the two overlap;
 * - the old word tips back into the plinth, the new one rises;
 * - a halftone wave carries the room from one theme to the other;
 * - the camera glides only if the new scene frames itself differently.
 *
 * Every part is driven toward a target each frame, so a new request at any
 * moment simply changes the targets: transitions interrupt cleanly and never
 * queue. Scenes load on demand (each is its own chunk) and the stage keeps
 * only the current one and its neighbours in memory.
 *
 * With reduced motion none of that moves: the picture fades out, everything
 * changes while nothing shows, and it fades back in.
 *
 * On a normal first visit to the homepage it also plays the opening (see
 * intro.ts): a knot of points collapses into one point, which bursts into the
 * homepage's own dots.
 */

export interface Shot {
  scene: SceneKey;
  word: string;
  theme: Theme;
}

export interface StageOptions {
  reduced: boolean;
  /** play the opening before the first shot (homepage entries only) */
  intro: boolean;
  /** when the browser called back (ms) while there was nothing to draw: its own pace, which no resolution beats (pace.ts) */
  beats?: readonly number[];
  /** the opening's text may appear now */
  onReveal?: () => void;
  /** the opening is over; navigation may begin */
  onIntroDone?: () => void;
  /** a scene could not be built: the page should show its still instead */
  onSceneError?: (key: SceneKey) => void;
}

interface Slot {
  key: SceneKey;
  scene: StageScene | null;
  failed: boolean;
  presence: number;
  target: number;
  /** seconds before the presence starts moving toward the target */
  delay: number;
  /** how to enter once the scene exists and its delay has run out */
  pending: EnterMode | null;
  /** seconds spent fully hidden (eviction) */
  hidden: number;
}

/** seconds for a scene to disperse, to assemble, and the beat between them */
const LEAVE = 0.38;
const ENTER = 0.52;
const OVERLAP = 0.18;
/** reduced motion: seconds to fade out and back in (the words' fades in globals.css match), and how long
 *  the picture may wait in between for a scene that is still being built (at a change, on arrival) */
const FADE_OUT = 0.14;
const FADE_IN = 0.22;
const FADE_WAIT = 0.4;
const FADE_WAIT_FIRST = 1.5;
/** world point the opening's knot turns around and collapses into */
const KNOT_CENTRE = new THREE.Vector3(0.06, 0.98, -0.1);
/** the homepage's framing with the subject centred (the words are not there yet) */
const INTRO_WIDE: CameraPose = { target: [0.04, 0.9, 0], az: 0, el: 7, fov: 26, fit: [3.3, 2.45], frac: [0.64, 0.88], shift: [0, 0.02] };
const INTRO_COMPACT: CameraPose = { target: [0.02, 0.85, 0], az: 0, el: 9, fov: 32, fit: [3.0, 2.35], frac: [0.96, 0.62], shift: [0, 0.06] };

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

/** whether an object and everything above it is visible */
function shown(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/**
 * Free a scene, and any texture its materials still hold: a net under each
 * scene's own dispose, which lists its textures by hand. Freeing a texture
 * twice is harmless, and no texture is shared between scenes.
 */
function release(scene: StageScene) {
  const textures = new Set<THREE.Texture>();
  scene.group.traverse((o) => {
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
  readonly room: Room;
  readonly plinth: THREE.Mesh;
  private glyphs: GlyphSet | null = null;
  private letterMat = createLetterMaterial();
  private words = new Map<string, Word>();
  private word: Word | null = null;
  private wantWord: { text: string; delay: number } | null = null;
  private slots = new Map<SceneKey, Slot>();
  private visits = new Map<SceneKey, number>();
  private current: SceneKey | null = null;
  private keep = new Set<SceneKey>();
  private queue: SceneKey[] = [];
  private loading = false;
  private compact = false;
  private reduced: boolean;
  private spacing: number;
  private waveT = 1;
  private waveSpeed = 0;
  private waveDir = new THREE.Vector2(-0.8, 0.6);
  private waveStart = new THREE.Vector2();
  /** what the visitor asked for last */
  private shot: Shot | null = null;
  /** reduced motion: a change under way */
  private fade: { phase: 'out' | 'wait' | 'in'; alpha: number; waited: number; limit: number } | null = null;
  private intro: {
    t: number;
    /** the choreography's clock: it may wait at the contraction for the homepage to load */
    c: number;
    hold: number;
    form: IntroFormation;
    key: SceneKey;
    burst: 'wait' | 'on' | 'done' | 'skipped';
    letters: boolean;
    revealed: boolean;
    camera: boolean;
  } | null = null;
  private pointer = { x: 0, y: 0, moved: false, inside: false };
  private hover: THREE.Object3D | null = null;
  private disposers: (() => void)[] = [];
  private alive = true;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly opts: StageOptions,
  ) {
    this.reduced = opts.reduced;
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    this.compact = w / h < 1.05;
    this.engine = new Engine(canvas, { target: [0.04, 0.86, 0], az: 0, el: 7, fov: 26, fit: [3.2, 2.3], frac: [0.64, 0.88], shift: [0.2, 0.03] }, undefined, opts.beats);
    this.fitBand();
    this.engine.reduced = opts.reduced;
    SHARED.uMotion.value = opts.reduced ? 0.25 : 1;
    this.spacing = 0.0046 * this.engine.tier.spacing;
    this.room = new Room();
    this.engine.scene.add(this.room.group);
    this.plinth = createPlinth();
    this.engine.scene.add(this.plinth);
    this.engine.add({ order: 0, update: (dt, t, real) => this.update(dt, t, real) });
    this.disposers.push(onTick((dt) => this.engine.frame(dt), 100));
    loadGlyphs()
      .then((g) => {
        if (!this.alive) return;
        this.glyphs = g;
        if (this.wantWord) this.setWord(this.wantWord.text, this.wantWord.delay);
        if (this.reduced) this.word?.snap(true);
      })
      .catch(() => {
        // the words are decoration: the page's own heading still names the stop
      });
    this.listen();
  }

  // -------------------------------------------------------------------------
  // navigation
  // -------------------------------------------------------------------------

  /**
   * Move to a shot. `dir` is +1 going forward, -1 back, 0 for a jump (the
   * wave's direction follows it). The first call places everything at once,
   * or plays the opening when the options ask for it.
   */
  show(shot: Shot, dir: 1 | -1 | 0 = 1) {
    const first = this.current === null;
    if (this.intro && !first) this.finishIntro();
    const theme = shot.theme === 'light' ? 1 : 0;
    this.shot = shot;
    if (this.reduced) {
      this.enterScene(shot.scene, 0, 'still');
      if (first) this.fade = { phase: 'wait', alpha: 0, waited: 0, limit: FADE_WAIT_FIRST };
      else this.fade = { phase: 'out', alpha: this.fade?.alpha ?? 1, waited: 0, limit: FADE_WAIT };
      return;
    }
    if (first) {
      this.setTheme(theme, 0, true);
      if (this.opts.intro && !this.engine.paused) {
        this.startIntro(shot);
        return;
      }
      this.setWord(shot.word, 0.15);
      this.enterScene(shot.scene, 0);
      return;
    }
    this.setTheme(theme, dir);
    this.setWord(shot.word, OVERLAP + 0.02);
    this.enterScene(shot.scene, OVERLAP);
  }

  /** put everything where the last shot wants it, at once */
  private cut() {
    if (!this.shot) return;
    this.setTheme(this.shot.theme === 'light' ? 1 : 0, 0, true);
    this.setWord(this.shot.word, 0);
    this.word?.snap(true);
    for (const w of this.words.values()) if (w !== this.word) w.snap(false);
    for (const s of this.slots.values()) {
      s.delay = 0;
      s.presence = s.key === this.current && s.scene ? 1 : 0;
    }
    const pose = this.poseFor(this.current);
    if (pose) this.engine.cam.jump(pose);
  }

  /** reduced motion: the picture fades out, changes, and fades back in */
  private updateFade(dt: number) {
    const s = this.current ? this.slots.get(this.current) : null;
    // a scene that took longer than the picture could wait: it comes the same way
    if (!this.fade && s?.scene && s.target === 1 && s.presence === 0) this.fade = { phase: 'out', alpha: 1, waited: 0, limit: 0 };
    const f = this.fade;
    if (!f) return;
    if (f.phase === 'out') {
      f.alpha = Math.max(0, f.alpha - dt / FADE_OUT);
      if (f.alpha === 0) f.phase = 'wait';
    } else if (f.phase === 'in') {
      f.alpha = Math.min(1, f.alpha + dt / FADE_IN);
      if (f.alpha === 1) this.fade = null;
    }
    if (f.phase === 'wait') {
      const settled = !s || !!s.scene || s.failed;
      if (settled || f.waited >= f.limit) {
        this.cut();
        f.phase = 'in';
      }
      f.waited += dt;
    }
    this.canvas.style.opacity = f.alpha < 1 ? f.alpha.toFixed(3) : '';
  }

  /**
   * Wide poses are composed for a 900 px tall window, where the top bar and
   * the timeline leave 84% of the height between them. A shorter window (a
   * landscape phone) gives the bars a larger share, so the subject's height
   * shrinks to the room that is left; and a window wider than 16:10 does not
   * bring the subject closer than it was there. Compact poses are composed
   * per scene for the space above the words, so they stay as they are.
   */
  private fitBand() {
    let k = 1;
    if (!this.compact) {
      const cs = getComputedStyle(document.documentElement);
      const bars = (parseFloat(cs.getPropertyValue('--top-h')) || 64) + (parseFloat(cs.getPropertyValue('--nav-h')) || 76);
      k = Math.min(1, (1 - bars / Math.max(1, innerHeight)) / (1 - 140 / 900));
    }
    this.engine.cam.heightScale = k;
    this.engine.cam.composedAspect = this.compact ? 0 : 1.6;
  }

  /** scenes worth having ready: the neighbours of the current stop */
  preload(keys: SceneKey[]) {
    this.keep = new Set(keys);
    if (this.current) this.keep.add(this.current);
    for (const k of keys) {
      if (!this.slots.has(k)) {
        this.slot(k);
      }
    }
  }

  /** the current scene's framing for this viewport */
  private poseFor(key: SceneKey | null): CameraPose | null {
    const s = key ? this.slots.get(key)?.scene : null;
    return s ? s.pose(this.compact) : null;
  }

  private slot(key: SceneKey) {
    let s = this.slots.get(key);
    if (!s) {
      s = { key, scene: null, failed: false, presence: 0, target: 0, delay: 0, pending: null, hidden: 0 };
      this.slots.set(key, s);
      this.queue.push(key);
      this.pump();
    }
    return s;
  }

  private enterScene(key: SceneKey, delay: number, mode?: EnterMode) {
    if (this.current && this.current !== key) {
      const old = this.slots.get(this.current);
      if (old) {
        old.target = 0;
        old.delay = 0;
        old.pending = null;
      }
    }
    const was = this.current;
    this.current = key;
    this.keep.add(key);
    const s = this.slot(key);
    if (was === key && s.target === 1) return;
    s.target = 1;
    s.delay = s.presence > 0.02 ? 0 : delay;
    const n = this.visits.get(key) ?? 0;
    s.pending = mode ?? (this.reduced ? 'still' : n === 0 ? 'first' : 'again');
    // load this one before anything else
    const qi = this.queue.indexOf(key);
    if (qi > 0) {
      this.queue.splice(qi, 1);
      this.queue.unshift(key);
    }
    const pose = this.poseFor(key);
    if (pose && !this.reduced) this.engine.cam.go(pose, 0.9);
  }

  /** build queued scenes one at a time (sampling is heavy; one at a time keeps the page responsive) */
  private pump(): void {
    if (this.loading || !this.queue.length || !this.alive) return;
    const key = this.queue.shift()!;
    const s = this.slots.get(key);
    if (!s || s.scene || s.failed) return this.pump();
    this.loading = true;
    SCENE_LOADERS[key]({ spacing: this.spacing, reduced: this.reduced, camera: this.engine.cam.camera, compact: () => this.compact })
      .then(async (scene) => {
        if (!this.alive || this.slots.get(key) !== s) {
          release(scene);
          return;
        }
        scene.group.visible = false;
        scene.setPresence(0, 0.5);
        this.engine.scene.add(scene.group);
        try {
          await this.engine.precompile([scene.group]);
        } catch {
          // compiling up front is only an optimisation
        }
        s.scene = scene;
        // during the opening the camera holds on the knot; it moves when the words arrive
        if (this.current === key && !this.intro && !this.reduced) {
          const pose = scene.pose(this.compact);
          this.engine.cam.go(pose, 0.9);
        }
      })
      .catch(() => {
        s.failed = true;
        this.opts.onSceneError?.(key);
      })
      .finally(() => {
        this.loading = false;
        this.pump();
      });
  }

  /** is the scene for this key built (or has it failed)? */
  settled(key: SceneKey) {
    const s = this.slots.get(key);
    return !!s && (!!s.scene || s.failed);
  }

  // -------------------------------------------------------------------------
  // words
  // -------------------------------------------------------------------------

  private setWord(text: string, delay: number) {
    if (this.word && this.word.text === text && this.word.letters.every((l) => l.target === 1)) return;
    if (this.word && this.word.text !== text) this.word.setTarget(false, 0.022, 'left');
    if (!this.glyphs) {
      this.wantWord = { text, delay };
      return;
    }
    this.wantWord = null;
    let w = this.words.get(text);
    if (!w) {
      w = new Word(text, this.glyphs, this.letterMat);
      w.snap(false);
      this.engine.scene.add(w.group);
      this.words.set(text, w);
    }
    w.setTarget(true, 0.042, 'left', delay);
    this.word = w;
  }

  // -------------------------------------------------------------------------
  // theme wave
  // -------------------------------------------------------------------------

  private setTheme(theme: number, dir: number, instant = false) {
    const A = SHARED.uThemeA;
    const B = SHARED.uThemeB;
    if (instant) {
      A.value = theme;
      B.value = theme;
      this.waveT = 1;
      this.waveSpeed = 0;
      this.engine.renderer.setClearColor(theme ? ENV.light.bg : ENV.dark.bg);
      return;
    }
    if (A.value === B.value) {
      if (A.value === theme) return;
      B.value = theme;
      this.waveT = 0;
      this.waveSpeed = 1;
      // forward: the wave rises from the lower left, where the words are, so they change colour
      // with the room around them; back: it falls from the upper right
      const { x: W, y: H } = SHARED.uRes.value;
      if (dir >= 0) {
        this.waveStart.set(0, 0);
        this.waveDir.set(0.62, 0.78).normalize();
      } else {
        this.waveStart.set(W, H);
        this.waveDir.set(-0.62, -0.78).normalize();
      }
    } else {
      // a wave is crossing: carry on, or run it back
      this.waveSpeed = theme === B.value ? 1 : -1;
    }
  }

  /** from the wave's first corner to its last, in device pixels */
  private waveSpan() {
    const { x: W, y: H } = SHARED.uRes.value;
    return Math.abs(this.waveDir.x) * W + Math.abs(this.waveDir.y) * H;
  }

  /** seconds until the wave is half over a point of the window (CSS px); 0 when none is on its way there */
  waveReaches(x: number, y: number) {
    if (SHARED.uThemeA.value === SHARED.uThemeB.value) return 0;
    const { x: W, y: H } = SHARED.uRes.value;
    const { w, h } = this.engine.size;
    const dx = (x / w) * W - this.waveStart.x;
    const dy = (1 - y / h) * H - this.waveStart.y;
    return secondsTo(dx * this.waveDir.x + dy * this.waveDir.y, this.waveSpan(), this.waveT, this.waveSpeed);
  }

  private updateWave(dt: number) {
    const A = SHARED.uThemeA;
    const B = SHARED.uThemeB;
    if (A.value === B.value) return;
    this.waveT = clamp01(this.waveT + (this.waveSpeed * dt) / WAVE);
    const span = this.waveSpan();
    SHARED.uWaveDir.value.copy(this.waveDir);
    SHARED.uWaveCell.value = 22 * SHARED.uPx.value;
    SHARED.uWave.value.set(this.waveStart.x, this.waveStart.y, frontAt(this.waveT, span), bandOf(span));
    if (this.waveT >= 1) {
      A.value = B.value;
      this.engine.renderer.setClearColor(B.value ? ENV.light.bg : ENV.dark.bg);
    } else if (this.waveT <= 0) {
      B.value = A.value;
    }
  }

  // -------------------------------------------------------------------------
  // the opening
  // -------------------------------------------------------------------------

  private startIntro(shot: Shot) {
    const form = new IntroFormation(KNOT_CENTRE);
    this.engine.scene.add(form.points);
    this.intro = { t: 0, c: 0, hold: 0, form, key: shot.scene, burst: 'wait', letters: false, revealed: false, camera: false };
    this.current = shot.scene;
    this.keep.add(shot.scene);
    const s = this.slot(shot.scene);
    s.target = 1;
    s.presence = 0;
    s.pending = null;
    this.wantWord = null;
    this.introWord = shot.word;
    this.room.reveal.value = 0.42;
    this.room.material.uniforms.uLineK.value = 0.22;
    this.room.group.scale.setScalar(0.86);
    this.plinth.position.y = -0.34;
    // the knot is framed on its own; the composition moves aside for the text later
    this.engine.cam.jump(this.compact ? INTRO_COMPACT : INTRO_WIDE);
  }

  private introWord = '';

  private updateIntro(dt: number) {
    const it = this.intro!;
    it.t += dt;
    const s = this.slot(it.key);
    const ready = !!s.scene || s.failed;
    // the choreography waits at the contraction (at most INTRO.maxHold) for the homepage to exist
    const waiting = !ready && it.c >= INTRO.contract && it.hold < INTRO.maxHold;
    if (waiting) it.hold += dt;
    else it.c += dt;
    const c = it.c;
    // anticipation: a breath outward, then an accelerating fall into one point
    const k = win(c, INTRO.contract, INTRO.burst - 0.02);
    const contract = k < 0.2 ? -0.07 * Math.sin((k / 0.2) * Math.PI * 0.5) : -0.07 + 1.07 * Math.pow((k - 0.2) / 0.8, 3);
    // the collapsing knot concentrates into a flare that the homepage bursts out of
    const flash = c < INTRO.burst ? Math.pow(clamp01((contract - 0.35) / 0.65), 2) : Math.exp(-(c - INTRO.burst) / 0.14);
    it.form.set(it.t, contract, flash);

    // the homepage bursts out of that point
    if (it.burst === 'wait' && c >= INTRO.burst) {
      if (s.scene) {
        it.burst = 'on';
        SHARED.uBurst.value = 1;
        SHARED.uBurstFrom.value.copy(KNOT_CENTRE);
        s.scene.group.visible = true;
        s.scene.enter('intro');
        this.visits.set(it.key, (this.visits.get(it.key) ?? 0) + 1);
      } else {
        // still not here: it will assemble the ordinary way when it arrives
        it.burst = 'skipped';
        s.pending = 'first';
        s.delay = 0;
      }
    }
    if (it.burst === 'on' && s.scene) {
      const appear = win(c, INTRO.burst, INTRO.burst + 0.8);
      s.presence = appear;
      s.scene.setPresence(appear, 0);
      if (appear >= 1) {
        it.burst = 'done';
        SHARED.uBurst.value = 0;
      }
    }

    // the room opens out, the plinth rises through the floor, the letters climb onto it
    const r = easeOut(win(c, INTRO.room, INTRO.room + 0.8));
    this.room.reveal.value = 0.42 + 0.58 * r;
    this.room.material.uniforms.uLineK.value = 0.22 + 0.78 * r;
    this.room.group.scale.setScalar(0.86 + 0.14 * r);
    this.plinth.position.y = -0.34 * (1 - backOut(win(c, INTRO.room - 0.1, INTRO.room + 0.5)));
    if (!it.letters && c >= INTRO.letters) {
      it.letters = true;
      this.setWord(this.introWord, 0);
      if (this.word) this.word.setTarget(true, 0.05, 'centre');
    }
    // the picture moves over for the words. On a phone they come in where the plinth was, so it goes sooner
    if (!it.camera && c >= (this.compact ? INTRO.room : INTRO.reveal - 0.1)) {
      it.camera = true;
      const pose = this.poseFor(it.key);
      if (pose) this.engine.cam.go(pose, 0.75);
    }
    if (!it.revealed && c >= INTRO.reveal) {
      it.revealed = true;
      this.opts.onReveal?.();
    }
    if (c >= INTRO.done) this.finishIntro();
  }

  /** end the opening now (it has run its course, or the visitor navigated during it) */
  private finishIntro() {
    const it = this.intro;
    if (!it) return;
    this.intro = null;
    this.engine.scene.remove(it.form.points);
    it.form.dispose();
    SHARED.uBurst.value = 0;
    this.room.reveal.value = 1;
    this.room.material.uniforms.uLineK.value = 1;
    this.room.group.scale.setScalar(1);
    this.plinth.position.y = 0;
    const s = this.slots.get(it.key);
    if (s) {
      if (it.burst === 'wait') {
        s.pending = this.reduced ? 'still' : 'again';
        s.delay = 0;
      }
      if (s.scene && it.burst === 'on') {
        s.presence = 1;
        s.scene.setPresence(1, 0);
      }
    }
    if (!it.letters) this.setWord(this.introWord, 0);
    const pose = this.poseFor(it.key);
    if (pose && !it.camera) this.engine.cam.go(pose, 0.9);
    if (!it.revealed) this.opts.onReveal?.();
    this.opts.onIntroDone?.();
  }

  get introPlaying() {
    return !!this.intro;
  }

  // -------------------------------------------------------------------------
  // the frame
  // -------------------------------------------------------------------------

  /** dt and t: scene time (stops while paused); real: for what the visitor set moving */
  private update(dt: number, t: number, real: number) {
    if (this.intro) this.updateIntro(real);
    if (this.reduced) this.updateFade(real);
    this.updateWave(real);

    let lead: Slot | null = null;
    for (const s of this.slots.values()) {
      const introOwned = this.intro && this.intro.key === s.key && this.intro.burst !== 'skipped';
      if (!introOwned) {
        if (s.delay > 0) s.delay -= real;
        else if (s.presence !== s.target && !this.reduced) {
          const up = s.target > s.presence;
          const step = real / (up ? ENTER : LEAVE);
          s.presence = up ? Math.min(s.target, s.presence + step) : Math.max(s.target, s.presence - step);
        }
        if (s.scene) {
          if (s.pending && s.delay <= 0) {
            // while paused a scene arrives composed, as with reduced motion: frozen at its first
            // frame it could stand there half built; it starts playing when the visitor resumes
            let mode = s.pending;
            if (this.engine.paused && mode !== 'still') mode = 'still';
            if (this.engine.paused && !this.reduced) this.stillWhilePaused.add(s.key);
            s.scene.enter(mode);
            if (mode !== 'intro') this.visits.set(s.key, (this.visits.get(s.key) ?? 0) + 1);
            s.pending = null;
          }
          s.scene.setPresence(s.presence, 0.55);
        }
      }
      const sc = s.scene;
      if (!sc) continue;
      const shown = s.presence > 0.001 || (s.target > 0 && s.delay <= 0);
      sc.group.visible = shown;
      if (shown) {
        s.hidden = 0;
        sc.update(dt, t);
        if (!lead || s.presence > lead.presence) lead = s;
      } else {
        s.hidden += real;
        // out of the way and not a neighbour: give its memory back
        if (s.hidden > 3 && !this.keep.has(s.key) && s.key !== this.current) {
          this.engine.scene.remove(sc.group);
          release(sc);
          this.slots.delete(s.key);
        }
      }
    }
    // the most present scene darkens the plinth
    if (lead?.scene?.castShadows) lead.scene.castShadows(lead.presence);
    else for (const v of PLINTH_SHADOWS.value) v.w = 0;

    for (const w of this.words.values()) {
      if (w !== this.word && w.gone) {
        w.group.visible = false;
        continue;
      }
      w.group.visible = true;
      w.update(real);
    }
    if (this.pointer.moved) this.updateHover();
  }

  // -------------------------------------------------------------------------
  // input on the canvas: parallax, hover, clicks
  // -------------------------------------------------------------------------

  private listen() {
    const onResize = () => {
      this.engine.resize();
      const compact = innerWidth / innerHeight < 1.05;
      if (compact !== this.compact) {
        this.compact = compact;
        const pose = this.poseFor(this.current);
        if (pose && !this.intro) this.engine.cam.jump(pose);
      }
      this.fitBand();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const x = (e.clientX / innerWidth) * 2 - 1;
      const y = -((e.clientY / innerHeight) * 2 - 1);
      this.engine.cam.setPointer(this.reduced ? 0 : x, this.reduced ? 0 : y);
      this.pointer.x = x;
      this.pointer.y = y;
      this.pointer.moved = true;
      this.pointer.inside = e.target === this.canvas;
    };
    let down: { x: number; y: number; t: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 600;
      down = null;
      if (moved > 8 || !quick || this.intro) return;
      this.pick((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
    };
    const onLeave = () => this.engine.cam.setPointer(0, 0);
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointerup', onUp);
    this.disposers.push(() => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      this.canvas.removeEventListener('pointerdown', onDown);
      this.canvas.removeEventListener('pointerup', onUp);
    });
  }

  private targets() {
    const out: THREE.Object3D[] = [];
    const s = this.current ? this.slots.get(this.current) : null;
    if (s?.scene?.pickables && s.presence > 0.9) out.push(...s.scene.pickables);
    if (this.word) for (const l of this.word.letters) out.push(l.mesh);
    return out;
  }

  private hit(x: number, y: number) {
    ndc.set(x, y);
    ray.setFromCamera(ndc, this.engine.cam.camera);
    const hits = ray.intersectObjects(this.targets(), false);
    // a thing a scene has put away (a key down in its keyboard, a book that
    // has gone) is still in the list but must not catch the pointer
    for (const h of hits) if (shown(h.object)) return h.object;
    return null;
  }

  private updateHover() {
    this.pointer.moved = false;
    const o = this.pointer.inside && !this.intro ? this.hit(this.pointer.x, this.pointer.y) : null;
    if (o !== this.hover) {
      this.hover = o;
      this.canvas.style.cursor = o ? 'pointer' : '';
      const s = this.current ? this.slots.get(this.current) : null;
      s?.scene?.hover?.(o && s.scene.pickables?.includes(o) ? o : null);
    }
  }

  private pick(x: number, y: number) {
    const o = this.hit(x, y);
    if (!o) return;
    const li = this.word ? this.word.letters.findIndex((l) => l.mesh === o) : -1;
    if (li >= 0) {
      this.word!.poke(li, this.reduced ? 0.3 : 1);
      return;
    }
    const s = this.current ? this.slots.get(this.current) : null;
    s?.scene?.pick?.(o);
  }

  // -------------------------------------------------------------------------

  /** the visitor's system setting changed while the page was open: whatever was under way settles at once */
  setReduced(r: boolean) {
    if (r === this.reduced) return;
    if (this.intro) this.finishIntro();
    this.reduced = r;
    this.engine.reduced = r;
    SHARED.uMotion.value = r ? 0.25 : 1;
    if (r) this.engine.cam.setPointer(0, 0);
    this.fade = null;
    this.canvas.style.opacity = '';
    this.cut();
    const s = this.current ? this.slots.get(this.current) : null;
    if (s?.scene) s.scene.enter(r || this.engine.paused ? 'still' : 'again');
  }

  /**
   * Pause or resume every scene's own motion (WCAG 2.2.2). Moving between
   * stops still works; a scene that arrives while paused arrives composed.
   * On resuming, a scene that arrived that way starts playing.
   */
  setPaused(p: boolean) {
    if (this.engine.paused === p) return;
    this.engine.paused = p;
    if (p && this.intro) {
      // the opening ends at once; a homepage caught mid-burst settles composed
      const key = this.intro.key;
      const mid = this.intro.burst === 'on' || this.intro.burst === 'done';
      this.finishIntro();
      const s = this.slots.get(key);
      if (mid && s?.scene) {
        s.scene.enter('still');
        if (!this.reduced) this.stillWhilePaused.add(key);
      }
    }
    if (!p) {
      const s = this.current ? this.slots.get(this.current) : null;
      if (s?.scene && !s.pending && this.stillWhilePaused.has(s.key)) s.scene.enter('again');
      this.stillWhilePaused.clear();
    }
  }
  /** scenes that arrived composed because the visitor had paused */
  private stillWhilePaused = new Set<SceneKey>();

  /** development: the current scene */
  get scene() {
    return this.current ? (this.slots.get(this.current)?.scene ?? null) : null;
  }

  dispose() {
    this.alive = false;
    this.disposers.forEach((d) => d());
    this.canvas.style.opacity = '';
    if (this.intro) {
      this.intro.form.dispose();
      this.intro = null;
    }
    for (const s of this.slots.values()) if (s.scene) release(s.scene);
    this.slots.clear();
    this.room.dispose();
    this.plinth.geometry.dispose();
    (this.plinth.material as THREE.Material).dispose();
    this.letterMat.dispose();
    SHARED.uBurst.value = 0;
    this.engine.dispose();
  }
}
