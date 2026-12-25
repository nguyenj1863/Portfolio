import * as THREE from 'three';
import { INK, Kit, Sculpture, toward } from './kit';
import { createPicture, createPrint, printFonts, type Fonts, type Print } from '../stipple/picture';
import { createInkMaterial } from '../stipple/ink';
import { Spring } from '../../motion/spring';
import { clamp01, easeIn, easeOut, inOut, lerp, smooth } from './motion';
import { KINDS, Line, STEPS, type Inspection, type Piece, type PieceId } from './kal.line';
import { SCREEN, TAG, drawBoard, drawTag } from './kal.screens';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Kal-Polymers: a compact inspection line under one large dashboard.
 *
 * A piece rides from the tray to the camera, is looked at, and goes into the
 * bin for plastic or the one for everything else. What is being inspected and
 * what it is called is kept in one place (kal.line.ts); everything here only
 * draws that. The visitor can click a piece or carry it to the belt.
 */

// where things are (build_kal.py has the same numbers)
const TOP = 0.44;
const XA = -0.5;
const XB = 0.36;
const ZB = 0.13;
const R = 0.052;
const CAM = -0.07;
const FLAP = 0.435;
const NEAR = 0.63;
const FAR = 1.03;
const LENS = 0.69;
/** once round the belt (m) */
const LOOP = 2 * (XB - XA) + 2 * Math.PI * R;
/** where a piece gets on, and where it leaves the belt */
const ON = -0.4;
const OFF = XB + 0.045;
/** the flap as a bridge, and hanging down */
const BRIDGE = -0.15;
const DOWN = -1.46;

/** where each waits on the tray, and how it is turned there */
const SPOT: Record<PieceId, { x: number; z: number; yaw: number }> = {
  cap: { x: -1.105, z: ZB + 0.045, yaw: 0.2 },
  battery: { x: -0.955, z: ZB - 0.05, yaw: 0 },
  flake: { x: -0.805, z: ZB + 0.06, yaw: 0.35 },
  screw: { x: -0.655, z: ZB - 0.03, yaw: 0 },
};

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const M = new THREE.Matrix4();

/** the light that comes out of the lens */
function createCone(k: { value: number }) {
  const g = new THREE.BufferGeometry();
  const a = 0.03;
  const [x, z] = [0.13, 0.15];
  const top = LENS - TOP;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-a, top, -a, a, top, -a, a, top, a, -a, top, a, -x, 0.004, -z, x, 0.004, -z, x, 0.004, z, -x, 0.004, z], 3));
  g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const m = new THREE.ShaderMaterial({
    uniforms: { uK: k },
    vertexShader: 'varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
uniform float uK;
varying float vY;
void main() {
  gl_FragColor = vec4(vec3(0.13, 0.69, 0.3), uK * mix(0.05, 0.2, vY / ${top.toFixed(3)}));
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const o = new THREE.Mesh(g, m);
  o.position.set(CAM, TOP, ZB);
  o.renderOrder = 8;
  return o;
}

export async function createKal(ctx: SceneContext): Promise<StageScene> {
  const s = new Kal(ctx, 0);
  await s.build();
  return s;
}

class Kal extends Sculpture {
  private fonts!: Fonts;
  private readonly line = new Line();
  private board!: Print;
  private readonly tags: Record<'plastic' | 'other', Print | null> = { plastic: null, other: null };
  /** the bin whose name is green */
  private lit: 'plastic' | 'other' | null = null;
  private count = 1284;
  private readonly hours = [0.62, 0.7, 0.66, 0.78, 0.84, 0.6, 0.74, 0.9, 0.82, 0.88, 0.34];
  private hour = 0.34;
  private readonly run = { value: 0 };
  private readonly beam = { uBeam: { value: new THREE.Vector4() }, uBeamK: { value: 0 } };
  private readonly light = { value: 0 };
  private lamp!: THREE.MeshBasicMaterial;
  private flap = BRIDGE;
  private readonly tilt = new Spring(0, { frequency: 2.6, damping: 0.8 });
  private focus = 0;
  private readonly knocks = { plastic: new Spring(0, { frequency: 6, damping: 0.25 }), other: new Spring(0, { frequency: 6, damping: 0.25 }) };
  /** a piece in the visitor's hand */
  private readonly hand = new THREE.Vector3();
  private held: PieceId | null = null;
  private hovered: PieceId | null = null;
  /** where a piece was let go, and how far each is raised above its place */
  private readonly from = new Map<PieceId, THREE.Vector3>();
  private readonly raised: Record<PieceId, number> = { cap: 0, battery: 0, flake: 0, screw: 0 };
  /** where on the belt a piece was put down by hand */
  private put = ON;
  private wasAt = ON;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.52, el: 13 } : { top: 1.56, el: 11.5 };
  }

  async build() {
    const beam = { beam: true, uniforms: this.beam };
    const [kit, fonts] = await Promise.all([Kit.load(this.ctx, 'kal', { cap: beam, battery: beam, flake: beam, screw: beam }), printFonts()]);
    this.use(kit);
    this.fonts = fonts;
    this.board = createPrint(SCREEN.w, SCREEN.h, this.ctx.compact() ? 0.7 : 1);
    kit.get('screen').material = kit.own(createPicture(this.board.texture, { gloss: 0.12 }));
    for (const [n, id] of [['bin_far_tag', 'plastic'], ['bin_near_tag', 'other']] as const) {
      const print = createPrint(TAG.w, TAG.h, 1.5);
      this.tags[id] = print;
      kit.get(n).material = kit.own(createPicture(print.texture));
    }
    kit.get('belt').material = kit.own(
      createInkMaterial(
        {
          ...INK.coal,
          night: true,
          from: 1.0,
          to: 0.3,
          edge: 0.2,
          baked: true,
          mapped: true,
          ...beam,
          paint: /* glsl */ `
uniform float uRun;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  // ribs across it, so that it can be seen to move
  float s = fract((vMap.x * ${LOOP.toFixed(4)} - uRun) / 0.0682);
  float aa = fwidth(vMap.x) * ${(LOOP / 0.0682).toFixed(2)};
  covered = mix(1.0, 0.28, smoothstep(0.17 + aa, 0.17 - aa, abs(s - 0.5)) * (1.0 - smoothstep(0.3, 0.8, aa)));
}
`,
        },
        { uRun: this.run },
      ),
    );
    this.lamp = new THREE.MeshBasicMaterial({ color: '#2C3A32' });
    kit.get('lamp').material = this.lamp;
    this.art.add(createCone(this.light));

    this.line.onStep = (a) => this.stepped(a);
    this.line.onSorted = (kind) => {
      this.count++;
      const i = this.hours.length - 1;
      if (this.hour > 0.95) {
        this.hours.shift();
        this.hours.push(0.06);
        this.hour = 0.06;
      }
      const was = this.hours[i];
      this.hour += 0.09;
      this.tasks.run('hour', 0.4, (u) => ((this.hours[i] = lerp(was, this.hour, easeOut(u))), this.show()));
      this.knocks[kind.plastic ? 'plastic' : 'other'].velocity -= 1.2;
      this.show();
    };

    for (const k of KINDS) {
      this.part(k.id, {
        cursor: 'grab',
        liftable: true,
        hover: (on) => (this.hovered = on ? k.id : this.hovered === k.id ? null : this.hovered),
        click: () => this.send(k.id),
        grab: (h) => {
          if (!this.line.take(k.id)) return null;
          this.held = k.id;
          const o = kit.get(k.id).position;
          const by = o.clone().sub(h.at);
          this.hand.copy(o);
          return {
            move: (to) => this.hand.copy(to.at).add(by),
            release: () => {
              this.held = null;
              const p = this.hand;
              const over = p.x > XA - 0.06 && p.x < XB + 0.05 && p.y > TOP - 0.14;
              this.from.set(k.id, p.clone());
              this.put = THREE.MathUtils.clamp(p.x, ON, CAM - 0.12);
              this.line.drop(k.id, over);
              if (this.reduced && over) this.finish(k.id);
            },
          };
        },
      });
      this.actions.push({ id: k.id, label: `Inspect the ${k.name.toLowerCase()}`, run: () => this.send(k.id) });
    }
    this.line.clear();
    this.show();
    this.name(null);
    this.pose(0);
  }

  // -------------------------------------------------------------------------
  // what the record says, drawn
  // -------------------------------------------------------------------------

  private send(id: PieceId) {
    if (!this.line.send(id)) return;
    if (this.reduced) this.finish(id);
  }

  /** with reduced motion a piece is simply sorted */
  private finish(id: PieceId) {
    for (let i = 0; i < 200 && this.line.piece(id).place !== 'tray'; i++) this.line.step(0.1);
    this.name(null);
    this.show();
  }

  private stepped(a: Inspection) {
    if (a.step === 'in') this.wasAt = a.byHand ? this.put : ON;
    if (a.step === 'verdict') this.ctx.say(`${a.piece.kind.name}: ${a.piece.kind.plastic ? 'plastic' : 'not plastic'}.`);
    this.name(this.line.goal);
    this.show();
  }

  private show() {
    this.board.draw((g, w, h) => drawBoard(g, w, h, { count: this.count, hours: this.hours, reading: this.line.reading }, this.fonts));
  }

  /** the name on a bin turns green while something is going there */
  private name(goal: 'plastic' | 'other' | null) {
    if (goal === this.lit && goal !== null) return;
    this.lit = goal;
    this.tags.plastic!.draw((g, w, h) => drawTag(g, w, h, 'Plastic', goal === 'plastic', this.fonts));
    this.tags.other!.draw((g, w, h) => drawTag(g, w, h, 'Not plastic', goal === 'other', this.fonts));
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.line.clear(mode === 'first' ? null : KINDS[0]);
    this.held = null;
    this.from.clear();
    this.flap = BRIDGE;
    this.name(null);
    this.show();
    this.pose(0);
    if (mode === 'first') this.tasks.after('first', 0.5, () => this.line.send('cap'));
  }

  protected tick(dt: number, _m: Motion) {
    const was = this.line.active;
    this.line.step(dt);
    if (was && !this.line.active) this.name(null);
    const a = this.line.active;
    // the head turns to what is coming, and the lens finds its focus
    const at = a && (a.step === 'in' || a.step === 'hop') ? this.x(a) - CAM : 0;
    this.tilt.target = THREE.MathUtils.clamp(Math.atan2(at, 0.36), -0.5, 0.5) * (a ? 1 : 0);
    this.tilt.step(dt);
    const looking = !!a && (a.step === 'focus' || a.step === 'scan' || a.step === 'verdict');
    this.focus = toward(this.focus, looking ? 1 : 0, 9, dt);
    this.light.value = toward(this.light.value, looking && a!.step !== 'verdict' ? 1 : 0, 14, dt);
    this.lamp.color.set(looking ? '#65D994' : '#2C3A32');
    this.flap = toward(this.flap, this.line.goal === 'other' ? DOWN : BRIDGE, 11, dt);
    for (const s of Object.values(this.knocks)) s.step(dt);
    for (const k of KINDS) {
      const up = this.held === k.id ? 0 : this.line.piece(k.id).place === 'next' ? 0.03 : this.hovered === k.id ? 0.018 : 0;
      this.raised[k.id] = toward(this.raised[k.id], up, 14, dt);
    }
    this.pose(dt);
  }

  /** where along the line the piece on it is */
  private x(a: Inspection) {
    const u = clamp01(a.t / STEPS[a.step]);
    if (a.step === 'hop') return ON;
    if (a.step === 'in') return lerp(this.wasAt, CAM, inOut(u));
    if (a.step === 'out') return lerp(CAM, OFF, u * u * (1.6 - 0.6 * u));
    if (a.step === 'fall') return OFF;
    return CAM;
  }

  private belt = 0;

  private pose(dt: number) {
    const { kit, line } = this;
    const a = line.active;
    // the belt goes along with what is on it
    if (a) {
      const x = this.x(a);
      if (line.running) this.run.value += Math.max(0, x - this.belt);
      this.belt = x;
    }
    kit.get('flap').rotation.z = this.flap;
    kit.get('head').rotation.z = this.tilt.value;
    const barrel = kit.get('barrel');
    barrel.rotation.y = this.focus * 1.1;
    barrel.position.y = -0.012 * this.focus;
    for (const [n, id] of [['bin_far', 'plastic'], ['bin_near', 'other']] as const) {
      const v = this.knocks[id].value;
      const bin = kit.get(n);
      bin.position.y = Math.max(0, v * 0.03);
      bin.rotation.z = v * 0.16;
    }

    // the scan runs across the piece, once there and back
    const scan = a?.step === 'scan' ? a.t / STEPS.scan : -1;
    this.beam.uBeamK.value = scan < 0 ? 0 : Math.min(1, scan * 8, (1 - scan) * 8);
    if (scan >= 0) {
      const at = CAM - 0.12 + 0.24 * smooth(scan);
      this.art.updateWorldMatrix(true, false);
      M.multiplyMatrices(this.ctx.camera.matrixWorldInverse, this.art.matrixWorld);
      N.set(1, 0, 0).transformDirection(M);
      V.set(at, TOP, ZB).applyMatrix4(M);
      this.beam.uBeam.value.set(N.x, N.y, N.z, -N.dot(V));
    }
    for (const p of line.pieces) this.place(p, dt);
  }

  private place(p: Piece, dt: number) {
    const { id } = p.kind;
    const o = this.kit.get(id);
    const s = SPOT[id];
    const u = (o.material as THREE.ShaderMaterial).uniforms;
    let there = 1;
    o.rotation.set(0, s.yaw, 0);
    const up = this.raised[id];
    if (p.place === 'hand') {
      o.position.lerp(this.hand, dt ? 1 - Math.exp(-dt * 26) : 1);
      o.position.y = Math.max(o.position.y, 0.02);
      return;
    }
    const home = V.set(s.x, TOP - 0.006 + up, s.z);
    const from = this.from.get(id);
    if (p.place === 'tray' || p.place === 'next') {
      if (from) {
        // it was let go somewhere else: it comes back
        const k = clamp01(p.t / 0.36);
        o.position.lerpVectors(from, home, inOut(k));
        o.position.y += 0.1 * Math.sin(Math.PI * k);
        if (k >= 1) this.from.delete(id);
      } else o.position.copy(home);
      o.rotation.z = -up * 3;
    } else if (p.place === 'back') {
      o.position.copy(home);
      there = smooth(clamp01(p.t / 0.3));
    } else if (p.place === 'bin') {
      const x = p.kind.plastic ? FAR : NEAR;
      o.position.set(x, 0.05, ZB);
      o.rotation.set(0.3, s.yaw, -1.3);
      there = 1 - smooth(clamp01((p.t - 0.5) / 0.25));
    } else {
      const a = this.line.active!;
      const k = clamp01(a.t / STEPS[a.step]);
      const x = this.x(a);
      o.position.set(x, TOP, ZB);
      if (a.step === 'hop') {
        const j = inOut(k);
        o.position.set(lerp(s.x, ON, j), TOP + 0.17 * Math.sin(Math.PI * j), lerp(s.z, ZB, j));
        o.rotation.z = -0.35 * Math.sin(Math.PI * j);
      } else if (a.step === 'in' && from) {
        const j = clamp01(a.t / 0.16);
        o.position.lerpVectors(from, V.set(x, TOP, ZB), easeIn(j));
        if (j >= 1) this.from.delete(id);
      } else if (a.step === 'fall') this.fall(o, p.kind.plastic, k, s.yaw);
    }
    if (u.uAppear && this.shown >= 1) u.uAppear.value = there;
    o.visible = there > 0.01;
  }

  /** off the end of the belt: over the bridge into the far bin, or down into the near one */
  private fall(o: THREE.Object3D, plastic: boolean, u: number, yaw: number) {
    if (plastic) {
      const end = FLAP + 0.36;
      const on = (x: number) => TOP - Math.max(0, x - FLAP) * Math.tan(-BRIDGE);
      if (u < 0.52) {
        const x = lerp(OFF, end, (u / 0.52) ** 1.15);
        o.position.set(x, on(x), ZB);
        o.rotation.z = BRIDGE * smooth(clamp01(u / 0.2));
      } else {
        const k = (u - 0.52) / 0.48;
        o.position.set(lerp(end, FAR, easeOut(k) * 0.6 + k * 0.4), lerp(on(end), 0.05, k * k), ZB);
        o.rotation.set(0.3 * k, yaw, lerp(BRIDGE, -1.3, k));
      }
      return;
    }
    o.position.set(lerp(OFF, NEAR, u ** 0.85), TOP - (TOP - 0.05) * u * u, ZB);
    o.rotation.set(0.3 * u, yaw, -1.3 * smooth(u));
  }

  private shown = 1;
  assemble(k: number) {
    this.shown = k;
    super.assemble(k);
  }

  shadows(pen: ShadowPen) {
    pen(-0.08, ZB, 0.34, 0.24, 0, 0.6, 1);
    pen(-0.95, ZB, 0.15, 0.15, 0, 0.8);
    pen(-0.93, ZB, 0.34, 0.2, 0, 0.3, 1);
    pen(NEAR, ZB, 0.17, 0.17, 0, 0.9, 1);
    pen(FAR, ZB, 0.17, 0.17, 0, 0.9, 1);
    pen(0.02, -0.46, 0.5, 0.14, 0, 0.8, 1);
  }

  dispose() {
    this.lamp.dispose();
    super.dispose();
  }
}
