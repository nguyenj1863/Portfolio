import * as THREE from 'three';
import { SHARED, LIGHTS } from './shared';
import { CameraRig, type CameraPose } from './camera';

/**
 * The persistent renderer: one canvas, one scene, one camera rig. Everything
 * that moves registers as a unit and updates in a fixed order each frame, then
 * the shared uniforms are written (resolution, projection scale, light
 * directions in view space) and the frame is drawn. Resolution adapts to the
 * measured frame time; time can be paused (WCAG 2.2.2) without tearing down.
 */

export type TierName = 'low' | 'medium' | 'high';
export interface Tier {
  name: TierName;
  maxDpr: number;
  antialias: boolean;
  /** multiplies every part's point spacing (more = fewer points) */
  spacing: number;
}
export const TIERS: Record<TierName, Tier> = {
  low: { name: 'low', maxDpr: 1.5, antialias: false, spacing: 1.45 },
  medium: { name: 'medium', maxDpr: 1.75, antialias: true, spacing: 1.15 },
  high: { name: 'high', maxDpr: 2, antialias: true, spacing: 1 },
};

export function pickTier(): TierName {
  if (typeof window === 'undefined') return 'medium';
  const forced = new URLSearchParams(window.location.search).get('quality');
  if (forced === 'low' || forced === 'medium' || forced === 'high') return forced;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 8;
  if (coarse || cores <= 4 || memory <= 4) return 'low';
  if (cores >= 8 && window.innerWidth >= 1280) return 'high';
  return 'medium';
}

export interface Unit {
  /** lower runs first */
  order?: number;
  /**
   * dt and t are scene time, which stops while the visitor has paused the
   * animation (WCAG 2.2.2); real keeps running, for motion the visitor starts
   * (moving between stops, the camera following).
   */
  update(dt: number, t: number, real: number): void;
  dispose?(): void;
}

export interface Stats {
  fps: number;
  frameMs: number;
  dpr: number;
  tier: TierName;
  calls: number;
  triangles: number;
  points: number;
}

const V = new THREE.Vector3();

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: CameraRig;
  readonly tier: Tier;
  readonly stats: Stats;
  private units: Unit[] = [];
  private w = 1;
  private h = 1;
  private dprScale = 1;
  private slow = 0;
  private fast = 0;
  private ema = 16;
  private fpsAcc = 0;
  private fpsN = 0;
  paused = false;
  reduced = false;
  /** development: slow time down to capture animation frame by frame */
  timeScale = 1;
  /** development: when set, every frame advances exactly this much (deterministic capture) */
  fixedStep = 0;
  time = 0;
  onBeforeRender: ((dt: number) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement, pose: CameraPose, tier: TierName = pickTier()) {
    this.tier = TIERS[tier];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.tier.antialias,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
    this.renderer.setClearColor('#0C0F0D');
    this.stats = { fps: 0, frameMs: 0, dpr: 1, tier: this.tier.name, calls: 0, triangles: 0, points: 0 };
    this.cam = new CameraRig(pose);
    this.resize();
  }

  add(u: Unit) {
    this.units.push(u);
    this.units.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return () => this.remove(u);
  }

  remove(u: Unit) {
    const i = this.units.indexOf(u);
    if (i >= 0) this.units.splice(i, 1);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.w = w;
    this.h = h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.tier.maxDpr) * this.dprScale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.cam.resize(w, h);
    SHARED.uPx.value = dpr;
    this.stats.dpr = dpr;
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    SHARED.uRes.value.copy(buf);
  }

  get size() {
    return { w: this.w, h: this.h };
  }

  /**
   * Compile the shaders `objs` will need before they are first drawn, without
   * blocking (KHR_parallel_shader_compile). A program's first use otherwise
   * stalls the page while the driver builds it.
   */
  async precompile(objs: THREE.Object3D[], scene: THREE.Scene = this.scene) {
    const r = this.renderer;
    await Promise.all(objs.map((o) => r.compileAsync(o, this.cam.camera, scene)));
  }

  frame(dtReal: number) {
    const dtIn = this.fixedStep > 0 ? this.fixedStep : dtReal * this.timeScale;
    const dt = this.paused ? 0 : dtIn;
    this.time += dt;
    SHARED.uTime.value = this.time;
    for (const u of this.units) u.update(dt, this.time, dtIn);
    this.cam.update(dtIn);
    const cam = this.cam.camera;
    const view = cam.matrixWorldInverse;
    SHARED.uKeyV.value.copy(V.copy(LIGHTS.key).transformDirection(view));
    SHARED.uFillV.value.copy(V.copy(LIGHTS.fill).transformDirection(view));
    SHARED.uRimV.value.copy(V.copy(LIGHTS.rim).transformDirection(view));
    SHARED.uProj.value = (cam.projectionMatrix.elements[5] * SHARED.uRes.value.y) / 2;
    this.onBeforeRender?.(dt);
    this.renderer.render(this.scene, cam);
    this.measure(dtIn);
  }

  private measure(dt: number) {
    const ms = dt * 1000;
    if (ms <= 0) return;
    this.ema += (ms - this.ema) * 0.05;
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc >= 0.5) {
      this.stats.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    this.stats.frameMs = this.ema;
    const info = this.renderer.info.render;
    this.stats.calls = info.calls;
    this.stats.triangles = info.triangles;
    this.stats.points = info.points;
    // adaptive resolution: drop after 2 s of slow frames, recover after 6 s of fast ones
    if (this.ema > 22) {
      this.slow += dt;
      this.fast = 0;
    } else if (this.ema < 13) {
      this.fast += dt;
      this.slow = Math.max(0, this.slow - dt);
    }
    if (this.slow > 2 && this.dprScale > 0.55) {
      this.dprScale = Math.max(0.55, this.dprScale - 0.15);
      this.slow = 0;
      this.resize();
    } else if (this.fast > 6 && this.dprScale < 1) {
      this.dprScale = Math.min(1, this.dprScale + 0.1);
      this.fast = 0;
      this.resize();
    }
  }

  dispose() {
    for (const u of this.units) u.dispose?.();
    this.units.length = 0;
    this.renderer.dispose();
  }
}
