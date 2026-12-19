import * as THREE from 'three';
import { loadGLB, meshesOf } from '../assets';
import { dotMesh, type Dotted } from '../stipple/dotted';
import { createStippleMaterial } from '../stipple/materials';
import { createLiquid, type Liquid } from '../stipple/liquid';
import { Particles, Stream } from '../stipple/fx';
import { Spring } from '../../motion/spring';
import { PLINTH_SHADOWS } from '../type';
import { backOut, clamp01, drift, easeIn, easeOut, inOut, key, lerp, linear, sampleTrack, smooth, win, type Key } from './motion';
import type { CameraPose } from '../camera';
import type { EnterMode, SceneContext, StageScene } from './types';

/**
 * The homepage: an iced matcha latte that makes itself above the lettering.
 *
 * Everything is a function of one sequence time `seq` (see T): the scoop
 * takes powder from the caddy and taps it into the bowl, the whisk froths it,
 * ice drops into the glass, the jug pours milk, the bowl tips a thin green
 * stream into the milk and the matcha settles into a marbled layer. After
 * that the drink idles, and every so often something small happens (a cube
 * is lifted and dropped back, the whisk flicks a drop, the scoop turns over).
 *
 * The intro enters at T.bowlGo: the glass already holds milk and ice, and the
 * pour is the page's first green. A visit that comes back to the homepage
 * sees the whole preparation once; after that it arrives finished.
 */

// ---------------------------------------------------------------------------
// Layout (scene units: the plinth is 1.42 in radius, its top at y = 0)
// ---------------------------------------------------------------------------

const GLASS_POS = new THREE.Vector3(0.1, 0.36, -0.2);
const GS = 1.3;
const BS = 1.5;
const WS = 1.45;
const SS = 2.0;
const CS = 2.1;
const PS = 2.0;

// the glass's inside (glass frame; must match build_matcha.py)
const innerR = (y: number) => 0.247 + ((y - 0.115) * (0.289 - 0.247)) / (0.95 - 0.115);
const LIQ_BOTTOM = 0.1;
const LIQ_TOP = 0.83;
const MILK_LEVEL = 0.5;
const FULL_LEVEL = 0.77;
const LAYER = 0.44;

/** sequence times (seconds) */
export const T = {
  caddyIn: 0.0,
  lidOff: 0.25,
  scoopGo: 0.15,
  powderOn: 1.12,
  powderStart: 1.92,
  powderEnd: 2.3,
  lidOn: 2.35,
  caddyOut: 2.7,
  scoopRest: 3.05,
  whiskGo: 2.45,
  whiskIn: 3.0,
  whiskEnd: 3.95,
  whiskRest: 4.75,
  iceStart: 3.55,
  iceGap: 0.15,
  pitcherIn: 4.35,
  milkStart: 5.0,
  milkEnd: 5.9,
  pitcherOut: 6.25,
  bowlGo: 6.0,
  pourStart: 6.62,
  pourEnd: 7.6,
  bowlRest: 8.5,
  mixStart: 6.95,
  mixEnd: 9.8,
  end: 9.8,
} as const;

export type MatchaMode = 'full' | 'intro' | 'finished';

interface Prop {
  node: THREE.Object3D;
  rest: { p: THREE.Vector3; q: THREE.Quaternion };
  seed: number;
  amp: number;
  /** smoothed weight of the idle drift (0 while a track drives the prop) */
  w: number;
}

interface Cube {
  node: THREE.Mesh;
  size: number;
  stack: THREE.Vector3;
  float: THREE.Vector3;
  depth: number;
  from: THREE.Vector3;
  q0: THREE.Quaternion;
  q1: THREE.Quaternion;
  drop: number;
  landed: boolean;
}

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E1 = new THREE.Euler();

const euler = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(E1.set(x, y, z, 'YXZ'));

const POSE_WIDE: CameraPose = { target: [0.04, 0.9, 0], az: 0, el: 7, fov: 26, fit: [3.3, 2.45], frac: [0.64, 0.88], shift: [0.2, 0.03] };
// portrait: the drink and the lettering above the text, which starts half way down
const POSE_COMPACT: CameraPose = { target: [0.02, 0.78, 0], az: 0, el: 9, fov: 32, fit: [3.1, 2.55], frac: [0.98, 0.42], shift: [0, 0.38] };

export async function createMatcha(ctx: SceneContext): Promise<StageScene> {
  return MatchaScene.create(ctx.spacing, ctx.reduced);
}

export class MatchaScene implements StageScene {
  readonly group = new THREE.Group();
  readonly parts: Dotted[] = [];
  readonly glassFrame = new THREE.Group();
  liquid!: Liquid;
  private props = new Map<string, Prop>();
  private dotted = new Map<string, Dotted>();
  private cubes: Cube[] = [];
  private milk!: Stream;
  private pour!: Stream;
  private fx = new Particles(700);
  private mound!: THREE.Points;
  private wobbleX = new Spring(0, { frequency: 2.2, damping: 0.22 });
  private wobbleZ = new Spring(0, { frequency: 2.0, damping: 0.22 });
  private scoopKeys: Key[] = [];
  private whiskKeys: Key[] = [];
  private bowlKeys: Key[] = [];
  private lip = new THREE.Vector3();
  private spout = new THREE.Vector3();
  /** sequence time */
  seq: number = T.end;
  playing = false;
  /** time of the drink's idle (for the slow swirl and the occasional details) */
  private idle = 0;
  private nextDetail = 6;
  private detail: { kind: number; t: number; cube: number; fired: boolean } | null = null;
  /** engine time of the current frame (ripples are timed against it) */
  private now = 0;
  private powderAcc = 0;
  private reduced = false;
  /** the opening starts from a glass already holding milk and ice: the jug never appears */
  private skipMilk = false;
  points = 0;

  pickables: THREE.Object3D[] = [];

  static async create(spacing: number, reduced = false) {
    const s = new MatchaScene();
    s.reduced = reduced;
    await s.build(spacing);
    return s;
  }

  private async build(S: number) {
    const gltf = await loadGLB('/models/stage/matcha.glb');
    const m = meshesOf(gltf.scene);
    const get = (n: string) => {
      const x = m.get(n);
      if (!x) throw new Error(`matcha.glb: no ${n}`);
      return x;
    };
    this.group.name = 'scene:matcha';

    // the glass and everything in it share the glass's frame
    const gf = this.glassFrame;
    gf.name = 'glassFrame';
    gf.position.copy(GLASS_POS);
    gf.scale.setScalar(GS);
    this.group.add(gf);
    const glass = get('glass');
    const body = get('liquid');
    const surface = get('surface');
    gf.add(glass, body, surface);
    const ices = [0, 1, 2, 3, 4].map((i) => get(`ice_${i}`));
    gf.add(...ices);

    const bowl = get('bowl');
    const froth = get('froth');
    bowl.add(froth);
    const whisk = get('whisk');
    const tines = get('whisk_tines');
    tines.position.set(0, 0, 0);
    whisk.add(tines);
    const scoop = get('scoop');
    const caddy = get('caddy');
    const lid = get('caddy_lid');
    const powder = get('caddy_powder');
    lid.position.set(0, 0.1, 0);
    caddy.add(lid, powder);
    const pitcher = get('pitcher');
    const sp = pitcher.userData.spout as number[] | undefined;
    this.spout.set(sp?.[0] ?? 0.12, sp?.[1] ?? 0.19, sp?.[2] ?? 0);
    for (const o of [bowl, whisk, scoop, caddy, pitcher]) {
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      this.group.add(o);
    }
    bowl.scale.setScalar(BS);
    whisk.scale.setScalar(WS);
    scoop.scale.setScalar(SS);
    caddy.scale.setScalar(CS);
    pitcher.scale.setScalar(PS);

    const g = S / GS;
    const jobs: [string, Promise<Dotted>][] = [
      ['glass', dotMesh(glass, { spacing: g, glass: true, haze: 0.008, twoSided: true, rim: 0, max: 130000 })],
      ...ices.map((ice, i): [string, Promise<Dotted>] => [
        `ice_${i}`,
        dotMesh(ice, { spacing: g * 0.8, glass: true, haze: 0.07, twoSided: true, rim: 0, seed: `ice${i}` }),
      ]),
      ['bowl', dotMesh(bowl, { spacing: S / BS, albedo: 0.86, rim: 0.3, hull: 1.0, contrast: 1.7 })],
      ['froth', dotMesh(froth, { spacing: (S / BS) * 0.85, albedo: 0.78, accent: 1, rim: 0.1, ao: 0, density: 1.15 })],
      ['whisk', dotMesh(whisk, { spacing: (S / WS) * 0.8, albedo: 0.9, rim: 0.3, hull: 0.8 })],
      ['whisk_tines', dotMesh(tines, { spacing: (S / WS) * 0.62, albedo: 0.95, rim: 0.35, ao: 0.7, paper: false, twoSided: true, density: 1.1 })],
      ['scoop', dotMesh(scoop, { spacing: (S / SS) * 0.7, albedo: 0.92, rim: 0.3, hull: 0.9 })],
      ['caddy', dotMesh(caddy, { spacing: S / CS, albedo: 0.9, rim: 0.3, hull: 0.9 })],
      ['caddy_lid', dotMesh(lid, { spacing: S / CS, albedo: 0.9, rim: 0.3, hull: 0.9 })],
      ['caddy_powder', dotMesh(powder, { spacing: (S / CS) * 0.85, albedo: 0.75, accent: 1, rim: 0, ao: 0, density: 1.2 })],
      ['pitcher', dotMesh(pitcher, { spacing: S / PS, albedo: 0.92, rim: 0.3, hull: 0.9 })],
    ];
    const [done, liquid] = await Promise.all([
      Promise.all(jobs.map(([, p]) => p)),
      createLiquid(body, surface, { spacing: g, glassScale: GS, radiusAt: (y) => innerR(y) - 0.005, bottom: LIQ_BOTTOM, top: LIQ_TOP }),
    ]);
    done.forEach((d, i) => {
      this.dotted.set(jobs[i][0], d);
      this.parts.push(d);
      this.points += d.count;
    });
    this.liquid = liquid;
    this.points += liquid.count;
    gf.add(liquid.volume);

    // ice: sizes from the model, an arrangement for the empty glass and one floating in the full glass
    const stack: [number, number, number][] = [
      [0.1, 0, 0.02],
      [-0.06, 0, 0.09],
      [-0.05, 0, -0.1],
      [0.03, 1, 0.0],
      [-0.02, 1, 0.07],
    ];
    const float: [number, number, number][] = [
      [0.1, 0.046, 0.05],
      [-0.1, 0.05, 0.04],
      [0.0, 0.055, -0.11],
      [0.05, 0.19, -0.02],
      [-0.06, 0.21, 0.08],
    ];
    ices.forEach((ice, i) => {
      ice.geometry.computeBoundingBox();
      const b = ice.geometry.boundingBox!;
      const size = b.max.y - b.min.y;
      const st = stack[i];
      const y = 0.092 + size / 2 + (st[1] ? 0.155 : 0);
      this.cubes.push({
        node: ice,
        size,
        stack: new THREE.Vector3(st[0], y, st[2]),
        float: new THREE.Vector3(float[i][0], 0, float[i][2]),
        depth: float[i][1],
        from: new THREE.Vector3(st[0] * 0.4 + (i % 2 ? 0.05 : -0.05), 1.55 + i * 0.06, st[2] * 0.4),
        q0: euler(0.9 + i, 0.4 * i, 0.7 - i * 0.3),
        q1: euler(0.05 * (i - 2), 0.5 * i + 0.3, 0.04 * (2 - i)),
        drop: T.iceStart + i * T.iceGap,
        landed: false,
      });
    });

    // the props' resting places and their idle drift
    const prop = (name: string, node: THREE.Object3D, p: number[], r: number[], seed: number, amp: number) => {
      const rest = { p: new THREE.Vector3(p[0], p[1], p[2]), q: euler(r[0], r[1], r[2]) };
      node.position.copy(rest.p);
      node.quaternion.copy(rest.q);
      this.props.set(name, { node, rest, seed, amp, w: 1 });
    };
    prop('bowl', bowl, [-1.0, 0.4, 0.2], [0.3, 0.2, 0.04], 1, 0.016);
    prop('whisk', whisk, [-0.74, 1.1, -0.06], [0.12, 0.6, 0.34], 2, 0.02);
    prop('scoop', scoop, [1.02, 0.94, 0.3], [0.32, Math.PI + 0.45, -0.38], 3, 0.018);
    prop('caddy', caddy, [1.06, 0.4, 0.12], [0.22, -0.3, 0], 4, 0.012);
    prop('pitcher', pitcher, [0.7, 1.6, -0.2], [0, Math.PI, 0], 5, 0.01);
    prop('glass', gf, [GLASS_POS.x, GLASS_POS.y, GLASS_POS.z], [0, 0, 0], 6, 0.012);
    this.group.add(this.fx.points);

    this.buildTracks();

    // streams
    this.milk = new Stream({ width: 0.016, accent: false, seed: 11 });
    this.pour = new Stream({ width: 0.014, accent: true, seed: 12 });
    this.group.add(this.milk.points, this.pour.points);

    // powder heaped on the scoop's tip
    const n = 420;
    const mp = new Float32Array(n * 3);
    const rk = new Float32Array(n);
    const nr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.016;
      const h = (1 - (r / 0.016) ** 2) * 0.011;
      mp[i * 3] = 0.165 + Math.cos(a) * r * 1.2;
      mp[i * 3 + 1] = 0.022 + h * Math.random();
      mp[i * 3 + 2] = Math.sin(a) * r;
      nr[i * 3 + 1] = 1;
      rk[i] = i / n;
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    mg.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
    mg.setAttribute('aRank', new THREE.BufferAttribute(rk, 1));
    mg.setAttribute('aAo', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    const moundMat = createStippleMaterial({ spacing: 0.0024, accent: 1, albedo: 0.8, density: 1.6, rim: 0, ao: 0, twoSided: true });
    this.mound = new THREE.Points(mg, moundMat);
    this.mound.renderOrder = 3;
    this.mound.visible = false;
    scoop.add(this.mound);

    this.pickables = [glass, bowl, whisk, scoop];
    this.apply(0);
  }

  pose(compact: boolean): CameraPose {
    return compact ? POSE_COMPACT : POSE_WIDE;
  }

  enter(mode: EnterMode) {
    this.reduced = mode === 'still';
    this.start(mode === 'intro' ? 'intro' : mode === 'first' ? 'full' : 'finished');
    // a later visit: something small happens soon after arriving
    if (mode === 'again') this.nextDetail = 0.9;
  }

  pick(o: THREE.Object3D) {
    const n = o.name;
    this.poke(n === 'bowl' || n === 'whisk' ? 'bowl' : n === 'scoop' ? 'scoop' : 'glass');
  }

  /** lip of the bowl in its own frame, the jug's spout, and the paths of the scoop, whisk and bowl */
  private buildTracks() {
    const bowl = this.props.get('bowl')!;
    const whisk = this.props.get('whisk')!;
    const scoop = this.props.get('scoop')!;
    // the bowl's rim toward +X (its own frame) is where it pours from
    this.lip.set(0.249, 0.262, 0);

    // pour pose: tipped toward the glass, its lip just above the glass's rim
    const tilt = -1.18;
    const qPour = euler(0, 0, tilt);
    const lipW = V1.copy(this.lip).multiplyScalar(BS).applyQuaternion(qPour);
    const rimY = GLASS_POS.y + GS * 0.963;
    const lipTarget = new THREE.Vector3(GLASS_POS.x - 0.21, rimY + 0.0, GLASS_POS.z + 0.02);
    const pourP = lipTarget.clone().sub(lipW);
    const r = bowl.rest;
    const rp = [r.p.x, r.p.y, r.p.z];
    this.bowlKeys = [
      key(T.bowlGo, rp, [0.3, 0.2, 0.04]),
      key(T.bowlGo + 0.42, [pourP.x - 0.05, pourP.y + 0.04, pourP.z], [0.05, 0, -0.25], inOut, [-0.95, 1.6, 0.1]),
      key(T.pourStart + 0.05, [pourP.x, pourP.y, pourP.z], [0, 0, tilt], easeOut),
      key(T.pourEnd - 0.1, [pourP.x + 0.01, pourP.y - 0.01, pourP.z], [0, 0, tilt - 0.12], linear),
      key(T.pourEnd + 0.15, [pourP.x - 0.02, pourP.y + 0.03, pourP.z], [0, 0, -0.5], easeOut),
      key(T.bowlRest, rp, [0.3, 0.2, 0.04], inOut, [-0.62, 0.95, 0.75]),
    ];

    // scoop: keys for its tip; converted to the scoop's pose below
    const tip = new THREE.Vector3(0.172, 0.02, 0).multiplyScalar(SS);
    const cr = this.props.get('caddy')!.rest.p;
    const caddyTop = new THREE.Vector3(cr.x, cr.y + 0.1 * CS, cr.z);
    const bowlTop = new THREE.Vector3(r.p.x + 0.02, r.p.y + 0.29 * BS, r.p.z + 0.11);
    const fromTip = (t: number, p: THREE.Vector3 | number[], rot: number[], ease = inOut, via?: number[]) => {
      const pp = Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : p;
      const q = euler(rot[0], rot[1], rot[2]);
      const o = tip.clone().applyQuaternion(q);
      const viaP = via ? [via[0], via[1], via[2]] : undefined;
      return key(t, [pp.x - o.x, pp.y - o.y, pp.z - o.z], rot, ease, viaP);
    };
    const sr = scoop.rest;
    const srE = new THREE.Euler().setFromQuaternion(sr.q, 'YXZ');
    const restRot = [srE.x, srE.y, srE.z];
    this.scoopKeys = [
      key(T.scoopGo, [sr.p.x, sr.p.y, sr.p.z], restRot),
      fromTip(0.72, [caddyTop.x - 0.02, caddyTop.y + 0.2, caddyTop.z], [0, Math.PI, -1.05], inOut, [1.25, 1.2, 0.3]),
      fromTip(0.93, [caddyTop.x - 0.01, caddyTop.y - 0.04, caddyTop.z], [0, Math.PI, -1.15], easeIn),
      fromTip(1.12, [caddyTop.x - 0.04, caddyTop.y + 0.0, caddyTop.z], [0, Math.PI, -0.5], easeOut),
      fromTip(1.32, [caddyTop.x - 0.1, caddyTop.y + 0.2, caddyTop.z + 0.04], [0.05, Math.PI, -0.12], inOut),
      fromTip(1.86, [bowlTop.x, bowlTop.y + 0.05, bowlTop.z], [0.05, Math.PI - 1.15, -0.05], inOut, [0.15, 1.95, 0.9]),
      fromTip(2.02, [bowlTop.x, bowlTop.y, bowlTop.z], [-1.55, Math.PI - 1.15, -0.1], backOut),
      fromTip(2.14, [bowlTop.x, bowlTop.y + 0.04, bowlTop.z], [-1.6, Math.PI - 1.15, -0.1], easeOut),
      fromTip(2.2, [bowlTop.x, bowlTop.y - 0.025, bowlTop.z], [-1.62, Math.PI - 1.15, -0.1], easeIn),
      fromTip(2.36, [bowlTop.x + 0.02, bowlTop.y + 0.05, bowlTop.z], [-1.2, Math.PI - 1.15, -0.1], easeOut),
      key(T.scoopRest, [sr.p.x, sr.p.y, sr.p.z], restRot, inOut, [0.35, 2.05, -0.55]),
    ];

    // whisk: down into the bowl, whisk (procedural, in the bowl's frame), out with a flick, home
    const wr = whisk.rest;
    const wE = new THREE.Euler().setFromQuaternion(wr.q, 'YXZ');
    const above = new THREE.Vector3(bowlTop.x, bowlTop.y + 0.3, bowlTop.z);
    this.whiskKeys = [
      key(T.whiskGo, [wr.p.x, wr.p.y, wr.p.z], [wE.x, wE.y, wE.z]),
      key(T.whiskIn - 0.12, [above.x, above.y, above.z], [0.3, 0.2, 0.04], inOut),
      key(T.whiskIn, [above.x, above.y - 0.32, above.z], [0.3, 0.2, 0.04], easeIn),
      key(T.whiskEnd, [above.x, above.y - 0.32, above.z], [0.3, 0.2, 0.04], linear),
      key(T.whiskEnd + 0.22, [above.x + 0.04, above.y + 0.06, above.z], [0.2, 0.9, -0.35], easeOut),
      key(T.whiskRest, [wr.p.x, wr.p.y, wr.p.z], [wE.x, wE.y, wE.z], inOut),
    ];
  }

  /** begin the choreography: the whole preparation, the intro's pour, or the finished drink */
  start(mode: MatchaMode) {
    this.seq = mode === 'full' ? 0 : mode === 'intro' ? T.bowlGo - 0.15 : T.end;
    this.skipMilk = mode === 'intro';
    this.playing = mode !== 'finished';
    this.fx.clear();
    for (const c of this.cubes) c.landed = this.seq > c.drop + 0.6;
    this.detail = null;
    this.nextDetail = 7 + Math.random() * 3;
    this.apply(0);
  }

  get done() {
    return this.seq >= T.end;
  }

  /** a visitor clicked: something small happens now */
  poke(what: 'glass' | 'bowl' | 'scoop') {
    if (!this.done || this.detail) return;
    this.detail = { kind: what === 'glass' ? 0 : what === 'bowl' ? 1 : 2, t: 0, cube: Math.floor(Math.random() * 3), fired: false };
  }

  update(dt: number, time: number) {
    this.now = time;
    if (this.playing) {
      this.seq = Math.min(T.end, this.seq + dt);
      if (this.seq >= T.end) this.playing = false;
    }
    this.idle += dt;
    this.wobbleX.step(dt);
    this.wobbleZ.step(dt);
    if (this.done && !this.reduced) {
      this.nextDetail -= dt;
      if (!this.detail && this.nextDetail <= 0) {
        this.detail = { kind: Math.floor(Math.random() * 4), t: 0, cube: Math.floor(Math.random() * 3), fired: false };
        this.nextDetail = 8 + Math.random() * 5;
      }
    }
    if (this.detail) {
      this.detail.t += dt;
      if (this.detail.t > 2.6) this.detail = null;
    }
    this.apply(dt, time);
    this.fx.update(dt);
  }

  // -------------------------------------------------------------------------
  // the pose of everything at this.seq
  // -------------------------------------------------------------------------

  private apply(dt: number, time = 0) {
    const s = this.seq;
    const t = this.reduced ? 0 : this.idle;
    const u = this.liquid.uniforms;

    // the liquid: milk, then matcha
    const milk = easeOut(win(s, T.milkStart + 0.08, T.milkEnd + 0.05));
    const tea = inOut(win(s, T.pourStart + 0.05, T.pourEnd + 0.1));
    const level = s < T.milkStart ? LIQ_BOTTOM - 0.02 : lerp(LIQ_BOTTOM, MILK_LEVEL, milk) + (FULL_LEVEL - MILK_LEVEL) * tea;
    u.uLevel.value = level;
    u.uLayer.value = LAYER;
    u.uMix.value = easeOut(win(s, T.mixStart, T.mixEnd));
    u.uPlume.value = Math.max(0, 0.62 * easeOut(win(s, T.pourStart + 0.05, T.pourEnd)) - 0.32 * win(s, T.pourEnd + 0.4, T.mixEnd));
    u.uSpread.value = easeOut(win(s, T.pourStart + 0.15, T.pourEnd + 0.6));
    u.uFlow.value = t * 0.55 + s * 0.4;
    u.uImpact.value.set(-0.045, 0.03);
    this.liquid.surface.visible = level > LIQ_BOTTOM;
    this.liquid.surface.position.set(0, level, 0);
    const rr = innerR(level) - 0.006;
    this.liquid.surface.scale.set(rr, 1, rr);

    // the glass floats; ice landing makes it wobble
    this.place('glass', dt, t, 0);
    const gf = this.glassFrame;
    Q1.setFromEuler(E1.set(this.wobbleX.value, 0, this.wobbleZ.value));
    gf.quaternion.multiply(Q1);
    gf.updateMatrixWorld(true);
    u.uToGlass.value.copy(gf.matrixWorld).invert();

    this.applyIce(s, level, t);
    this.applyBowl(s, dt, t);
    this.applyWhisk(s, dt, t);
    this.applyScoop(s, dt, t);
    this.applyCaddy(s, dt, t);
    this.applyPitcher(s, dt, t);
    this.applyStreams(s, level, time);
    this.applyDetail(t, level);
  }

  /** where the floating things darken the plinth */
  castShadows(strength: number) {
    const sh = PLINTH_SHADOWS.value;
    const cast = (i: number, o: THREE.Object3D, r: number, k: number) => {
      // higher up: a wider, fainter shadow
      const h = Math.max(0, o.position.y);
      sh[i].set(o.position.x + h * 0.12, o.position.z - h * 0.05, r * (1 + h * 0.35), (k * strength) / (1 + h * 1.4));
    };
    cast(0, this.glassFrame, 0.42, 1.25);
    cast(1, this.props.get('bowl')!.node, 0.36, 0.9);
    cast(2, this.props.get('whisk')!.node, 0.16, 0.7);
    cast(3, this.props.get('scoop')!.node, 0.22, 0.5);
  }

  /** a prop at rest (with drift), or driven by a track */
  private place(name: string, dt: number, t: number, active: number, pos?: THREE.Vector3, quat?: THREE.Quaternion) {
    const p = this.props.get(name)!;
    const k = dt > 0 ? 1 - Math.exp(-dt / 0.25) : 1;
    p.w += ((active ? 0 : 1) - p.w) * k;
    if (active && pos && quat) {
      p.node.position.copy(pos);
      p.node.quaternion.copy(quat);
    } else {
      p.node.position.copy(p.rest.p);
      p.node.quaternion.copy(p.rest.q);
    }
    drift(t, p.seed, p.amp, V3);
    p.node.position.addScaledVector(V3, p.w);
    // a slow sway, never the same twice
    Q2.setFromEuler(E1.set(Math.sin(t * 0.53 + p.seed) * 0.03 * p.w, Math.sin(t * 0.29 + p.seed * 2) * 0.06 * p.w, Math.sin(t * 0.47 + p.seed * 3) * 0.025 * p.w));
    p.node.quaternion.multiply(Q2);
  }

  private applyIce(s: number, level: number, t: number) {
    for (const [i, c] of this.cubes.entries()) {
      const n = c.node;
      const td = s - c.drop;
      if (td < 0) {
        // waiting above the glass, out of sight until it falls
        n.visible = false;
        continue;
      }
      n.visible = true;
      // fall under gravity onto the stack, with a small damped bounce
      const g = 9;
      const h = c.from.y - c.stack.y;
      const tf = Math.sqrt((2 * h) / g);
      let y: number;
      const fall = Math.min(1, td / tf);
      if (td < tf) {
        y = c.from.y - 0.5 * g * td * td;
      } else {
        const tb = td - tf;
        y = c.stack.y + Math.abs(Math.sin(tb * 11)) * 0.05 * Math.exp(-tb * 7);
        if (!c.landed) {
          c.landed = true;
          this.wobbleZ.kick((i % 2 ? 1 : -1) * 0.18);
          this.wobbleX.kick(0.08);
        }
      }
      V1.copy(c.from).lerp(c.stack, smooth(fall));
      V1.y = y;
      // floating: once the drink reaches it, the cube rides the surface
      const fy = level - c.depth;
      if (fy > c.stack.y) {
        const k = smooth(clamp01((fy - c.stack.y) / 0.12));
        V1.x = lerp(V1.x, c.float.x, k);
        V1.z = lerp(V1.z, c.float.z, k);
        V1.y = Math.max(V1.y, fy);
        // ice bobs a little in the drink
        V1.y += Math.sin(t * 1.3 + i * 1.7) * 0.004 * k;
      }
      n.position.copy(V1);
      n.quaternion.slerpQuaternions(c.q0, c.q1, easeOut(clamp01(td / (tf + 0.4))));
      if (level > c.stack.y) {
        Q1.setFromEuler(E1.set(Math.sin(t * 0.7 + i) * 0.05, t * 0.04 * (i % 2 ? 1 : -1) + level * (i - 2) * 0.8, Math.cos(t * 0.6 + i) * 0.05));
        n.quaternion.multiply(Q1);
      }
    }
  }

  private applyBowl(s: number, dt: number, t: number) {
    const active = sampleTrack(this.bowlKeys, s, V1, Q1);
    this.place('bowl', dt, t, active, V1, Q1);
    // froth: a heap of powder, then whisked up to a surface, then poured out
    const froth = this.dotted.get('froth')!.mesh;
    const heap = easeOut(win(s, T.powderStart + 0.08, T.powderEnd + 0.1));
    const whisked = inOut(win(s, T.whiskIn + 0.05, T.whiskEnd));
    const poured = inOut(win(s, T.pourStart, T.pourEnd));
    froth.visible = heap > 0.01;
    // what the pour leaves behind: a thin green film at the bottom of the bowl
    const sc = lerp(0.42 * heap, 1, whisked) * (1 - 0.58 * poured);
    froth.scale.set(sc, lerp(2.4, 1, whisked), sc);
    froth.position.set(0, lerp(-0.125, 0, whisked) - 0.11 * poured, 0);
    froth.rotation.y = whisked * 6 + s * 0.2;
  }

  private applyWhisk(s: number, dt: number, t: number) {
    const active = sampleTrack(this.whiskKeys, s, V1, Q1);
    if (active && s > T.whiskIn && s < T.whiskEnd) {
      // whisking: a quick zig-zag through the bowl, in the bowl's frame, with a little follow-through
      const bowl = this.props.get('bowl')!.node;
      bowl.updateMatrixWorld();
      const w = s - T.whiskIn;
      const ramp = smooth(win(s, T.whiskIn, T.whiskIn + 0.15)) * (1 - smooth(win(s, T.whiskEnd - 0.12, T.whiskEnd)));
      const x = Math.sin(w * Math.PI * 2 * 5.2) * 0.075 * ramp;
      const z = Math.sin(w * Math.PI * 2 * 2.6) * 0.035 * ramp;
      V2.set(x, 0.07, z).applyMatrix4(bowl.matrixWorld);
      V1.copy(V2);
      Q2.setFromEuler(E1.set(0, w * 4, -Math.cos(w * Math.PI * 2 * 5.2) * 0.22 * ramp, 'YXZ'));
      Q1.copy(bowl.quaternion).multiply(Q2);
      // froth bubbles
      if (dt > 0 && Math.random() < 0.6) {
        this.fx.spawn({ x: V2.x + (Math.random() - 0.5) * 0.15, y: V2.y + 0.09, z: V2.z + (Math.random() - 0.5) * 0.12, vx: (Math.random() - 0.5) * 0.4, vy: 0.5 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.3, life: 0.5, size: 0.8, accent: Math.random() < 0.5, g: 0.6, drag: 1.5 });
      }
    }
    // the flick on the way out throws a green drop
    if (dt > 0 && s > T.whiskEnd + 0.12 && s - dt <= T.whiskEnd + 0.12) {
      const wn = this.props.get('whisk')!.node;
      this.fx.spawn({ x: wn.position.x, y: wn.position.y, z: wn.position.z, vx: 0.6, vy: 1.6, vz: 0.1, life: 1.2, size: 2.2, accent: true, g: 1, drag: 0.2 });
    }
    this.place('whisk', dt, t, active, V1, Q1);
  }

  private applyScoop(s: number, dt: number, t: number) {
    const active = sampleTrack(this.scoopKeys, s, V1, Q1);
    this.place('scoop', dt, t, active, V1, Q1);
    this.mound.visible = s > T.powderOn && s < T.powderStart + 0.06;
    // powder falls from the tip while it is turned over, and with the tap
    if (dt > 0 && s > T.powderStart && s < T.powderEnd) {
      const sc = this.props.get('scoop')!.node;
      sc.updateMatrixWorld();
      V2.set(0.168, 0.02, 0).applyMatrix4(sc.matrixWorld);
      const bowl = this.props.get('bowl')!.node;
      const tap = s > 2.19 && s < 2.26 ? 3 : 1;
      this.powderAcc += dt * 260 * tap;
      while (this.powderAcc > 1) {
        this.powderAcc -= 1;
        this.fx.spawn({
          x: V2.x + (Math.random() - 0.5) * 0.03,
          y: V2.y - Math.random() * 0.02,
          z: V2.z + (Math.random() - 0.5) * 0.03,
          vx: (Math.random() - 0.5) * 0.12,
          vy: -0.5 - Math.random() * 0.4,
          vz: (Math.random() - 0.5) * 0.12,
          life: 0.9,
          size: 0.7 + Math.random() * 0.5,
          accent: true,
          g: 0.9,
          drag: 1.6,
          floor: bowl.position.y + 0.12,
        });
      }
    }
  }

  private applyCaddy(s: number, dt: number, t: number) {
    const caddy = this.dotted.get('caddy')!;
    const lid = this.dotted.get('caddy_lid')!;
    const powder = this.dotted.get('caddy_powder')!;
    const appear = s >= T.end ? 0 : easeOut(win(s, T.caddyIn, T.caddyIn + 0.4)) * (1 - easeIn(win(s, T.caddyOut, T.caddyOut + 0.35)));
    for (const d of [caddy, lid, powder]) this.setAppear(d, appear, 0.5);
    caddy.mesh.visible = appear > 0.001;
    this.place('caddy', dt, t, 0);
    const off = easeOut(win(s, T.lidOff, T.lidOff + 0.35)) * (1 - inOut(win(s, T.lidOn, T.lidOn + 0.3)));
    lid.mesh.position.set(-0.1 * off, 0.1 + 0.2 * off, -0.04 * off);
    lid.mesh.rotation.set(0, 0, 0.75 * off);
  }

  private applyPitcher(s: number, dt: number, t: number) {
    const d = this.dotted.get('pitcher')!;
    const appear =
      s >= T.end || this.skipMilk ? 0 : easeOut(win(s, T.pitcherIn, T.pitcherIn + 0.4)) * (1 - easeIn(win(s, T.pitcherOut, T.pitcherOut + 0.35)));
    this.setAppear(d, appear, 0.5);
    d.mesh.visible = appear > 0.001;
    if (!d.mesh.visible) return;
    // tilt about the spout, so the lip stays over the glass while the jug tips
    const tilt = inOut(win(s, T.milkStart - 0.25, T.milkStart + 0.05)) * (1 - inOut(win(s, T.milkEnd, T.milkEnd + 0.3)));
    const extra = Math.sin(win(s, T.milkStart, T.milkEnd) * Math.PI) * 0.15;
    const q = euler(0, Math.PI, -(1.0 + extra) * tilt);
    const target = V2.set(GLASS_POS.x + 0.18, GLASS_POS.y + GS * 0.963 + 0.12 + 0.08 * (1 - tilt), GLASS_POS.z + 0.02);
    const o = V3.copy(this.spout).multiplyScalar(PS).applyQuaternion(q);
    V1.copy(target).sub(o);
    // arrive from the right
    V1.x += (1 - appear) * 0.25;
    this.place('pitcher', dt, t, 1, V1, q);
  }

  private applyStreams(s: number, level: number, time: number) {
    const gf = this.glassFrame;
    // milk from the spout
    if (!this.skipMilk && s > T.milkStart - 0.05 && s < T.milkEnd + 0.3) {
      const p = this.props.get('pitcher')!.node;
      p.updateMatrixWorld();
      V1.copy(this.spout).applyMatrix4(p.matrixWorld);
      V2.set(0.06, level, 0.02).applyMatrix4(gf.matrixWorld);
      this.milk.aim(V1, V3.set(-0.5, -0.2, 0).normalize(), V2);
      const head = easeOut(win(s, T.milkStart, T.milkStart + 0.14));
      const tail = easeIn(win(s, T.milkEnd - 0.05, T.milkEnd + 0.2));
      this.milk.set(head, tail, time * 1.6);
    } else this.milk.set(0, 0, 0);
    // matcha from the bowl's lip
    if (s > T.pourStart - 0.05 && s < T.pourEnd + 0.3) {
      const b = this.props.get('bowl')!.node;
      b.updateMatrixWorld();
      V1.copy(this.lip).applyMatrix4(b.matrixWorld);
      const imp = this.liquid.uniforms.uImpact.value;
      V2.set(imp.x, level, imp.y).applyMatrix4(gf.matrixWorld);
      this.pour.aim(V1, V3.set(0.55, -0.3, 0).normalize(), V2);
      const head = easeOut(win(s, T.pourStart, T.pourStart + 0.16));
      const tail = easeIn(win(s, T.pourEnd - 0.08, T.pourEnd + 0.18));
      this.pour.set(head, tail, time * 1.7);
      if (s > T.pourStart + 0.12 && this.liquid.uniforms.uRipple.value.z < time - 1.5) this.liquid.uniforms.uRipple.value.set(imp.x, imp.y, time, 0.7);
    } else this.pour.set(0, 0, 0);
  }

  /** the occasional detail once the drink is finished */
  private applyDetail(t: number, level: number) {
    const d = this.detail;
    if (!d) return;
    const u = this.liquid.uniforms;
    if (d.kind === 0) {
      // a cube is lifted out and dropped back in
      const c = this.cubes[d.cube];
      const up = easeOut(win(d.t, 0, 0.55));
      const fall = easeIn(win(d.t, 0.95, 1.2));
      const h = 0.38 * up * (1 - fall);
      c.node.position.y += h;
      c.node.rotateY(up * (1 - fall) * 1.2);
      if (d.t > 1.2 && !d.fired) {
        d.fired = true;
        this.splash(c.node.position, level);
      }
    } else if (d.kind === 1) {
      // the whisk twirls and flicks a drop into the glass
      const w = this.props.get('whisk')!.node;
      const k = smooth(win(d.t, 0, 0.7)) * (1 - smooth(win(d.t, 1.0, 1.6)));
      w.rotateY(k * Math.PI * 2);
      w.rotateZ(-Math.sin(k * Math.PI) * 0.35);
      if (d.t > 0.7 && !d.fired) {
        d.fired = true;
        this.fx.spawn({ x: w.position.x + 0.05, y: w.position.y + 0.02, z: w.position.z, vx: 1.15, vy: 0.9, vz: -0.15, life: 1.4, size: 2.2, accent: true, g: 1, drag: 0.1 });
      }
      if (d.t > 1.45 && u.uRipple.value.z < this.now - 1.2) u.uRipple.value.set(-0.06, 0.02, this.now, 0.6);
    } else if (d.kind === 2) {
      // the scoop turns over once, end over end
      const sc = this.props.get('scoop')!.node;
      const k = inOut(win(d.t, 0.1, 1.4));
      sc.rotateZ(k * Math.PI * 2);
      sc.position.y += Math.sin(k * Math.PI) * 0.08;
    } else {
      // bubbles rise and a ripple crosses the drink
      const gf = this.glassFrame;
      if (d.t < 0.5 && Math.random() < 0.25) {
        V1.set((Math.random() - 0.5) * 0.25, 0.25 + Math.random() * 0.2, 0.12 + Math.random() * 0.08).applyMatrix4(gf.matrixWorld);
        this.fx.spawn({ x: V1.x, y: V1.y, z: V1.z, vx: 0, vy: 0.25, vz: 0, life: 1.3, size: 0.9, g: -0.05, drag: 0.5, floor: -10 });
      }
      if (d.t > 1.0 && !d.fired) {
        d.fired = true;
        u.uRipple.value.set(0.05, -0.04, this.now, 0.5);
      }
    }
  }

  private splash(at: THREE.Vector3, level: number) {
    const gf = this.glassFrame;
    V1.set(at.x, level, at.z).applyMatrix4(gf.matrixWorld);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.3 + Math.random() * 0.5;
      this.fx.spawn({ x: V1.x, y: V1.y + 0.01, z: V1.z, vx: Math.cos(a) * sp * 0.6, vy: 0.9 + Math.random() * 0.9, vz: Math.sin(a) * sp * 0.4, life: 0.8, size: 0.9 + Math.random() * 0.6, accent: Math.random() < 0.65, g: 1, drag: 0.6, floor: V1.y - 0.02 });
    }
    this.liquid.uniforms.uRipple.value.set(at.x, at.z, this.now, 1);
    this.wobbleZ.kick(0.12);
  }

  private setAppear(d: Dotted, appear: number, scatter: number) {
    d.material.uniforms.uAppear.value = appear;
    d.material.uniforms.uScatter.value = scatter;
    if (d.paper) (d.paper as THREE.Material).visible = appear > 0.9;
    if (d.hull) d.hull.visible = appear > 0.95;
  }

  /** assemble (1) or disperse (0) the whole scene: used by scene transitions */
  setPresence(appear: number, scatter = 0.6) {
    for (const d of this.parts) {
      const n = d.mesh.name;
      if (n === 'caddy' || n === 'caddy_lid' || n === 'caddy_powder' || n === 'pitcher') continue;
      this.setAppear(d, appear, scatter);
    }
    this.liquid.uniforms.uAppear.value = appear;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.fx.dispose();
    this.milk.dispose();
    this.pour.dispose();
  }
}

export const MATCHA_LAYOUT = { glass: GLASS_POS, glassScale: GS };
