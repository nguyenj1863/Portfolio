import * as THREE from 'three';
import { Kit, Sculpture, toward } from './kit';
import { createInkMaterial } from '../stipple/ink';
import { createDraft } from '../stipple/draft';
import { createWire, edgesOf } from '../stipple/wire';
import { createSugar } from './dessert.sugar';
import { FEELS, Seal, createMouth } from './seal';
import { SHARED } from '../shared';
import { TECH_ACTIVE } from '../palette';
import { ASKED, LOOKED, PASS, Passage, STAGES, after, type Stage } from './website.stages';
import type { EnterMode, Motion, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Behind the Site: the homepage's sculpture in the four stages of its making.
 *
 * It is the homepage's own model four times over, in one place: as a line
 * drawing, as the lines of its mesh, as something lit and shaded, and as it is
 * on the homepage, alive. A slim frame runs over it and turns one into the
 * next. The visitor can take the frame and hold two stages side by side.
 *
 * Every surface ends at the plane the frame stands in (`ends`); a surface that
 * isn't seen at the moment isn't drawn at all.
 */

/** how the whole of it stands on the turntable, and how large */
const TURN = 0.3;
const SIZE = 1.1;
/** how far the frame goes to either side of the middle (m; build_website.py) */
const REACH = 0.79;

/** the parts of the homepage's model that every stage has */
const BODY = ['ramekin', 'caramel', 'seal', 'muzzle', 'eye_l', 'eye_r', 'nose', 'freckles', 'spots', 'whiskers', 'mouth', 'helm', 'helm_dark', 'helm_lamp', 'berry', 'seeds', 'leaves'];

const V = new THREE.Vector3();
const EYE = new THREE.Vector3();
const PLANE = new THREE.Plane();
/** nothing is cut away: every point is on the right side of it */
const NOWHERE = new THREE.Vector4(0, 0, 0, -1);

/** the line of light where the frame meets the sculpture */
const BEAM = '#1E9A57';
/** the drawing: white on black, and how densely each part is hatched */
const PEN = { black: '#101210', line: '#E8E6DD' };
const STROKES: Record<string, number> = { ramekin: 0.8, caramel: 0.4, seal: 1, muzzle: 0.7, helm: 0.85, helm_dark: 0.45, berry: 0.42, leaves: 0.6 };
/** the shading: what each part is in the light, and its shadows, before anything has a colour */
const GREYS: Record<string, [string, string]> = {
  eye_l: ['#3A3D3B', '#0D0F0E'],
  eye_r: ['#3A3D3B', '#0D0F0E'],
  nose: ['#3A3D3B', '#0D0F0E'],
  freckles: ['#3A3D3B', '#0D0F0E'],
  whiskers: ['#6A6E6B', '#2A2D2B'],
  spots: ['#8D918E', '#4A4E4B'],
  caramel: ['#A9ADA9', '#232624'],
  helm: ['#C9CDC9', '#1E211F'],
  helm_dark: ['#7C817D', '#151816'],
  berry: ['#B4B8B4', '#232624'],
  seeds: ['#E6E8E4', '#5B5F5C'],
  leaves: ['#8E938F', '#232624'],
};

const SAYS: Record<Stage, string> = {
  drawing: 'The dessert from the homepage as a line drawing.',
  wireframe: 'The dessert as a wireframe: the lines of its mesh.',
  shading: 'The dessert lit and shaded with dots, without its colours. The light follows the pointer.',
  finished: 'The finished dessert. The seal is awake.',
};

/**
 * Where the lines of the mesh run, part by part. They are the model's own (build_dessert.py): every fourth line of
 * the cream and of the ramekin, every fifth ring of the sugar, every seventh of the strawberry's. All of them would
 * be a grey at this size.
 */
const GRID: Record<string, string> = {
  // the cream was found along rays through the squares of a cube, 58 to a side
  seal: /* glsl */ `
void gridOf(vec3 p, out vec2 g, out vec2 w) {
  vec3 d = p - vec3(0.0, 0.19, 0.0);
  vec3 dx = dFdx(d), dy = dFdy(d), a = abs(d);
  vec2 X = vec2(dx.x, dy.x), Y = vec2(dx.y, dy.y), Z = vec2(dx.z, dy.z);
  vec2 q, r;
  if (a.x > a.y && a.x > a.z) { q = vec2(d.z / d.x, d.y / a.x); r = vec2(turn(d.z, d.x, Z, X).y, turn(d.y, d.x, Y, X).y); }
  else if (a.y > a.z) { q = vec2(d.x / a.y, d.z / a.y); r = vec2(turn(d.x, d.y, X, Y).y, turn(d.z, d.y, Z, Y).y); }
  else { q = vec2(d.x / d.z, d.y / a.z); r = vec2(turn(d.x, d.z, X, Z).y, turn(d.y, d.z, Y, Z).y); }
  g = atan(q) * 9.2310;
  w = r * 9.2310;
}`,
  // 192 sides; the rings go up the wall and over the rim
  ramekin: /* glsl */ `
void gridOf(vec3 p, out vec2 g, out vec2 w) {
  vec2 a = turn(p.z, p.x, vec2(dFdx(p.z), dFdy(p.z)), vec2(dFdx(p.x), dFdy(p.x))) * 7.6394373;
  float r = length(p.xz);
  vec2 up = along(p.y), out_ = along(r);
  vec2 b = p.y > 0.59 || (p.y > 0.46 && r < 0.62) ? out_ / 0.032 - vec2(0.5, 0.0) : p.y < 0.46 ? up / 0.0767 : vec2(6.0 + (p.y - 0.46) / 0.0467, up.y / 0.0467);
  g = vec2(a.x, b.x);
  w = vec2(a.y, b.y);
}`,
  caramel: /* glsl */ `
void gridOf(vec3 p, out vec2 g, out vec2 w) {
  float r = length(p.xz);
  vec2 a = turn(p.z, p.x, vec2(dFdx(p.z), dFdy(p.z)), vec2(dFdx(p.x), dFdy(p.x))) * (r > 0.3 ? 6.3661977 : 3.1830989);
  vec2 b = along(pow(r / 0.592, 1.087) * 9.2);
  g = vec2(a.x, b.x);
  w = vec2(a.y, b.y);
}`,
  berry: /* glsl */ `
void gridOf(vec3 p, out vec2 g, out vec2 w) {
  vec2 a = turn(p.z, p.x, vec2(dFdx(p.z), dFdy(p.z)), vec2(dFdx(p.x), dFdy(p.x))) * 3.3422538, b = along(p.y / 0.0336);
  g = vec2(a.x, b.x);
  w = vec2(a.y, b.y);
}`,
  // small round things show how they are turned: rays and rings
  eye: /* glsl */ `
void gridOf(vec3 p, out vec2 g, out vec2 w) {
  vec2 a = turn(p.y, p.x, vec2(dFdx(p.y), dFdy(p.y)), vec2(dFdx(p.x), dFdy(p.x))) * 1.9098593, b = along(length(p.xy) / 0.0118);
  g = vec2(a.x, b.x + 0.5);
  w = vec2(a.y, b.y);
}`,
  muzzle: /* glsl */ `
void gridOf(vec3 p, out vec2 g, out vec2 w) {
  vec2 q = vec2(abs(p.x - 0.003) - 0.037, p.y - 0.22);
  vec2 a = turn(q.y, q.x, vec2(dFdx(q.y), dFdy(q.y)), vec2(dFdx(q.x), dFdy(q.x))) * 1.9098593, b = along(length(q / vec2(1.0, 0.72)) / 0.0125);
  g = vec2(a.x, b.x + 0.5);
  w = vec2(a.y, b.y);
}`,
};

/** the eyes in the drawing: a ring, and the glint on what is wet */
const EYE_LINE = /* glsl */ `
uniform vec3 uHalf;
void detail(vec3 at, inout float line) {
  vec2 q = at.xy / uHalf.xy;
  float r = length(q);
  float aa = fwidth(r);
  line = smoothstep(0.86 - aa, 0.86 + aa, r);
  float g = length((q - vec2(-0.26, 0.2)) * vec2(1.0, 0.9));
  line = max(line, 1.0 - smoothstep(0.17 - aa, 0.17 + aa, g));
}
`;

export async function createWebsite(ctx: SceneContext): Promise<StageScene> {
  const s = new Website(ctx);
  await s.build();
  return s;
}

/** one stage: what is seen of it, and where it ends */
interface Layer {
  group: THREE.Group;
  cut: THREE.Vector4;
}

class Website extends Sculpture {
  /** (the frame, with its knob) */
  readonly tall = 1.42;
  private readonly bench = new THREE.Group();
  private frame!: Kit;
  private seal!: Seal;
  private readonly layers = {} as Record<Stage, Layer>;
  private readonly plane = new THREE.Vector4();
  private readonly glow = { value: 0 };
  private readonly made: THREE.ShaderMaterial[] = [];
  private strip!: THREE.MeshBasicMaterial;
  /** the light on the third stage is its own: it goes round, or keeps to the pointer */
  private readonly sun = { value: new THREE.Vector3().copy(SHARED.uSunV.value) };
  private readonly pass = new Passage();
  private held = false;
  private near = false;
  /** the visitor has had a hand in it: it stays the way they left it */
  private theirs = false;
  private told: Stage | null = null;

  get chosen(): string {
    return this.pass.aim;
  }

  async build() {
    for (const s of STAGES) this.layers[s] = { group: new THREE.Group(), cut: new THREE.Vector4().copy(NOWHERE) };
    const { layers } = this;
    const [kit, frame] = await Promise.all([
      Kit.load(this.ctx, 'dessert', {}, (k) => {
        // (as it stands on the homepage: on its tip, leaning a little)
        k.get('berry').position.set(-0.482, 0.556, -0.161);
        k.get('berry').rotation.set(0, 0.4, 0.2);
        k.get('berry').scale.setScalar(0.88);
        for (const s of ['drawing', 'wireframe', 'shading'] as const) this.copy(k, s);
        const sugar = createSugar(new THREE.Vector2(0.2, 0.3), SIZE);
        k.get('caramel').material = k.own(sugar);
        this.seal = new Seal(k, SIZE);
        for (const n of ['stand', 'dish', 'bitten', 'flesh']) k.get(n).visible = false;
      }),
      Kit.load(this.ctx, 'website', {}, (k) => {
        this.strip = new THREE.MeshBasicMaterial({ color: TECH_ACTIVE });
        k.get('strip').material = this.strip;
      }),
    ]);
    this.use(kit);
    this.frame = frame;
    this.art.add(this.bench);
    this.bench.rotation.y = TURN;
    const all = new THREE.Group();
    all.scale.setScalar(SIZE);
    layers.finished.group.add(kit.root);
    kit.scaled(SIZE);
    for (const s of STAGES) all.add(layers[s].group);
    this.bench.add(all, frame.root);
    this.finish(kit);
    for (const s of STAGES) if (s !== 'finished') this.ctx.prepare(layers[s].group);

    // the planes are taken at the very moment of drawing: the first thing drawn is the frame
    const it = frame.get('frame');
    it.renderOrder = -1;
    it.onBeforeRender = (_r, _s, camera) => {
      const e = it.matrixWorld.elements;
      V.set(e[0], e[1], e[2]).normalize();
      PLANE.setFromNormalAndCoplanarPoint(V, EYE.setFromMatrixPosition(it.matrixWorld)).applyMatrix4(camera.matrixWorldInverse);
      const { normal: n, constant: d } = PLANE;
      this.plane.set(n.x, n.y, n.z, d);
      const { left, right, x } = this.pass;
      if (left === right || x >= 1 || x <= -1) for (const s of STAGES) layers[s].cut.copy(NOWHERE);
      else {
        layers[left].cut.set(n.x, n.y, n.z, d);
        layers[right].cut.set(-n.x, -n.y, -n.z, -d);
      }
    };

    this.parts.push({
      meshes: [frame.get('handle')],
      cursor: 'ew-resize',
      liftable: true,
      hover: (on) => (this.near = on),
      click: () => this.onward(),
      grab: (hand) => {
        const from = this.along(hand.at) / REACH - this.pass.x;
        this.tasks.clear();
        this.pass.hold();
        this.held = this.theirs = true;
        return {
          move: (h) => {
            this.pass.drag(this.along(h.at) / REACH - from);
            this.tell();
          },
          release: () => {
            this.held = false;
            this.pass.drop();
            this.tell();
          },
        };
      },
    });
    this.parts.push({ meshes: ['ramekin', 'caramel', 'seal', 'helm', 'berry', 'leaves'].map((n) => kit.get(n)), cursor: 'pointer', rings: true, click: () => (this.pass.done && this.pass.whole === 'finished' ? this.greet() : this.onward()) });
    this.actions.push({ id: 'story', label: 'Show how it was made, from the drawing to the finished sculpture', run: () => this.story() });
    // until somebody stops here it is the drawing: that is where its story begins
    this.pass.set('drawing', -1);
    this.pose();
  }

  // --- the four of them -------------------------------------------------------

  /** the whole model once more, as it is before it is finished */
  private copy(k: Kit, stage: 'drawing' | 'wireframe' | 'shading') {
    const { group, cut } = this.layers[stage];
    k.root.updateMatrixWorld(true);
    const ends = { uCut: { value: cut }, uBeam: { value: this.plane }, uBeamK: this.glow };
    for (const n of BODY) {
      const from = k.get(n);
      const mat = this.look(stage, n, from, ends);
      if (!mat) continue;
      this.made.push(mat);
      const m = new THREE.Mesh(from.geometry, mat);
      m.name = `${stage}:${n}`;
      m.applyMatrix4(from.matrixWorld);
      if (n === 'mouth') m.renderOrder = 1;
      group.add(m);
      // the helmet's plates and the leaves show the edges they were built with
      if (stage === 'wireframe' && ['helm', 'helm_dark', 'leaves'].includes(n)) {
        const wire = createWire(edgesOf(from.geometry, 'quads'), { width: 0.6, opacity: n === 'helm_dark' ? 0.26 : 0.4, near: 0.0025, cut: ends.uCut });
        this.made.push(wire.material);
        m.add(wire);
      }
    }
  }

  /** what a part is drawn with in a stage; null: it isn't there yet */
  private look(stage: 'drawing' | 'wireframe' | 'shading', n: string, from: THREE.Mesh, ends: Record<string, THREE.IUniform>): THREE.ShaderMaterial | null {
    const baked = !!from.geometry.getAttribute('color');
    const eye = n.startsWith('eye');
    if (n === 'mouth') {
      if (stage === 'wireframe') return null;
      const at = from.userData.at as [number, number, number];
      const m = createMouth(new THREE.Vector3(...at), { value: new THREE.Vector4(0, 0, 0, 0) }, SIZE, new THREE.Color(stage === 'drawing' ? PEN.line : '#1A1D1B'));
      m.uniforms.uSmile.value = FEELS.happy.smile;
      m.defines = { CUT: '' };
      m.uniforms.uCut = ends.uCut;
      return m;
    }
    if (stage === 'drawing') {
      // the smallest things are a dab of the pen
      const dab = ['nose', 'freckles', 'spots', 'whiskers', 'seeds'].includes(n);
      return createDraft('pen', {
        paper: dab ? [PEN.line, PEN.black] : [PEN.black, PEN.line],
        line: [PEN.line, PEN.black],
        strokes: STROKES[n] ?? 0,
        crease: ['seal', 'muzzle', 'caramel', 'berry'].includes(n) ? 0 : 1,
        detail: eye ? EYE_LINE : undefined,
        baked,
        uniforms: { ...ends, ...(eye ? { uHalf: { value: new THREE.Vector3(...(from.userData.half as [number, number, number])) } } : {}) },
      });
    }
    if (stage === 'wireframe') {
      if (n === 'seeds') return null;
      const thin = ['freckles', 'spots', 'whiskers'].includes(n);
      return createDraft('mesh', { paper: thin ? ['#C9CDC9', '#2A2E2B'] : ['#2B2F2C', '#E4E5E0'], line: ['#E6E8E3', '#1B1E1C'], grid: GRID[eye || n === 'nose' ? 'eye' : n], opacity: n === 'seal' ? 0.6 : 0.68, baked, uniforms: ends });
    }
    const [light, dark] = GREYS[n] ?? ['#F0F0EB', '#232624'];
    const wet = eye || n === 'nose';
    return createInkMaterial({ light: [light, light], dark: [dark, dark], from: 0.86, to: -0.04, soft: 0.36, pale: 0.34, ao: 0.9, edge: 0.3, gloss: wet ? 0.9 : 0, baked, cut: true, beam: true }, { ...ends, uSunV: this.sun, uBeamColor: { value: new THREE.Color(BEAM) } });
  }

  /** the finished one ends at the frame as well */
  private finish(kit: Kit) {
    const { cut } = this.layers.finished;
    const own = { uCut: { value: cut }, uBeam: { value: this.plane }, uBeamK: this.glow, uBeamColor: { value: new THREE.Color(BEAM) } };
    kit.root.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (!mat?.isShaderMaterial) return;
      Object.assign(mat.uniforms, own);
      if (mat.name === 'stage:lamp') mat.fragmentShader = mat.fragmentShader.replace('void main() {', 'uniform vec4 uCut;\nvoid main() {\n  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;');
      mat.defines = { ...mat.defines, CUT: '', ...(mat.name === 'stage:ink' ? { BEAM: '' } : {}) };
      mat.needsUpdate = true;
    });
  }

  // --- what happens ------------------------------------------------------------

  choose(id: string) {
    if (!(STAGES as readonly string[]).includes(id)) return;
    this.tasks.clear();
    this.theirs = true;
    this.toward(id as Stage);
  }

  private onward() {
    this.tasks.clear();
    this.theirs = true;
    this.toward(after(this.pass.aim));
  }

  private toward(s: Stage, pass = ASKED) {
    if (this.reduced) this.pass.set(s);
    else this.pass.go(s, pass);
    this.ctx.say(SAYS[s]);
    this.tell();
  }

  /** from the first to the last */
  private story() {
    this.tasks.clear();
    if (this.reduced) return this.toward('finished');
    this.pass.set('drawing', -1);
    this.tell();
    const on = (s: Stage) => {
      if (s === 'finished') return;
      this.tasks.after('on', LOOKED[s], () => {
        this.toward(after(s), PASS);
        this.tasks.run('until', 60, () => {
          if (!this.pass.done) return;
          this.tasks.stop('until');
          on(this.pass.whole);
        });
      });
    };
    on('drawing');
  }

  /** the page shows which one it is */
  private tell() {
    if (this.told === this.pass.aim) return;
    this.told = this.pass.aim;
    this.ctx.changed();
  }

  private greet() {
    this.seal.feel('proud');
    this.seal.tall.velocity += 0.5;
    this.tasks.after('happy', 1.7, () => this.seal.feel('happy'));
  }

  /** a point of the turntable's, along the way the frame goes */
  private along(p: THREE.Vector3) {
    return p.x * Math.cos(TURN) - p.z * Math.sin(TURN);
  }

  protected begin(mode: EnterMode) {
    this.tasks.clear();
    this.held = false;
    this.seal.rest('happy');
    if (mode === 'first') this.story();
    // without the way from one to the next: two of them side by side, until somebody asks for another
    else if (mode === 'still' && !this.theirs) this.pass.compare('wireframe', 'finished', -0.03);
    // (it may have been on its way when they left)
    else if (!this.theirs) this.pass.set('finished', 1);
    else if (this.pass.moving) this.pass.set(this.pass.aim);
    this.tell();
    this.pose();
  }

  leave() {
    super.leave();
    this.tasks.clear();
    this.held = this.near = false;
  }

  protected tick(dt: number, m: Motion) {
    const { pass, seal } = this;
    pass.step(dt);
    if (this.told !== pass.aim) this.tell();
    const live = this.here && !this.reduced && pass.done && pass.whole === 'finished';
    const p = live && !m.held ? this.ctx.pointer() : null;
    // awake, it watches the pointer
    seal.turn.target = p ? THREE.MathUtils.clamp(p.x * 0.75 - TURN * 0.5, -0.5, 0.5) : 0;
    seal.nod.target = p ? THREE.MathUtils.clamp(-(p.y - 0.12) * 0.32, -0.16, 0.2) : 0;
    seal.gaze.x = p ? THREE.MathUtils.clamp(p.x * 1.6, -1, 1) : 0;
    seal.gaze.y = p ? THREE.MathUtils.clamp((p.y - 0.12) * 1.6, -1, 1) : 0;
    seal.lid(dt, this.t, live);
    seal.step(dt, live ? this.t : 0);
    if (seal.lamp) seal.lamp.uniforms.uOn.value = toward(seal.lamp.uniforms.uOn.value as number, live ? 1 : 0, 6, dt);
    this.light(dt);
    this.pose();
  }

  /** the third stage: its light goes round slowly, or keeps to the pointer */
  private light(dt: number) {
    const { pass, sun } = this;
    if (pass.left !== 'shading' && pass.right !== 'shading') return;
    const p = this.ctx.pointer();
    if (p) V.set(p.x * 1.5, 0.25 + p.y * 1.1, 0.6);
    else if (this.reduced) V.copy(SHARED.uSunV.value);
    else V.set(-0.95 * Math.cos(this.t * 0.9), 0.62, 0.55 + 0.2 * Math.sin(this.t * 0.9));
    V.normalize();
    sun.value.lerp(V, 1 - Math.exp(-7 * dt)).normalize();
  }

  private pose() {
    const { pass, layers, frame } = this;
    for (const s of STAGES) layers[s].group.visible = pass.done ? s === pass.whole : s === pass.left || s === pass.right;
    for (const n of ['frame', 'strip', 'feet', 'handle']) frame.get(n).position.x = pass.x * REACH;
    this.glow.value = pass.done ? 0 : 0.55 + 0.45 * pass.pace;
    this.strip.color.set(TECH_ACTIVE).multiplyScalar(0.8 + 0.9 * (this.near || this.held ? 1 : this.glow.value));
  }

  assemble(k: number) {
    super.assemble(k);
    this.frame.assemble(k);
    for (const m of this.made) m.uniforms.uAppear.value = k;
    this.strip.visible = k > 0.5;
  }

  shadows(pen: ShadowPen) {
    const c = Math.cos(TURN), s = Math.sin(TURN);
    const r = 0.62 * SIZE;
    pen(0, 0, r, r, 0, 0.95);
    pen(0, 0, r * 1.12, r * 1.12, 0, 0.3);
    // the rails, and the feet on them
    const x = this.pass.x * REACH;
    for (const z of [-0.781, 0.781]) {
      pen(z * s, z * c, 0.86, 0.022, TURN, 0.5, 1);
      pen(x * c + z * s, -x * s + z * c, 0.075, 0.036, TURN, 0.7, 1);
    }
  }

  dispose() {
    this.frame.dispose();
    for (const m of this.made) m.dispose();
    this.strip.dispose();
    super.dispose();
  }
}
