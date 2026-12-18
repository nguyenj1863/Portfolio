import * as THREE from 'three';
import type { Props } from '../chapters';
import type { Studio } from '../studio';
import type { StudioMaterial } from '../materials';

/**
 * Base for a chapter's set: the props a scene adds to the studio. Sets are
 * pressed out of the turntable: each piece springs up from where it stands,
 * in a ripple that starts at the record (matching the halftone wipe), and
 * on leave they sink back from the outside in. Moving parts (pages, cards)
 * wait until the pieces are up, then shrink away in place on leave.
 *
 * By the time a set starts to leave, its chapter has handed the deck, John,
 * the lettering and the camera to the next chapter. The set keeps ticking
 * while it fades, but hushed (Studio.hushed): it can move and fade its own
 * things, and anything it does to the shared ones is ignored or undone.
 */

interface Piece {
  pivot: THREE.Group;
  delay: number;
  mode: 'up' | 'pop';
}

/** damped overshoot from 0 to 1 */
export function popIn(t: number, dur = 0.5) {
  if (t <= 0) return 0;
  const x = Math.min(1, t / dur);
  const c = 2.1;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
}

/** 1 to 0 with a small lift first (anticipation) */
export function sinkOut(t: number, dur = 0.32) {
  if (t <= 0) return 1;
  const x = Math.min(1, t / dur);
  const c = 1.5;
  return 1 - x * x * ((c + 1) * x - c);
}

const RECORD = new THREE.Vector3(-0.16, 0.45, 0.01);

export abstract class Set implements Props {
  readonly group = new THREE.Group();
  /** moving parts: hidden until the pieces are up */
  readonly dynamic = new THREE.Group();
  private pieces: Piece[] = [];
  private built = false;
  private warm: Promise<void> | null = null;
  private warmed = false;
  /** arrived before its shaders were ready: it waits, hidden, rather than stall the page */
  private compiling = false;
  private leaving = false;
  private clock = 0;
  private lastDelay = 0;
  gone = true;
  /** seconds the scene has been running (starts once the pieces are up) */
  time = 0;
  /** 1 while on stage; falls to 0 as the set leaves (scale for moving parts) */
  fade = 0;

  constructor() {
    this.group.add(this.dynamic);
  }

  protected abstract build(s: Studio): void;
  protected abstract tick(s: Studio, dt: number): void;
  /** reset per-visit state before the pieces come up */
  protected reset(_s: Studio) {}

  /** register a static piece standing at `base` (world); it grows up out of the deck from there */
  protected piece(obj: THREE.Object3D, base: THREE.Vector3, mode: 'up' | 'pop' = 'up', extraDelay = 0) {
    const pivot = new THREE.Group();
    pivot.position.copy(base);
    obj.position.sub(base);
    pivot.add(obj);
    this.group.add(pivot);
    const d = Math.hypot(base.x - RECORD.x, base.z - RECORD.z);
    const delay = 0.08 + d * 0.55 + extraDelay;
    this.lastDelay = Math.max(this.lastDelay, delay);
    this.pieces.push({ pivot, delay, mode });
    return pivot;
  }

  /** true once every piece is up and the scene is running */
  get live() {
    return !this.leaving && this.clock > this.lastDelay + 0.35;
  }

  get isLeaving() {
    return this.leaving;
  }

  get prepared() {
    return this.built;
  }

  get waiting() {
    return this.compiling;
  }

  /**
   * Build the set and compile its shaders: ahead of its first visit when there is a quiet moment
   * (Studio.warmNext), else on arrival. Resolves when it can be drawn without stalling the page.
   */
  prepare(s: Studio) {
    if (!this.built) {
      this.build(s);
      this.built = true;
    }
    this.warm ??= s.engine
      .precompile([this.group])
      .catch(() => undefined)
      .then(() => {
        this.warmed = true;
      });
    return this.warm;
  }

  arrive(s: Studio, instant: boolean) {
    const warm = this.prepare(s);
    if (!this.warmed) {
      this.compiling = true;
      this.group.visible = false;
      void warm.then(() => {
        this.compiling = false;
      });
    }
    if (!this.group.parent) s.stage.add(this.group);
    this.leaving = false;
    this.gone = false;
    this.clock = instant ? 10 : 0;
    this.time = 0;
    this.fade = 1;
    this.reset(s);
  }

  leave(_s: Studio, instant: boolean) {
    if (this.leaving) return;
    this.leaving = true;
    this.clock = instant ? 10 : 0;
  }

  update(s: Studio, dt: number) {
    if (this.gone) return;
    // its pieces come up (and its scene starts) once its shaders are ready
    this.group.visible = !this.compiling;
    if (this.compiling) return;
    this.clock += dt;
    const reduced = s.reduced;
    let up = 0;
    for (const pc of this.pieces) {
      let k: number;
      if (this.leaving) k = reduced ? 0 : sinkOut(this.clock - (this.lastDelay - pc.delay) * 0.35, 0.3);
      else k = reduced ? 1 : popIn(this.clock - pc.delay, 0.5);
      up = Math.max(up, k);
      const g = pc.pivot;
      const kk = Math.max(0.0001, k);
      if (pc.mode === 'up') {
        const w = 0.55 + 0.45 * Math.min(1, kk);
        g.scale.set(w, kk, w);
      } else g.scale.setScalar(kk);
      g.visible = k > 0.002;
    }
    this.fade = this.leaving ? (reduced ? 0 : sinkOut(this.clock, 0.3)) : 1;
    this.dynamic.visible = this.fade > 0.002 && (this.leaving || this.live);
    if (this.live) this.time += dt;
    // once its chapter has gone, the set only finishes its own animation (see Studio.hushed)
    if (!this.leaving) this.tick(s, dt);
    else if (this.fade > 0.002) s.hushed(() => this.tick(s, dt));
    if (this.leaving && up <= 0.002 && this.fade <= 0.002) {
      this.gone = true;
      this.group.removeFromParent();
      this.onGone(s);
    }
  }

  /** after the set has fully left the stage */
  protected onGone(_s: Studio) {}
}

/** canvas texture helper */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** set a studio material's selective colour (0 = monochrome) */
export function saturate(m: StudioMaterial, k: number) {
  m.uniforms.uSat.value = k;
}
