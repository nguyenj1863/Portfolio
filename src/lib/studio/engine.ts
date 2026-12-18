import * as THREE from 'three';
import { SHARED } from './materials';
import { Room } from './room';
import { CameraRig, type CameraPose } from './camera';

/**
 * The persistent renderer. One canvas, one scene, one key light with soft
 * shadows; everything else (deck, character, chapter props) registers as a
 * unit and is updated in a fixed order each frame. Resolution adapts to the
 * measured frame time, and the whole thing can be paused (WCAG 2.2.2) or
 * switched to reduced motion without being torn down.
 */

export type TierName = 'low' | 'medium' | 'high';
export interface Tier {
  name: TierName;
  maxDpr: number;
  shadow: number;
  antialias: boolean;
  particles: number;
  effects: boolean;
}
export const TIERS: Record<TierName, Tier> = {
  low: { name: 'low', maxDpr: 1.25, shadow: 1024, antialias: false, particles: 14000, effects: true },
  medium: { name: 'medium', maxDpr: 1.75, shadow: 2048, antialias: true, particles: 26000, effects: true },
  high: { name: 'high', maxDpr: 2, shadow: 2048, antialias: true, particles: 40000, effects: true },
};

/** stands in for a material's own clipping planes while its shaders are compiled (Engine.precompile) */
const PLANE = new THREE.Plane();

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
  update(dt: number, t: number): void;
  dispose?(): void;
}

export interface Stats {
  fps: number;
  frameMs: number;
  dpr: number;
  tier: TierName;
  calls: number;
  triangles: number;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: CameraRig;
  readonly room: Room;
  readonly key: THREE.DirectionalLight;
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
  /** called after units update, before render */
  onBeforeRender: ((dt: number) => void) | null = null;
  private overlay: THREE.Mesh | null = null;
  private overlayScene: THREE.Scene | null = null;
  private overlayCam: THREE.OrthographicCamera | null = null;
  private snapshot: THREE.WebGLRenderTarget | null = null;
  /** stands in for the snapshot while shaders are compiled for it (see precompile) */
  private warmTarget: THREE.WebGLRenderTarget | null = null;
  readonly wipe = { value: 0 };
  /** counts captures, so whoever started a wipe can tell whether it is still theirs */
  wipeId = 0;
  private wipeSpeed = 1 / 0.8;
  /**
   * Drawn last, over everything, with the main camera: objects that pass in
   * front of the lens during a transition (a page, a record sleeve).
   */
  readonly fore = new THREE.Scene();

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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.localClippingEnabled = true;
    // reading back every shader's logs on first use costs a few round trips to the GPU each; the
    // shaders are checked in development
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';
    this.renderer.setClearColor('#0b0b0b');
    this.stats = { fps: 0, frameMs: 0, dpr: 1, tier: this.tier.name, calls: 0, triangles: 0 };

    this.cam = new CameraRig(pose);
    this.room = new Room();
    this.scene.add(this.room.group);

    const key = new THREE.DirectionalLight('#ffffff', 1);
    key.position.set(-1.6, 3.4, 2.4);
    key.target.position.set(0, 0.4, -0.2);
    key.castShadow = true;
    key.shadow.mapSize.set(this.tier.shadow, this.tier.shadow);
    const sc = key.shadow.camera;
    sc.left = -1.6;
    sc.right = 1.6;
    sc.top = 1.5;
    sc.bottom = -1.2;
    sc.near = 0.5;
    sc.far = 8;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 4;
    this.scene.add(key, key.target);
    this.key = key;
    SHARED.uEffects.value = this.tier.effects ? 1 : 0;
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
    SHARED.uDpr.value = dpr;
    this.stats.dpr = dpr;
    if (this.snapshot) this.snapshot.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
  }

  get size() {
    return { w: this.w, h: this.h };
  }

  setEffects(on: boolean) {
    SHARED.uEffects.value = on ? 1 : 0;
  }

  /**
   * Compile the shaders `objs` will need before they are first drawn, without blocking. A
   * program's first use otherwise stalls the page until the driver has built it: about a second
   * for the studio on a Windows desktop, more on a phone. Most need two variants, one for the
   * screen and one for the wipe's snapshot, which renders to a target (linear output). `scene` is
   * where they will be drawn (its lights are part of each program). Where the browser can't
   * compile in parallel (no KHR_parallel_shader_compile) this resolves at once and the first
   * draw waits, as it would have anyway.
   */
  async precompile(objs: THREE.Object3D[], scene: THREE.Scene = this.scene, snapshot = true) {
    const r = this.renderer;
    const cam = this.cam.camera;
    // A material's own clipping planes are applied per draw, out of compile()'s sight, yet how many
    // there are is part of its program: those are compiled again with as many planes set on the
    // renderer, which builds the same program.
    const clipped = new Map<number, THREE.Object3D[]>();
    for (const o of objs)
      o.traverse((m) => {
        const mat = (m as THREE.Mesh).material;
        const n = mat && !Array.isArray(mat) && !mat.clipIntersection ? (mat.clippingPlanes?.length ?? 0) : 0;
        if (n > 0) clipped.set(n, [...(clipped.get(n) ?? []), m]);
      });
    const pass = () => {
      const all = objs.map((o) => r.compileAsync(o, cam, scene));
      const own = r.clippingPlanes;
      for (const [n, list] of clipped) {
        r.clippingPlanes = Array.from({ length: n }, () => PLANE);
        for (const m of list) all.push(r.compileAsync(m, cam, scene));
      }
      r.clippingPlanes = own;
      return Promise.all(all);
    };
    await pass();
    if (!snapshot) return;
    this.warmTarget ??= new THREE.WebGLRenderTarget(1, 1);
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.warmTarget);
    const done = pass();
    r.setRenderTarget(prev);
    await done;
  }

  /** everything there is to draw so far, and the wipe, compiled ahead of first use */
  warmUp() {
    this.ensureWipe();
    return Promise.all([
      this.precompile([this.scene]),
      this.precompile([this.fore], this.fore, false),
      this.precompile([this.overlayScene!], this.overlayScene!, false),
    ]);
  }

  /** the snapshot and the overlay that dissolves it; nothing is allocated on the GPU until first use */
  private ensureWipe() {
    const r = this.renderer;
    const dpr = r.getPixelRatio();
    if (!this.snapshot) {
      this.snapshot = new THREE.WebGLRenderTarget(Math.floor(this.w * dpr), Math.floor(this.h * dpr), {
        colorSpace: THREE.SRGBColorSpace,
      });
      this.overlayScene = new THREE.Scene();
      this.overlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const mat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        uniforms: {
          uTex: { value: this.snapshot.texture },
          uWipe: this.wipe,
          uDpr: SHARED.uDpr,
          uOrigin: { value: new THREE.Vector2(0.5, 0.5) },
          uAspect: { value: 1 },
          uFar: { value: 1 },
          uMode: { value: 0 },
          uEdge: { value: 2 },
          uDir: { value: 1 },
        },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uTex; uniform float uWipe; uniform float uDpr; uniform vec2 uOrigin; uniform float uAspect; uniform float uFar; uniform float uMode;
          uniform float uEdge; uniform float uDir;
          varying vec2 vUv;
          void main(){
            vec4 c = texture2D(uTex, vUv);
            // halftone dissolve: a ring travels out from the origin; behind it the old
            // frame breaks into shrinking dots, each pixel over about a quarter of the wipe
            float cell = 9.0 * uDpr;
            vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / cell;
            vec2 q = fract(p) - 0.5;
            float d = length(q) * 1.4142;
            vec2 o = (vUv - uOrigin) * vec2(uAspect, 1.0);
            float far = length(o) / uFar;
            float k = smoothstep(far * 0.72, far * 0.72 + 0.28, uWipe);
            float r = 1.0 - k;
            float aa = 1.5 / cell;
            float keep = 1.0 - smoothstep(r - aa, r + aa, d);
            if (uMode > 1.5) {
              // edge: the old frame stays on the side something has not crossed yet
              float x = uDir > 0.0 ? vUv.x : 1.0 - vUv.x;
              keep = step(x, uEdge);
            } else if (uMode > 0.5) keep = 1.0 - uWipe;
            gl_FragColor = vec4(c.rgb, keep);
            #include <colorspace_fragment>
          }`,
      });
      this.overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      this.overlay.frustumCulled = false;
      this.overlayScene.add(this.overlay);
    }
  }

  /** freeze the current frame into a texture and dissolve it away over the new scene */
  captureWipe(mode: 'dots' | 'fade' | 'edge' = 'dots', dir = 1) {
    const r = this.renderer;
    this.ensureWipe();
    r.setRenderTarget(this.snapshot);
    r.render(this.scene, this.cam.camera);
    r.setRenderTarget(null);
    this.wipe.value = 0.0001;
    const m = this.overlay!.material as THREE.ShaderMaterial;
    m.uniforms.uAspect.value = this.w / this.h;
    m.uniforms.uMode.value = mode === 'edge' ? 2 : mode === 'fade' ? 1 : 0;
    m.uniforms.uDir.value = dir;
    m.uniforms.uEdge.value = 2;
    this.wipeSpeed = mode === 'fade' ? 1 / 0.22 : 1 / 0.8;
    return ++this.wipeId;
  }

  /** for an edge wipe: the seam, in 0..1 of the screen width along the crossing direction */
  setWipeEdge(e: number) {
    if (this.overlay) (this.overlay.material as THREE.ShaderMaterial).uniforms.uEdge.value = e;
  }

  /** where the wipe starts, in 0..1 screen coordinates (call after captureWipe) */
  setWipeOrigin(x: number, y: number) {
    if (!this.overlay) return;
    const u = (this.overlay.material as THREE.ShaderMaterial).uniforms;
    u.uOrigin.value.set(x, y);
    // distance to the farthest corner, so the ring always finishes exactly at the end
    const a = this.w / this.h;
    u.uFar.value = Math.max(Math.hypot(x * a, y), Math.hypot((1 - x) * a, y), Math.hypot(x * a, 1 - y), Math.hypot((1 - x) * a, 1 - y));
  }

  frame(dtReal: number) {
    const dtIn = this.fixedStep > 0 ? this.fixedStep : dtReal * this.timeScale;
    const dt = this.paused ? 0 : dtIn;
    this.time += dt;
    SHARED.uTime.value = this.paused ? SHARED.uTime.value : this.time;
    for (const u of this.units) u.update(dt, this.time);
    this.cam.update(dt);
    this.onBeforeRender?.(dt);
    const r = this.renderer;
    r.render(this.scene, this.cam.camera);
    if (this.wipe.value > 0 && this.overlayScene && this.overlayCam) {
      // paused time holds the wipe too, so whatever crosses the lens stays in step with it
      this.wipe.value += dt * this.wipeSpeed;
      if (this.wipe.value >= 1) this.wipe.value = 0;
      else {
        r.autoClear = false;
        r.render(this.overlayScene, this.overlayCam);
        r.autoClear = true;
      }
    }
    if (this.fore.children.some((c) => c.visible)) {
      r.autoClear = false;
      r.clearDepth();
      r.render(this.fore, this.cam.camera);
      r.autoClear = true;
    }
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
    this.snapshot?.dispose();
    this.warmTarget?.dispose();
    this.renderer.dispose();
  }
}
