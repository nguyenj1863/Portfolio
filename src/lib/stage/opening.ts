import * as THREE from 'three';
import { SHARED } from './shared';
import { Kit, type Look } from './scenes/kit';
import { Seal } from './cast/seal';
import { createEmbroidery } from './stipple/embroidery';
import { createOil } from './stipple/oil';
import { RESTAURANT } from './models';
import { backOut, clamp01, easeOut, inOut, lerp, smooth, win } from './scenes/motion';
import type { SceneContext } from './scenes/types';
import type { Within } from './camera';

/**
 * The opening: John's, a restaurant of felt no larger than a shoe box, on a
 * warm white table. Its awning unfolds, the sign turns to OPEN, the seal puts
 * its head out of the serving window, and the view goes in through it.
 *
 * What is behind that window is the homepage: the stage draws its own picture
 * first, small and in the right place, and this scene is drawn over it with a
 * hole where the window is. So the window only has to grow for the restaurant's
 * dark inside to become the room the site plays in.
 *
 * Everything here is a function of one time, t (s), so any moment of it can be
 * shown by itself.
 */

/** when things happen (s) */
export const BEATS = {
  land: [0, 0.34],
  awning: [0.32, 0.76],
  open: [0.72, 1.04],
  seal: [1.0, 1.24],
  duck: [1.44, 1.62],
  closer: [1.38, 2.2],
  /** the window is as large as the visitor's own: this scene is over */
  through: 2.2,
} as const;

/** warm white: the page has the same colour before anything is drawn (globals.css) */
export const TABLE_CLOTH = '#F7F0E4';

/** (only ever seen on the light ground) */
const wool = (light: string, dark: string, nap = 0.012): Extract<Look, { as: 'felt' }> => ({ as: 'felt', light: [light, light], dark: [dark, dark], nap });
const paint = (light: string, dark: string, o: object = {}): Look => ({ as: 'oil', light: [light, light], dark: [dark, dark], ...o });
const FOREST = ['#38683F', '#142C1B'] as const;
const CREAM = ['#FBF2E2', '#B59C7F'] as const;

/** stripes: cloth of two colours, and a thread of cream along each seam */
const STRIPES = /* glsl */ `
uniform float uWide;
uniform float uCount;
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  float s = (at.x / uWide + 0.5) * uCount;
  float w = fwidth(s) * 0.7;
  float f = fract(s * 0.5);
  float white = smoothstep(0.5 - w * 0.5, 0.5 + w * 0.5, f) * (1.0 - smoothstep(1.0 - w * 0.5, 1.0, f));
  hi = mix(hi, vec3(0.955, 0.895, 0.775), white);
  lo = mix(lo, vec3(0.43, 0.33, 0.235), white);
}
`;

const FOV = 27;
const V = new THREE.Vector3();
const EYE = new THREE.Vector3();
const AIM = new THREE.Vector3();

export class Opening {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 60);
  readonly through = BEATS.through;
  /** the serving window on the visitor's screen: its middle and half its size (NDC) */
  readonly hatch = { x: 0, y: 0, w: 0.2, h: 0.2 };
  private kit!: Kit;
  private seal!: Seal;
  private readonly house = new THREE.Group();
  private readonly backdrop: THREE.Mesh;
  private readonly hole: THREE.Mesh;
  private readonly under: THREE.Mesh;
  private bulb!: THREE.MeshBasicMaterial;
  private window = { x: 0, y: 0.5, w: 0.7, h: 0.42, front: 0.48 };
  private aspect = 1.6;
  private awake = false;
  private last = 0;

  static async load(ctx: SceneContext) {
    const o = new Opening();
    await o.build(ctx);
    return o;
  }

  private constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.backdrop = new THREE.Mesh(
      quad,
      new THREE.ShaderMaterial({
        name: 'stage:cloth',
        depthWrite: false,
        uniforms: { uColor: { value: new THREE.Color(TABLE_CLOTH) }, uAspect: { value: 1 }, uAt: { value: new THREE.Vector4(0, 0, 1, 0) } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.99995, 1.0); }',
        fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uAspect;
uniform vec4 uAt;
varying vec2 vAt;
float n2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // a little darker toward the edges, and under what stands on it
  vec2 q = vAt * vec2(min(1.0, uAspect * 0.62), 1.0);
  vec3 col = uColor * (1.0 - 0.055 * dot(q, q));
  // (a wide soft one, and a close one that says it stands there)
  vec2 s = (vAt - uAt.xy) / vec2(uAt.z / uAspect, uAt.z * 0.23);
  col *= 1.0 - uAt.w * vec3(0.17, 0.215, 0.27) * (1.0 - smoothstep(0.45, 1.12, length(s * vec2(1.0, 0.92) + vec2(0.0, 0.12))));
  col *= 1.0 - uAt.w * vec3(0.3, 0.37, 0.44) * (1.0 - smoothstep(0.64, 0.86, length(s * vec2(1.0, 1.06) + vec2(0.0, 0.09))));
  // (without this, eight bits show rings)
  col += (n2(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
      }),
    );
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -5;
    // The hole in this picture: a pane as large as the window that hides the cloth and nothing else
    // (it says it is as far away as can be). In it hangs the light of the lamp.
    this.hole = new THREE.Mesh(
      quad,
      new THREE.ShaderMaterial({
        name: 'stage:glow',
        blending: THREE.AdditiveBlending,
        uniforms: { uOn: { value: 0 } },
        vertexShader: `varying vec2 vAt;
void main() {
  vAt = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = 0.9999 * gl_Position.w;
}`,
        fragmentShader: /* glsl */ `
uniform float uOn;
varying vec2 vAt;
void main() {
  float d = length((vAt - vec2(-0.32, 0.3)) * vec2(0.9, 0.72));
  vec3 col = vec3(1.0, 0.6, 0.26) * (0.62 * exp(-d * d * 3.2) + 0.2 * exp(-d * d * 0.8));
  gl_FragColor = vec4(col * uOn, 1.0);
  #include <colorspace_fragment>
}`,
      }),
    );
    this.hole.renderOrder = -10;
    // what is under the table isn't seen either: there the seal waits
    this.under = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ colorWrite: false }));
    this.under.renderOrder = -4;
    this.scene.add(this.backdrop, this.house);
  }

  private async build(ctx: SceneContext) {
    const looks: Record<string, Partial<Look>> = {
      walls: wool(CREAM[0], '#A88C6E', 0.014),
      roof: wool('#C9854D', '#5E331B', 0.014),
      ridge: wool('#D39A63', '#6E4022'),
      chimney: wool('#F0DFC6', '#947A5F'),
      puff_0: wool('#FFFDF8', '#CDBFAC', 0.02),
      puff_1: wool('#FFFDF8', '#CDBFAC', 0.02),
      puff_2: wool('#FFFDF8', '#CDBFAC', 0.02),
      hatch: paint('#CE9A63', '#5C3A20', { second: ['#DEB581', '#DEB581'], along: 'x', span: [0.6, 0.3], strokes: 0.5 }),
      step: paint('#CDBFA9', '#7B6A56', { along: 'x', span: [0.5, 0.35], strokes: 0.5 }),
      lamp: paint(FOREST[0], FOREST[1], { strokes: 0.2, gloss: 0.4 }),
      door: wool(FOREST[0], FOREST[1]),
      sign: wool(FOREST[0], FOREST[1]),
      plaque: paint('#FBF3E3', '#A58E72', { along: 'x', span: [0.5, 0.25], strokes: 0.3 }),
      open: paint('#2F5F38', '#14301D', { strokes: 0 }),
      lawn: wool('#AEBB88', '#66764C', 0.02),
      bushes: wool('#5B8650', '#1E3A21', 0.024),
      pots: paint('#D08055', '#6C3420', { second: ['#E09C70', '#E09C70'], span: [0.24, 0.5] }),
      string: { as: 'ink', light: ['#8E7456', '#8E7456'], dark: ['#5E4A34', '#5E4A34'], edge: 0 },
      quilting: { as: 'ink', light: ['#8F552C', '#8F552C'], dark: ['#5C3218', '#5C3218'], from: 0.5, to: 0, soft: 0.8, edge: 0 },
      stitches_dark: { as: 'ink', light: ['#4C7A50', '#4C7A50'], dark: ['#274A2D', '#274A2D'], from: 0.5, to: 0, soft: 0.8, edge: 0 },
      stitches_light: { as: 'ink', light: ['#F7E9CF', '#F7E9CF'], dark: ['#A98F6E', '#A98F6E'], from: 0.4, to: 0, soft: 0.8, edge: 0 },
      valance_stitches: { as: 'ink', light: ['#B89A72', '#B89A72'], dark: ['#7A6040', '#7A6040'], from: 0.4, to: 0, soft: 0.8, edge: 0 },
    };
    const [kit, seal] = await Promise.all([
      Kit.load(ctx, RESTAURANT, looks, (k) => {
        const { wide, stripes } = k.get('awning').userData as { wide: number; stripes: number };
        const cloth: Look = { ...wool(FOREST[0], FOREST[1], 0.006), paint: STRIPES, uniforms: { uWide: { value: wide }, uCount: { value: stripes } } };
        k.dress(k.get('awning'), cloth);
        k.dress(k.get('valance'), cloth);
        k.get('letters').material = k.own(createEmbroidery({ light: ['#FFF6E4', '#FFF6E4'], dark: ['#A98D69', '#A98D69'] }));
        k.get('porthole').material = k.own(createOil({ light: ['#3A3F3A', '#3A3F3A'], dark: ['#161A17', '#161A17'], strokes: 0.3, gloss: 0.5 }));
        this.bulb = new THREE.MeshBasicMaterial({ color: '#FFE3AE' });
        k.get('bulb').material = this.bulb;
      }),
      Seal.load(ctx),
    ]);
    this.kit = kit;
    this.seal = seal;
    const walls = kit.get('walls').userData as { hatch: [number, number, number, number]; front: number };
    const [x, y, w, h] = walls.hatch;
    this.window = { x, y, w, h, front: walls.front };
    this.hole.position.set(x, y, walls.front - 0.1);
    this.hole.scale.set(w / 2 + 0.035, h / 2 + 0.035, 1);
    this.under.position.set(x, -0.495, walls.front - 0.02);
    this.under.scale.set(0.6, 0.5, 1);
    this.house.add(this.hole, this.under, kit.root, seal.group);
    seal.group.scale.setScalar(0.56);
    seal.feels('rest', true);
    this.at(0);
  }

  resize(w: number, h: number) {
    this.aspect = w / Math.max(1, h);
    this.camera.aspect = this.aspect;
  }

  /** everything as it is at this moment */
  at(t: number) {
    const { kit, seal, house, window: win_ } = this;
    const dt = Math.max(0, Math.min(0.05, t - this.last));
    this.last = t;
    // it is put down on the table, and gives a little
    const land = win(t, ...BEATS.land);
    const down = win(t, 0, 0.2);
    house.position.y = 0.17 * (1 - down) * (1 - down * down * 0.5);
    const give = t < 0.2 ? 0 : 0.045 * Math.exp(-(t - 0.2) * 11) * Math.sin((t - 0.2) * 30);
    house.scale.set(1 + give * 0.5, 1 - give, 1 + give * 0.5);
    house.rotation.y = -0.3 * (1 - smooth(win(t, 1.3, 2.05)));
    // the awning: from flat against the wall to straight out, its edge swinging after it
    const a = win(t, ...BEATS.awning);
    const open = a < 1 ? backOut(easeOut(a) * a + easeOut(a) * (1 - a), 1.3) : 1;
    const awning = kit.get('awning');
    awning.rotation.x = lerp(1.52, 0.34, open);
    awning.scale.z = lerp(0.34, 1, easeOut(a));
    const swing = t > 0.4 ? Math.exp(-(t - 0.4) * 4.2) * Math.sin((t - 0.4) * 17) * 0.4 : 0;
    kit.get('valance').rotation.x = -awning.rotation.x + swing;
    kit.get('valance').scale.y = lerp(0.25, 1, easeOut(win(t, 0.36, 0.62)));
    // the plaque turns over: it was CLOSED, or nothing, and now it is OPEN
    const f = win(t, ...BEATS.open);
    const plaque = kit.get('plaque');
    plaque.rotation.y = Math.PI * (1 - backOut(smooth(f), 1.1));
    plaque.rotation.z = t > BEATS.open[0] ? 0.16 * Math.exp(-(t - BEATS.open[0]) * 3.4) * Math.sin((t - BEATS.open[0]) * 15) : 0;
    // the light goes on with it
    const on = smooth(win(t, 0.7, 0.92)) * (1 - smooth(win(t, 1.86, 2.2)));
    (this.hole.material as THREE.ShaderMaterial).uniforms.uOn.value = on;
    this.bulb.color.set('#FFE3AE').multiplyScalar(0.3 + 0.7 * smooth(win(t, 0.7, 0.9)));
    // the seal comes up in the window, is delighted, and gets out of the way
    const up = win(t, ...BEATS.seal);
    const away = win(t, ...BEATS.duck);
    const rise = backOut(easeOut(up), 1.1) * (1 - inOut(away));
    seal.group.visible = up > 0 && away < 1;
    seal.group.position.set(win_.x + 0.035, win_.y - 0.93 + 0.52 * rise, win_.front - 0.24);
    seal.group.rotation.y = -0.06;
    if (seal.group.visible) {
      if (!this.awake) {
        this.awake = true;
        seal.feels('rest', true);
        seal.nextBlink = 9;
      }
      if (t > 1.2 && seal.mood === 'rest') {
        seal.feels('glad');
        seal.arms.r[1].target = 1.9;
      }
      seal.arms.r[1].target = 1.75 + 0.3 * Math.sin(t * 24);
      seal.tilt.target = 0.09;
      seal.step(dt, t);
    }
    // smoke
    kit.all('puff').forEach((p, i) => {
      const k = (t * 0.55 + i / 3) % 1;
      const from = kit.get('chimney').position;
      p.position.set(0.5 + 0.05 * Math.sin(k * 5 + i) + from.x, 1.66 + 0.24 * k, -0.02);
      p.scale.setScalar(Math.max(0.001, Math.sin(Math.PI * Math.min(1, k * 1.04)) ** 0.7 * (0.75 + 0.35 * k)));
    });
    this.look(t);
    // the shadow under it
    const cloth = (this.backdrop.material as THREE.ShaderMaterial).uniforms;
    V.set(0.06, 0, 0.12).project(this.camera);
    const edge = this.camera.position.distanceTo(V.clone().set(0, 0, 0));
    cloth.uAt.value.set(V.x, V.y, (1.52 / (edge * Math.tan((FOV * Math.PI) / 360))) * (1 + 0.2 * (1 - land)), 0.75 * land + 0.12);
    cloth.uAspect.value = this.aspect;
  }

  /** where the eye is: before the house, then up to the window and through it */
  private look(t: number) {
    const { camera, window: w, house } = this;
    const k = win(t, ...BEATS.closer);
    const tan = Math.tan((FOV * Math.PI) / 360);
    // the whole house: as tall as it looks well, and on a phone as wide as fits
    const whole = Math.max(1.56 / (2 * tan * 0.56), 2.5 / (2 * tan * this.aspect * 0.9));
    // where the window fills the visitor's own, its reveal included
    const near = Math.min(w.h / (2 * tan), w.w / (2 * tan * this.aspect)) * 0.92 - 0.17;
    // it comes nearer by the same share each moment, slowly at first
    const e = k * k * (1.6 - 0.6 * k);
    const away = (whole + 0.06 * Math.min(t, 1.4)) * Math.pow(near / whole, e);
    const turn = smooth(clamp01(k * 1.25));
    house.updateMatrixWorld();
    AIM.set(0, 0.78, 0).lerp(V.set(w.x, w.y, w.front).applyMatrix4(house.matrixWorld), smooth(clamp01(k * 1.7)));
    const el = lerp(0.1, 0, turn);
    EYE.set(0, Math.sin(el), Math.cos(el)).multiplyScalar(away).add(AIM);
    camera.position.copy(EYE);
    camera.lookAt(AIM);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // the window on the screen
    const c = V.set(w.x, w.y, w.front - 0.1).applyMatrix4(house.matrixWorld);
    const d = camera.position.distanceTo(c);
    c.project(camera);
    this.hatch.x = c.x;
    this.hatch.y = c.y;
    this.hatch.w = w.w / 2 / (d * tan * this.aspect);
    this.hatch.h = w.h / 2 / (d * tan);
  }

  /** where the page's own picture has to be so that it fills the window and little more, what matters of it (at fx, fy, NDC) in the middle */
  behind(out: Within, fx: number, fy: number) {
    const { x, y, w, h } = this.hatch;
    out.s = Math.min(1, Math.max(w, h) * 1.12);
    const k = 1 - smooth(clamp01((Math.min(w, h) - 0.55) / 0.45));
    out.x = (x - fx * out.s) * k;
    out.y = (y - fy * out.s) * k;
    return out;
  }

  /** draw it over what is there; the light and the ground are this scene's own meanwhile */
  readonly draw = (r: THREE.WebGLRenderer, light: (view: THREE.Matrix4) => void) => {
    const [a, b, k] = [SHARED.uThemeA.value, SHARED.uThemeB.value, SHARED.uGrainK.value];
    SHARED.uThemeA.value = SHARED.uThemeB.value = 1;
    const d = this.camera.position.distanceTo(AIM.set(0, 0.6, 0));
    SHARED.uGrainK.value = k * Math.min(3, Math.max(0.2, 5.6 / d));
    light(this.camera.matrixWorldInverse);
    r.autoClear = false;
    r.clearDepth();
    r.render(this.scene, this.camera);
    r.autoClear = true;
    SHARED.uThemeA.value = a;
    SHARED.uThemeB.value = b;
    SHARED.uGrainK.value = k;
  };

  dispose() {
    this.kit.dispose();
    this.seal.dispose();
    this.bulb.dispose();
    for (const m of [this.backdrop, this.hole, this.under]) (m.material as THREE.Material).dispose();
    this.backdrop.geometry.dispose();
  }
}
