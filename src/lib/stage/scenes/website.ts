import * as THREE from 'three';
import { INK, Kit, Sculpture, type Look } from './kit';
import { createInkMaterial, type InkOpts } from '../stipple/ink';
import { createWire, edgesOf } from '../stipple/wire';
import { createSugar } from './dessert.sugar';
import { Spring } from '../../motion/spring';
import { clamp01, easeOut, inOut, lerp, win } from './motion';
import type { View } from '../camera';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * This website: the homepage's sculpture, half of it before it is drawn.
 *
 * A gate stands across it. On one side is the bare model, on the other the
 * finished drawing. The gate keeps to the visitor's pointer, or to a finger
 * that takes hold of it, and a click runs it over the whole sculpture.
 *
 * The finished half is the homepage's own model, the bare one a coarser copy
 * (build_website.py). Both end at one plane.
 */

/** how the whole of it stands on the turntable, and how large */
const TURN = -0.46;
const SIZE = 1.02;
/** how far the gate goes to either side of the middle, and where it waits (m, along the sculpture) */
const REACH = 0.79;
const HOME = 0.04;
/** the parts of the homepage's model that aren't here */
const LEFT_OUT = ['spoon', 'stand', 'dish'];
const BARE = ['cage_ramekin', 'cage_caramel', 'cage_seal', 'cage_berry', 'cage_leaves'];

const V = new THREE.Vector3();
const EYE = new THREE.Vector3();
const PLANE = new THREE.Plane();

export async function createWebsite(ctx: SceneContext): Promise<StageScene> {
  const s = new Website(ctx);
  await s.build();
  return s;
}

class Website extends Sculpture {
  private readonly bench = new THREE.Group();
  private bare!: Kit;
  /** where each half ends, and the line of light between them (planes in the camera's frame) */
  private readonly ends = { drawn: { value: new THREE.Vector4() }, bare: { value: new THREE.Vector4() } };
  private readonly glow = { value: 0.5 };
  private readonly at = new Spring(REACH, { frequency: 3.1, damping: 0.94 });
  private strip!: THREE.MeshBasicMaterial;
  private readonly wires: THREE.ShaderMaterial[] = [];
  /** a finger has it; and since when nobody has moved it (s; below nothing, it stays where it is until then) */
  private held = false;
  private rest = 9;

  view(compact: boolean): Partial<View> {
    return compact ? { top: 1.34, el: 17 } : { top: 1.4, el: 15 };
  }

  async build() {
    const { ends, glow } = this;
    const line = { beam: true, cut: true, uniforms: { uCut: ends.drawn, uBeam: ends.drawn, uBeamK: glow } } satisfies Partial<InkOpts>;
    const cream: Look = { as: 'ink', ...INK.cream, from: 0.46, to: -0.12, soft: 0.5, ao: 1, edge: 0.2, ...line };
    const over: Record<string, Partial<Look> | string> = { seal: cream, muzzle: { ...cream, tone: 0.92 }, eye_l: 'bead', eye_r: 'bead' };
    for (const look of ['china', 'berry', 'seed', 'leaf', 'bead', 'spot', 'hair']) over[`@${look}`] = line;
    const [drawn, bare] = await Promise.all([
      Kit.load(this.ctx, 'dessert', over, (k) => {
        const sugar = createSugar(new THREE.Vector2(0.2, 0.3), SIZE);
        sugar.defines.CUT = '';
        sugar.uniforms.uCut = ends.drawn;
        k.get('caramel').material = k.own(sugar);
        for (const n of LEFT_OUT) k.get(n).visible = false;
      }),
      Kit.load(this.ctx, 'website', {}, (k) => {
        const clay = { light: ['#171A18', '#FBFAF6'], dark: ['#050605', '#B9BBB6'], from: 0.7, to: 0, edge: 0, ao: 0, plain: true, beam: true, cut: true } satisfies InkOpts;
        for (const n of BARE) {
          const m = k.get(n);
          m.material = k.own(createInkMaterial(clay, { uCut: ends.bare, uBeam: ends.drawn, uBeamK: glow }));
          const wire = createWire(edgesOf(m.geometry), { width: n === 'cage_seal' || n === 'cage_leaves' ? 0.8 : 1, opacity: 0.85, near: 0.003, cut: ends.bare });
          m.add(wire);
          this.wires.push(wire.material);
        }
        this.strip = new THREE.MeshBasicMaterial({ color: '#22B563' });
        k.get('strip').material = this.strip;
      }),
    ]);
    this.use(drawn);
    this.bare = bare;
    this.art.add(this.bench);
    this.bench.rotation.y = TURN;
    const both = new THREE.Group();
    both.scale.setScalar(SIZE);
    both.add(drawn.root);
    drawn.scaled(SIZE);
    for (const n of BARE) if (n !== 'cage_leaves') both.add(bare.get(n));
    this.bench.add(both, bare.root);
    // the berry stands the way it does on the homepage (dessert.ts), and so does its coarse copy
    for (const o of [drawn.get('berry'), bare.get('cage_berry')]) o.rotation.set(-0.1, 0.4, 0.2);

    // the planes are taken at the very moment of drawing: the first thing drawn is the gate
    const gate = bare.get('gate');
    gate.renderOrder = -1;
    gate.onBeforeRender = (_r, _s, camera) => {
      const e = gate.matrixWorld.elements;
      V.set(-e[0], -e[1], -e[2]).normalize();
      PLANE.setFromNormalAndCoplanarPoint(V, EYE.setFromMatrixPosition(gate.matrixWorld)).applyMatrix4(camera.matrixWorldInverse);
      const { normal: n, constant: d } = PLANE;
      ends.drawn.value.set(n.x, n.y, n.z, d);
      ends.bare.value.set(-n.x, -n.y, -n.z, -d);
    };

    this.parts.push({
      meshes: [bare.get('handle')],
      cursor: 'ew-resize',
      liftable: true,
      grab: (hand) => {
        const from = this.along(hand.at) - this.at.value;
        this.held = true;
        this.tasks.stop('run');
        return {
          move: (h) => (this.at.target = this.reach(this.along(h.at) - from)),
          release: () => {
            this.held = false;
            this.rest = 0;
          },
        };
      },
    });
    this.parts.push({ meshes: ['ramekin', 'caramel', 'seal', 'berry', 'leaves'].map((n) => drawn.get(n)), cursor: 'pointer', click: () => this.run() });
    this.actions.push({ id: 'run', label: 'Run the gate over the sculpture', run: () => this.run() });
    this.at.snap(HOME);
    this.pose();
  }

  /** a point of the turntable's, along the way the gate goes */
  private along(p: THREE.Vector3) {
    return p.x * Math.cos(TURN) - p.z * Math.sin(TURN);
  }

  private reach(x: number) {
    return Math.max(-REACH, Math.min(REACH, x));
  }

  /** once over all of it: first none of it is drawn, then all of it is */
  private run(from = this.at.value) {
    this.ctx.say('The gate runs over the homepage’s dessert and turns the bare model into the finished drawing.');
    if (this.reduced) {
      // without the way there: all of it is drawn for a moment, then both halves can be seen again
      this.rest = -1.6;
      return this.at.snap(this.at.value < 0 ? HOME : -REACH);
    }
    const back = from < REACH - 0.05 ? 0.55 : 0;
    this.tasks.run('run', back + 2.9, (_, t) => {
      const x = t < back ? lerp(from, REACH, inOut(t / back)) : t < back + 1.5 ? lerp(REACH, -REACH, inOut(win(t, back + 0.1, back + 1.5))) : lerp(-REACH, HOME, inOut(win(t, back + 1.95, back + 2.9)));
      this.at.snap(x);
    });
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.held = false;
    this.rest = 9;
    // the first time it begins with the bare model
    if (mode === 'first') {
      this.at.snap(REACH);
      this.tasks.after('go', 0.55, () => this.run(REACH));
    } else this.at.snap(HOME);
    this.pose();
  }

  protected tick(dt: number, m: Motion) {
    if (!this.held && !this.tasks.has('run') && !this.tasks.has('go')) {
      const x = m.held || this.rest < 0 ? null : this.under();
      this.rest = x === null ? this.rest + dt : 0;
      if (x !== null) this.at.target = x;
      // left alone it goes back, without a hurry, to where both halves can be seen
      else if (this.rest > 1.4) this.at.target = HOME;
      this.at.config.frequency = this.rest > 1.4 ? 1 : 3.1;
    }
    if (this.reduced) this.at.snap(this.at.target);
    else this.at.step(dt || (this.held || !this.rest ? 1 / 60 : 0));
    this.pose();
  }

  /** where the gate would stand under the visitor's pointer; null when that is elsewhere */
  private under(): number | null {
    const p = this.ctx.pointer();
    if (!p) return null;
    const { camera } = this.ctx;
    EYE.setFromMatrixPosition(camera.matrixWorld);
    V.set(p.x, p.y, 0.5).unproject(camera).sub(EYE);
    // on the upright plane through the middle of the turntable that faces the visitor
    const n = Math.hypot(EYE.x, EYE.z) || 1;
    const k = (EYE.x * EYE.x + EYE.z * EYE.z) / n / -((V.x * EYE.x + V.z * EYE.z) / n);
    if (!(k > 0)) return null;
    V.multiplyScalar(k).add(EYE);
    if (V.y < 0.1 || V.y > 1.36 || Math.abs(V.x) > 1.02) return null;
    // it moves across the window with the pointer, also when the sculpture has been turned
    const across = Math.cos(TURN + this.motion.yaw);
    if (Math.abs(across) < 0.3) return null;
    return this.reach(V.x / across);
  }

  private pose() {
    const x = this.at.value;
    for (const n of ['gate', 'strip', 'handle']) this.bare.get(n).position.x = x;
    const fast = clamp01(Math.abs(this.at.velocity) * 0.9 + (this.tasks.has('run') ? 0.7 : 0));
    this.glow.value = 0.45 + 0.55 * easeOut(fast);
    this.strip.color.setRGB(0.04 + 0.1 * fast, 0.42 + 0.3 * fast, 0.13 + 0.13 * fast);
  }

  assemble(k: number) {
    super.assemble(k);
    this.bare.assemble(k);
    for (const w of this.wires) w.uniforms.uAppear.value = k;
  }

  shadows(pen: ShadowPen) {
    const c = Math.cos(TURN);
    const s = Math.sin(TURN);
    const r = 0.64 * SIZE;
    pen(0, 0, r, r, 0, 0.95);
    pen(0, 0, r * 1.12, r * 1.12, 0, 0.3);
    // the gate's feet
    const x = this.at.value;
    pen(x * c, -x * s, 0.045, 0.82, TURN, 0.6, 1);
  }

  dispose() {
    this.bare.dispose();
    for (const w of this.wires) w.dispose();
    this.strip.dispose();
    super.dispose();
  }
}
