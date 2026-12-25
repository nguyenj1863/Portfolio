import * as THREE from 'three';
import { SHARED, LIGHTS } from './shared';
import { CameraRig } from './camera';
import { BEATS, Pace, restingPace } from './pace';
import { PALETTE } from './palette';
import { Veil } from './veil';

/**
 * The persistent renderer: one canvas, one scene, one camera rig. Everything
 * that moves registers as a unit and updates in a fixed order each frame (the
 * stage's own unit places the camera), then the shared uniforms are written (resolution, projection scale, light
 * directions in view space) and the frame is drawn. Resolution follows what
 * the machine keeps up with (pace.ts); time can be paused (WCAG 2.2.2)
 * without tearing down.
 */

export type TierName = 'low' | 'medium' | 'high';
export interface Tier {
  name: TierName;
  maxDpr: number;
  antialias: boolean;
  /** multiplies every part's point spacing (more = fewer points) */
  spacing: number;
}
const TIERS: Record<TierName, Tier> = {
  low: { name: 'low', maxDpr: 1.5, antialias: false, spacing: 1.45 },
  medium: { name: 'medium', maxDpr: 1.75, antialias: true, spacing: 1.15 },
  high: { name: 'high', maxDpr: 2, antialias: true, spacing: 1 },
};

function pickTier(): TierName {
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
const KEY_AZ = Math.atan2(LIGHTS.key.x, LIGHTS.key.z);
const KEY_FLAT = Math.hypot(LIGHTS.key.x, LIGHTS.key.z);

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: CameraRig;
  /** blurs and dims the room while something is in front of it */
  readonly veil = new Veil();
  readonly tier: Tier;
  readonly stats: Stats;
  private units: Unit[] = [];
  private w = 1;
  private h = 1;
  private pace: Pace | null = null;
  /** frames held back while the browser's own pace isn't known yet */
  private held = 0;
  private lastAt = -Infinity;
  private ema = 16;
  private fpsAcc = 0;
  private fpsN = 0;
  paused = false;
  /** something opaque covers the whole window: nothing is drawn until it goes */
  resting = false;
  /** development: slow time down to capture animation frame by frame */
  timeScale = 1;
  /** development: when set, every frame advances exactly this much (deterministic capture) */
  fixedStep = 0;
  time = 0;
  /** how long the last frame really took (s), whatever the time scale */
  wall = 0;
  /** where the key light comes from (rad about the vertical, 0: from the viewer) and how much of it there is */
  private readonly key = { az: KEY_AZ, k: 1, toAz: KEY_AZ, toK: 1 };
  onBeforeRender: ((dt: number) => void) | null = null;

  /** `beats`: when the browser called back, ms, still being added to by the page; the first frames wait for enough of them */
  constructor(
    readonly canvas: HTMLCanvasElement,
    tier: TierName = pickTier(),
    private readonly beats?: readonly number[],
  ) {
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
    this.renderer.setClearColor(PALETTE.nearBlack);
    this.stats = { fps: 0, frameMs: 0, dpr: 1, tier: this.tier.name, calls: 0, triangles: 0, points: 0 };
    this.cam = new CameraRig();
    this.resize();
  }

  /** which programs the driver accepted */
  private readonly links = new WeakMap<WebGLProgram, boolean>();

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
    const dpr = Math.min(window.devicePixelRatio || 1, this.tier.maxDpr) * (this.pace?.scale ?? 1);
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
   * Compile the shaders `objs` will need before they are first drawn. A
   * program's first use otherwise stalls the page while the driver builds it.
   * Says whether the driver accepted them all.
   */
  async precompile(objs: THREE.Object3D[]) {
    const r = this.renderer;
    const { camera } = this.cam;
    if (r.extensions.has('KHR_parallel_shader_compile')) {
      await Promise.all(objs.map((o) => r.compileAsync(o, camera, this.scene)));
      return this.accepted(objs);
    }
    // This browser can't say when they are done (Firefox), and asking for one waits for all that
    // were ordered before it. So they are ordered one by one, with frames in between.
    const all: THREE.Mesh[] = [];
    for (const o of objs) o.traverse((m) => (m as THREE.Mesh).material && all.push(m as THREE.Mesh));
    let from = performance.now();
    for (const m of all) {
      const { children } = m;
      m.children = [];
      r.compile(m, camera, this.scene);
      m.children = children;
      for (const mat of [m.material].flat()) (r.properties.get(mat) as { currentProgram?: { getUniforms(): unknown } }).currentProgram?.getUniforms();
      if (performance.now() - from < 5) continue;
      await new Promise(requestAnimationFrame);
      from = performance.now();
    }
    return this.accepted(objs);
  }

  /** a program that didn't link draws nothing and says nothing, so it is asked for, once */
  private accepted(objs: THREE.Object3D[]) {
    const gl = this.renderer.getContext();
    let all = true;
    for (const o of objs)
      o.traverse((m) => {
        for (const mat of [(m as THREE.Mesh).material ?? []].flat()) {
          const p = (this.renderer.properties.get(mat) as { currentProgram?: { program: WebGLProgram } }).currentProgram?.program;
          if (!p) continue;
          if (!this.links.has(p)) this.links.set(p, gl.isContextLost() || !!gl.getProgramParameter(p, gl.LINK_STATUS));
          all &&= this.links.get(p)!;
        }
      });
    return all;
  }

  /**
   * Hand what is in `scene` to the graphics card without showing it: it is
   * drawn into one pixel that the frame paints over. (In a target of its own
   * it would need other programs than on the page, and wait for each.)
   */
  upload(scene: THREE.Scene) {
    const r = this.renderer;
    r.setScissorTest(true);
    r.setScissor(0, 0, 1, 1);
    r.setViewport(0, 0, 1, 1);
    r.render(scene, this.cam.camera);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.w, this.h);
  }

  /** move the light, or turn it down; without a direction it goes back to where it belongs */
  light(az: number | null, k = 1) {
    this.key.toAz = az ?? KEY_AZ;
    this.key.toK = az === null ? 1 : k;
  }

  frame(dtReal: number) {
    if (this.resting) {
      this.lastAt = -Infinity;
      return;
    }
    if (!this.pace) {
      // The first frame is drawn, the next ones wait until the browser has shown how often it calls
      // back when it has nothing to wait for. Most loads have taken long enough to show it already;
      // the quickest hold still for up to 80 ms.
      if (!this.beats || this.beats.length >= BEATS || this.held > 10) this.pace = new Pace(restingPace(this.beats ?? []));
      else if (this.held++) return;
    }
    // the real time between frames (dtReal stops at 50 ms); before drawing, since a new size clears the canvas
    const now = performance.now();
    const gap = now - this.lastAt;
    this.lastAt = now;
    if (!this.fixedStep && gap < 2000 && this.pace?.push(gap)) this.resize();
    this.wall = this.fixedStep > 0 ? this.fixedStep : dtReal;
    const dtIn = this.fixedStep > 0 ? this.fixedStep : dtReal * this.timeScale;
    const dt = this.paused ? 0 : dtIn;
    this.time += dt;
    SHARED.uTime.value = this.time;
    for (const u of this.units) u.update(dt, this.time, dtIn);
    const cam = this.cam.camera;
    const view = cam.matrixWorldInverse;
    const { key } = this;
    const ease = 1 - Math.exp(-dtIn * 11);
    key.az += (key.toAz - key.az) * ease;
    key.k += (key.toK - key.k) * ease;
    SHARED.uKeyV.value.copy(V.set(Math.sin(key.az) * KEY_FLAT, LIGHTS.key.y, Math.cos(key.az) * KEY_FLAT).transformDirection(view)).multiplyScalar(key.k);
    SHARED.uFillV.value.copy(V.copy(LIGHTS.fill).transformDirection(view));
    SHARED.uRimV.value.copy(V.copy(LIGHTS.rim).transformDirection(view));
    SHARED.uSunV.value.copy(V.copy(LIGHTS.sun).transformDirection(view));
    SHARED.uProj.value = (cam.projectionMatrix.elements[5] * SHARED.uRes.value.y) / 2;
    this.onBeforeRender?.(dt);
    this.renderer.render(this.scene, cam);
    if (this.veil.on) this.veil.draw(this.renderer, this.scene, cam, SHARED.uPx.value);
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
  }

  dispose() {
    for (const u of this.units) u.dispose?.();
    this.units.length = 0;
    this.veil.dispose();
    this.renderer.dispose();
  }
}
