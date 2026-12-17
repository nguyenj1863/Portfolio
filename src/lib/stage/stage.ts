import * as THREE from 'three';
import { onTick } from '@/lib/motion/ticker';
import { clamp, damp, Spring, SPRINGS } from '@/lib/motion/spring';
import { Character, type Rect } from './character';
import { MorphCloud, MORPH_DEFAULTS, MORPH_REDUCED } from './pointCloud';
import { loadShape, type Shape, type ShapeName } from './shapes';
import { pickTier, TIERS, type Tier, type TierName } from './quality';

/**
 * The persistent stage: one full-screen WebGL canvas behind/over the DOM that
 * survives navigation. Everything it draws is anchored to DOM elements, so
 * layout stays in HTML/CSS and the 3D layer only decorates it:
 *   - the character renders inside the character slot (a real <button>)
 *   - one point cloud lives in the record on the character's player and
 *     travels to whichever registered slot is active, morphing on the way.
 * Camera units are CSS pixels: x right, y up, origin at the viewport centre.
 */

export interface SlotHandle {
  setShape(shape: ShapeName): void;
  dispose(): void;
}

interface Slot {
  id: number;
  el: HTMLElement;
  shape: ShapeName;
  visible: number;
  dist: number;
  rect: DOMRect | null;
}

interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: number;
}

type Listener = () => void;

export interface StageStats {
  fps: number;
  frameMs: number;
  tier: TierName;
  dpr: number;
  points: number;
  calls: number;
  triangles: number;
  cloud: string;
}

const READING_LINE = 0.42; // fraction of viewport height where the "current" slot sits
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
  readonly character = new Character();
  readonly cloud: MorphCloud;
  readonly tier: Tier;
  reduced = false;
  characterVisible = false;
  private canvas: HTMLCanvasElement;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private characterEl: HTMLElement | null = null;
  private lookEl: HTMLElement | null = null;
  private pointer = new THREE.Vector2(1e5, 1e5);
  private pointerActive = false;
  private slots: Slot[] = [];
  private slotSeq = 0;
  private active: Slot | null = null;
  private dest: { kind: 'park' } | { kind: 'slot'; slot: Slot } = { kind: 'park' };
  private from: Pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  private to: Pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  private travel = new Spring(1, SPRINGS.travel);
  private cloudOpacity = 0;
  private parked = true;
  private wantShape: ShapeName = 'disc';
  private shapeToken = 0;
  private pointerForce = 0;
  private unsub: (() => void) | null = null;
  private listeners = new Set<Listener>();
  private disposed = false;
  private frameEMA = 16.7;
  private slowTime = 0;
  private dprScale = 1;
  private lastSlotScan = 0;
  stats: StageStats;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.tier = TIERS[pickTier()];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: this.tier.antialias,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.cloud = new MorphCloud(this.tier.points);
    this.cloud.uniforms.uSize.value = this.tier.pointSize;
    this.scene.add(this.character.holder);
    this.scene.add(this.cloud.points);
    this.camera.position.set(0, 0, 1000);
    this.stats = { fps: 0, frameMs: 0, tier: this.tier.name, dpr: 1, points: this.tier.points, calls: 0, triangles: 0, cloud: 'park' };
    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    window.addEventListener('pointerdown', this.onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.unsub = onTick(this.frame, 50);
    // the point cloud's program is ready long before the cloud first takes off
    void this.warmUp(this.cloud.points);
  }

  // ------------------------------------------------------------------ setup
  async loadCharacter(url: string) {
    this.characterLoading = true;
    try {
      await this.character.load(url);
      // compile the toon and outline programs off the main thread before the
      // character is first drawn, so its first visible frame does not hitch
      this.character.ready = false;
      await this.warmUp(this.character.holder);
      if (!this.disposed) this.character.ready = true;
    } finally {
      this.characterLoading = false;
      this.emit();
    }
  }
  private characterLoading = false;

  /** Compile an object's shader programs ahead of time (parallel where supported). */
  private async warmUp(obj: THREE.Object3D) {
    const was = obj.visible;
    obj.visible = true;
    let p: Promise<unknown>;
    try {
      p = this.renderer.compileAsync(obj, this.camera, this.scene);
    } finally {
      obj.visible = was;
    }
    await p.catch(() => {});
  }
  /** On a first load, how long the cloud waits for the record to exist so it can lift off from it. */
  private static RECORD_WAIT = 2.5;
  private bornAt = -1;

  async preloadShapes(names: ShapeName[]) {
    await Promise.all(names.map((n) => loadShape(n, this.tier.points).catch(() => null)));
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  setCharacterSlot(el: HTMLElement | null) {
    this.characterEl = el;
  }

  lookAt(el: HTMLElement | null) {
    this.lookEl = el;
  }

  /**
   * Fade the character (1 = solid, 0 = gone) with a stipple dissolve, e.g.
   * while the sidebar fades away on small screens.
   */
  setCharacterFade(v: number) {
    this.characterFade = clamp(v, 0, 1);
  }
  private characterFade = 1;
  /** 0→1 the first time the character is drawn: it stipples in while the illustration fades out. */
  private characterAppear = 0;

  /** On the homepage the cloud belongs on the record, whatever is still on screen. */
  setHome(home: boolean) {
    if (this.home === home) return;
    this.home = home;
    this.lastSlotScan = 0;
  }
  private home = false;

  /** Dev tools: keep the cloud in this slot regardless of scroll (null releases it). */
  debugPin(el: HTMLElement | null) {
    this.pinnedEl = el;
    this.lastSlotScan = 0;
  }
  /** Dev tools: forget cached fits after editing a target's view angles. */
  debugRefit() {
    this.fitCache.clear();
  }
  private pinnedEl: HTMLElement | null = null;

  registerSlot(el: HTMLElement, shape: ShapeName): SlotHandle {
    const slot: Slot = { id: ++this.slotSeq, el, shape, visible: 0, dist: 1e9, rect: null };
    this.slots.push(slot);
    loadShape(shape, this.tier.points).catch(() => {});
    this.lastSlotScan = 0;
    return {
      setShape: (s: ShapeName) => {
        if (slot.shape === s) return;
        slot.shape = s;
        loadShape(s, this.tier.points).catch(() => {});
        if (this.active === slot) this.go({ kind: 'slot', slot }, true);
      },
      dispose: () => {
        const i = this.slots.indexOf(slot);
        if (i >= 0) this.slots.splice(i, 1);
        if (this.active === slot) {
          this.active = null;
          this.lastSlotScan = 0;
        }
      },
    };
  }

  /**
   * Is the live cloud in (or on its way to) this element's slot? The slot's
   * still poster hides as soon as the cloud is assigned, so the object is
   * only ever seen forming from the record, never twice.
   */
  isCloudIn(el: HTMLElement) {
    return !!(this.active && this.active.el === el && this.dest.kind === 'slot');
  }

  // ------------------------------------------------------------------ input
  private onPointer = (e: PointerEvent) => {
    this.pointer.set(e.clientX - this.w / 2, this.h / 2 - e.clientY);
    this.pointerActive = e.pointerType === 'mouse' || e.type === 'pointerdown';
  };

  private onPointerLeave = () => {
    this.pointerActive = false;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.characterVisible = false;
    this.emit();
  };

  private resize = () => {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.applyDpr();
    this.camera.left = -this.w / 2;
    this.camera.right = this.w / 2;
    this.camera.top = this.h / 2;
    this.camera.bottom = -this.h / 2;
    this.camera.updateProjectionMatrix();
  };

  private applyDpr() {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.tier.maxDpr) * this.dprScale;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    const u = this.character.shared;
    u.uDpr.value = this.dpr;
    u.uRes.value.set(this.w * this.dpr, this.h * this.dpr);
    this.cloud.uniforms.uDpr.value = this.dpr;
    this.stats.dpr = this.dpr;
  }

  // ------------------------------------------------------------------ anchors
  private rectToStage(r: DOMRect, out: Rect) {
    out.x = r.left + r.width / 2 - this.w / 2;
    out.y = this.h / 2 - (r.top + r.height / 2);
    out.w = r.width;
    out.h = r.height;
    return out;
  }

  private slotRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private charRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private lookV = new THREE.Vector2();

  private scanSlots() {
    if (this.pinnedEl) {
      const pinned = this.slots.find((sl) => sl.el === this.pinnedEl);
      if (pinned) {
        pinned.rect = pinned.el.getBoundingClientRect();
        if (this.active !== pinned) {
          this.active = pinned;
          this.go({ kind: 'slot', slot: pinned });
        }
        return;
      }
    }
    const vh = this.h;
    const line = vh * READING_LINE;
    let best: Slot | null = null;
    for (const s of this.slots) {
      const r = s.el.getBoundingClientRect();
      s.rect = r;
      const area = Math.max(1, r.width * r.height);
      const iw = Math.max(0, Math.min(r.right, this.w) - Math.max(r.left, 0));
      const ih = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      s.visible = r.width > 4 && r.height > 4 ? (iw * ih) / area : 0;
      s.dist = Math.abs(r.top + r.height / 2 - line);
      // only take off for a slot that is properly on screen
      if (s.visible >= 0.6 && (!best || s.dist < best.dist)) best = s;
    }
    const cur = this.active;
    if (cur && this.slots.includes(cur) && cur.visible >= 0.3) {
      // hysteresis: only switch when another slot is clearly closer
      if (!best || best === cur || best.dist > cur.dist - 60) best = cur;
    }
    if (this.home) best = null;
    // also park when the slot we were heading to has gone (page changed)
    if (best !== this.active || (!best && this.dest.kind !== 'park')) {
      this.active = best;
      this.go(best ? { kind: 'slot', slot: best } : { kind: 'park' });
    }
  }

  private slotPose(slot: Slot, shape: Shape | null, out: Pose, time: number) {
    const r = slot.rect ?? slot.el.getBoundingClientRect();
    const rect = this.rectToStage(r, this.slotRect);
    const view = shape?.info.view ?? { pitch: -12, yaw: -18 };
    const sway = this.reduced ? 0 : Math.sin(time * 0.33) * 0.16;
    // pointer parallax inside the slot
    let px = 0;
    let py = 0;
    if (this.pointerActive && !this.reduced) {
      const dx = (this.pointer.x - rect.x) / Math.max(rect.w, 1);
      const dy = (this.pointer.y - rect.y) / Math.max(rect.h, 1);
      if (Math.abs(dx) < 0.8 && Math.abs(dy) < 0.8) {
        px = clamp(dx, -0.5, 0.5) * 0.5;
        py = clamp(dy, -0.5, 0.5) * 0.3;
      }
    }
    // yaw about the object's own vertical axis, then tilt toward the camera
    tmpE.set(THREE.MathUtils.degToRad(-view.pitch) - py, THREE.MathUtils.degToRad(view.yaw) + sway + px, 0, 'XYZ');
    out.quat.setFromEuler(tmpE);
    out.pos.set(rect.x, rect.y, 0);
    out.scale = shape ? this.fitScale(shape, rect, view) : Math.min(rect.w, rect.h) * 0.4;
  }

  private fitCache = new Map<string, [number, number]>();
  private fitScale(shape: Shape, rect: Rect, view: { pitch: number; yaw: number }) {
    let half = this.fitCache.get(shape.name);
    if (!half) {
      const [ex, ey, ez] = shape.info.extent;
      tmpE.set(THREE.MathUtils.degToRad(-view.pitch), THREE.MathUtils.degToRad(view.yaw), 0, 'XYZ');
      tmpQ.setFromEuler(tmpE);
      let hx = 0;
      let hy = 0;
      const v = new THREE.Vector3();
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? ex : -ex, i & 2 ? ey : -ey, i & 4 ? ez : -ez).applyQuaternion(tmpQ);
        hx = Math.max(hx, Math.abs(v.x));
        hy = Math.max(hy, Math.abs(v.y));
      }
      // sway adds a little width
      half = [hx * 1.08, hy * 1.04];
      this.fitCache.set(shape.name, half);
    }
    return Math.min(rect.w / 2 / half[0], rect.h / 2 / half[1]) * 0.9;
  }

  private recordPose(out: Pose) {
    if (!this.character.ready || !this.characterVisible) return false;
    const r = this.character.recordTransform(out.pos, out.quat);
    out.scale = r;
    return r > 0;
  }

  // ------------------------------------------------------------------ choreography
  private go(dest: { kind: 'park' } | { kind: 'slot'; slot: Slot }, shapeOnly = false) {
    this.dest = dest;
    const shapeName: ShapeName = dest.kind === 'park' ? 'disc' : dest.slot.shape;
    this.stats.cloud = dest.kind === 'park' ? 'park' : shapeName;
    if (!shapeOnly) {
      // freeze where the cloud is now; the new destination is tracked live
      this.from.pos.copy(this.current.pos);
      this.from.quat.copy(this.current.quat);
      this.from.scale = this.current.scale;
      if (this.parked) {
        // leaving the record: start exactly on it
        if (this.recordPose(this.from)) this.character.setRecordVisible(false);
        else if (dest.kind === 'slot') {
          // no record to lift off from (character unavailable): materialise in place
          this.slotPose(dest.slot, null, this.from, 0);
          this.from.scale *= 0.6;
        }
      }
      this.travel.snap(0);
      this.travel.target = 1;
      if (this.reduced) this.travel.snap(1);
    }
    this.parked = false;
    this.wantShape = shapeName;
    const token = ++this.shapeToken;
    loadShape(shapeName, this.tier.points)
      .then((shape) => {
        if (token !== this.shapeToken || this.disposed) return;
        const dir = Math.sign(this.to.pos.x - this.from.pos.x) || 1;
        if (!this.cloud.shape) {
          // first appearance: start from the record disc so it reads as the record lifting off
          loadShape('disc', this.tier.points).then((disc) => {
            if (token !== this.shapeToken || this.disposed) return;
            this.cloud.setShape(disc);
            if (shapeName !== 'disc') this.morph(shape, dir);
          });
          return;
        }
        this.morph(shape, dir);
      })
      .catch(() => {});
  }

  private morph(shape: Shape, dir: number) {
    const params = this.reduced ? MORPH_REDUCED : MORPH_DEFAULTS;
    // a sweep across the object in the travel direction, with grain
    this.cloud.morphTo(shape, params, (x, y, _z, i) => {
      const r = ((i * 2654435761) >>> 0) / 4294967296;
      return clamp(0.5 - 0.32 * x * dir + 0.12 * y + (r - 0.5) * 0.35, 0, 1);
    });
  }

  private current: Pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
  private tmpPos = new THREE.Vector3();
  private tmpScale = new THREE.Vector3();

  // ------------------------------------------------------------------ frame
  private frame = (dt: number, time: number) => {
    if (this.disposed) return;
    const t0 = performance.now();

    // character anchor
    const charEl = this.characterEl;
    let charVisible = false;
    if (charEl && this.character.ready) {
      const r = charEl.getBoundingClientRect();
      charVisible =
        this.characterFade > 0.01 && r.width > 8 && r.height > 8 && r.right > 0 && r.left < this.w && r.bottom > 0 && r.top < this.h;
      if (charVisible) {
        this.rectToStage(r, this.charRect);
        let look: THREE.Vector2 | null = null;
        let attention = 0;
        if (this.lookEl) {
          const lr = this.lookEl.getBoundingClientRect();
          look = this.lookV.set(lr.left + lr.width / 2 - this.w / 2, this.h / 2 - (lr.top + lr.height / 2));
          attention = 1;
        } else if (this.pointerActive) {
          look = this.pointer;
          const d = Math.hypot(this.pointer.x - this.charRect.x, this.pointer.y - this.charRect.y) / Math.max(this.charRect.h, 1);
          attention = 1 - clamp((d - 0.55) / 0.75, 0, 1);
        }
        this.character.update(dt, time, this.charRect, look, attention, this.reduced);
      }
    }
    if (charVisible) this.characterAppear = Math.min(1, this.characterAppear + dt / (this.reduced ? 0.25 : 0.55));
    const appear = this.characterAppear * this.characterAppear * (3 - 2 * this.characterAppear);
    this.character.shared.uFade.value = this.characterFade * appear;
    this.character.holder.visible = charVisible;
    if (charVisible !== this.characterVisible) {
      this.characterVisible = charVisible;
      this.emit();
    }

    // slots: rescan a few times per second, or every frame while things move.
    // On a first load, give the character a moment so the cloud can lift off its record.
    if (this.bornAt < 0) this.bornAt = time;
    const waitingForRecord = this.characterLoading && time - this.bornAt < Stage.RECORD_WAIT;
    if (waitingForRecord) {
      // keep the cloud docked
    } else if (time - this.lastSlotScan > 0.12 || this.lastSlotScan === 0) {
      this.lastSlotScan = time;
      this.scanSlots();
    } else if (this.active) {
      this.active.rect = this.active.el.getBoundingClientRect();
    }

    // destination pose (tracked live)
    const shape = this.cloud.shape;
    let destOk = true;
    if (this.dest.kind === 'slot') {
      this.slotPose(this.dest.slot, shape && shape.name === this.dest.slot.shape ? shape : null, this.to, time);
    } else {
      destOk = this.recordPose(this.to);
      if (!destOk) {
        // record off screen (mobile interior): dissolve where we are
        this.to.pos.copy(this.current.pos);
        this.to.quat.copy(this.current.quat);
        this.to.scale = this.current.scale;
      }
    }
    const p = this.travel.step(dt);
    const e = p * p * (3 - 2 * p);
    this.current.pos.lerpVectors(this.from.pos, this.to.pos, e);
    this.current.quat.slerpQuaternions(this.from.quat, this.to.quat, e);
    this.current.scale = this.from.scale + (this.to.scale - this.from.scale) * e;
    // gentle arc: rise while travelling
    const arc = Math.sin(Math.PI * e) * Math.min(120, this.from.pos.distanceTo(this.to.pos) * 0.12);
    this.tmpPos.copy(this.current.pos);
    this.tmpPos.y += arc;
    this.tmpScale.setScalar(this.current.scale);
    this.cloud.points.matrix.compose(this.tmpPos, this.current.quat, this.tmpScale);
    this.cloud.points.matrixWorldNeedsUpdate = true;

    // opacity: hidden while docked in the record
    let targetOpacity = 1;
    if (this.dest.kind === 'park') {
      const arriving = p > 0.9 && !this.cloud.morphing;
      targetOpacity = destOk ? (arriving ? 0 : 1) : 0;
      if (arriving && !this.parked && this.cloudOpacity < 0.05) {
        this.parked = true;
        this.character.setRecordVisible(true);
      }
      if (!destOk && this.cloudOpacity < 0.05) this.parked = true;
    }
    if (!this.cloud.shape) targetOpacity = 0;
    this.cloudOpacity = damp(this.cloudOpacity, targetOpacity, this.dest.kind === 'park' ? 9 : 14, dt);
    if (this.parked && this.dest.kind === 'park') this.cloudOpacity = 0;
    // density-aware alpha: tiny clouds would otherwise saturate to a white blob
    const area = Math.PI * this.current.scale * this.current.scale * 0.55;
    const density = (this.cloud.count * 0.5) / Math.max(area, 1);
    const densityAlpha = clamp(0.32 / density, 0.1, 1);
    this.cloud.uniforms.uOpacity.value = this.cloudOpacity * densityAlpha;
    this.cloud.uniforms.uSize.value = this.tier.pointSize * clamp(this.current.scale / 140, 0.55, 1.15);
    this.cloud.uniforms.uIdle.value = this.reduced ? 0 : 1;
    // pointer push inside the active slot
    const inSlot =
      this.pointerActive && this.dest.kind === 'slot' && Math.abs(this.pointer.x - this.to.pos.x) < this.slotRect.w / 2 &&
      Math.abs(this.pointer.y - this.to.pos.y) < this.slotRect.h / 2;
    this.pointerForce = damp(this.pointerForce, inSlot && !this.reduced ? 16 : 0, 6, dt);
    this.cloud.uniforms.uPointerF.value = this.pointerForce;
    this.cloud.uniforms.uPointer.value.copy(this.pointer);
    this.cloud.points.visible = this.cloudOpacity > 0.003;
    this.cloud.update(dt, time);

    if (charVisible || this.cloud.points.visible) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.renderer.clear();
    }

    // stats + adaptive resolution
    const ms = performance.now() - t0;
    this.frameEMA = this.frameEMA * 0.95 + dt * 1000 * 0.05;
    this.stats.fps = Math.round(1000 / this.frameEMA);
    this.stats.frameMs = Math.round(ms * 100) / 100;
    this.stats.calls = this.renderer.info.render.calls;
    this.stats.triangles = this.renderer.info.render.triangles;
    if (this.frameEMA > 24) this.slowTime += dt;
    else this.slowTime = Math.max(0, this.slowTime - dt * 0.5);
    if (this.slowTime > 2.5 && this.dprScale > 0.6) {
      this.dprScale = Math.max(0.6, this.dprScale - 0.2);
      this.slowTime = 0;
      this.applyDpr();
    }
  };

  setReduced(on: boolean) {
    this.reduced = on;
  }

  dispose() {
    this.disposed = true;
    this.unsub?.();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.onPointer);
    window.removeEventListener('pointerdown', this.onPointer);
    document.documentElement.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.character.dispose();
    this.cloud.dispose();
    this.renderer.dispose();
    this.listeners.clear();
  }
}
