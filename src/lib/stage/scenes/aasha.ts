import * as THREE from 'three';
import { Kit, Sculpture, type Look } from './kit';
import { TECH_ACTIVE } from '../palette';
import { REST, STILL, T, along, answer, back, front, light, measure, message, reply } from './aasha.message';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * Aasha: a phone, and out of its glass stands the country between a home and
 * a clinic, as an architect would build it: sheet upon sheet of white card,
 * with a river, one road the long way round, and a line of posts straight
 * across.
 *
 * There is nothing to press. Somebody at home writes a message; it crosses the
 * land as a green thread, a light goes on in the clinic, and an answer comes
 * back (aasha.message.ts).
 */

/** how thick the thread is (m) */
const THREAD = 0.0044;

/** the thread is there from one place to another (what is beyond them is drawn in), and the answer is a knot that runs along it */
const DRAWN = /* glsl */ `
uniform vec2 uReach;
uniform vec3 uFront;
uniform vec3 uBack;
uniform vec2 uKnot;
void deform(inout vec3 p, inout vec3 n) {
  float d = (uv.x - uKnot.x) / 0.0125;
  p += n * uKnot.y * exp(-d * d);
  if (uv.x > uReach.y) p = uFront;
  else if (uv.x < uReach.x) p = uBack;
}
`;

/** black glass: the room is in it as one soft window that moves as the phone is turned */
const GLASS = /* glsl */ `
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec3 v = normalize(-vPv);
  vec3 n = normalize(vNv);
  vec3 r = reflect(-v, n);
  float slant = r.x + 0.35 * r.y;
  float pane = smoothstep(-0.34, 0.06, slant) * smoothstep(0.075, 0.06, slant) + 0.55 * smoothstep(0.1, 0.115, slant) * smoothstep(0.2, 0.185, slant);
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  hi += vec3(0.95, 1.0, 0.97) * (pane * 0.011 + edge * 0.05);
  lo = hi;
}
`;

/**
 * And the shore: the same land upside down under the glass, seen only where the glass is. Whatever is brightest
 * counts, so it doesn't matter what is drawn first.
 */
function mirrored(land: THREE.Mesh) {
  const m = new THREE.Mesh(
    land.geometry,
    new THREE.ShaderMaterial({
      name: 'stage:mirror',
      uniforms: { uAppear: { value: 1 } },
      vertexShader: /* glsl */ `
varying float vDeep;
varying vec3 vN;
void main() {
  vDeep = position.y;
  vN = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, -position.y, position.z, 1.0);
}
`,
      fragmentShader: /* glsl */ `
uniform float uAppear;
varying float vDeep;
varying vec3 vN;
void main() {
  float wall = 1.0 - smoothstep(0.3, 0.8, abs(normalize(vN).y));
  float k = 0.17 * exp(-max(vDeep, 0.0) * 17.0) * mix(0.35, 1.0, wall) * uAppear;
  gl_FragColor = vec4(vec3(0.93, 1.0, 0.96) * k, 1.0);
  #include <colorspace_fragment>
}
`,
      side: THREE.DoubleSide,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    }),
  );
  m.name = 'mirror';
  m.renderOrder = -1;
  return m;
}

const PANE = /* glsl */ `
uniform float uLit;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  vec3 on = vec3(1.0, 0.83, 0.55);
  hi = mix(hi, on, uLit);
  lo = mix(lo, on, uLit);
}
`;


export async function createAasha(ctx: SceneContext): Promise<StageScene> {
  const s = new Aasha(ctx);
  await s.build();
  return s;
}

/** the way of the thread */
class Way extends THREE.Curve<THREE.Vector3> {
  constructor(readonly points: readonly number[], readonly lengths = measure(points)) {
    super();
  }
  getPoint(u: number, out = new THREE.Vector3()) {
    return along(this.points, this.lengths, u, out) as THREE.Vector3;
  }
  getPointAt(u: number, out?: THREE.Vector3) {
    return this.getPoint(u, out);
  }
}

class Aasha extends Sculpture {
  readonly scale = 1.1;
  readonly tall = 1.28;
  private way!: Way;
  private readonly lit = { value: 0 };
  private readonly reach = { value: new THREE.Vector2(0, 0) };
  private readonly ends = { front: { value: new THREE.Vector3() }, back: { value: new THREE.Vector3() } };
  private head!: THREE.Mesh;
  /** where the answer is on it, and how thick (m) */
  private readonly knot = { value: new THREE.Vector2(0, 0) };
  /** the time since somebody began to write (s) */
  private at = -1;

  async build() {
    const card: Look = { as: 'ink', tone: 1, light: ['#F1F1EC', '#FFFFFD'], dark: ['#3A403D', '#535A56'], from: 0.7, to: -0.2, soft: 0.8, pale: 0.6, ao: 0.95, gloss: 0, edge: 0.1, scale: 1.9 };
    const near = (o: Partial<Look> = {}): Look => ({ ...card, plain: true, ao: 0.32, ...o }) as Look;
    const graphite: Look = { as: 'ink', tone: 1, light: ['#565C58', '#5F6561'], dark: ['#121513', '#1A1E1C'], from: 0.8, to: -0.1, soft: 0.9, pale: 0.6, plain: true, ao: 0.6, gloss: 0, edge: 0.1 };
    const titan: Look = { as: 'ink', tone: 1, light: ['#D3D7D4', '#E2E5E2'], dark: ['#3A403C', '#737A75'], metal: 0.55, from: 0.7, to: -0.3, soft: 0.95, pale: 0.6, gloss: 0.4, edge: 0.2, plain: true, ao: 0.3 };
    const black: Look = { as: 'ink', tone: 1, light: ['#0D0F0E', '#101211'], dark: ['#070807', '#090A09'], plain: true, ao: 0.2, edge: 0, gloss: 0.5 };
    const pane = (lit: { value: number }): Look => ({ as: 'ink', light: ['#474D49', '#4A504C'], dark: ['#1A1D1B', '#202422'], plain: true, ao: 0, edge: 0, paint: PANE, uniforms: { uLit: lit } });
    const green: Look = { as: 'ink', tone: 1, light: ['#1D8C58', '#178250'], dark: ['#0B3A25', '#0C4029'], from: 0.62, to: -0.3, soft: 0.9, pale: 0.5, ao: 0.4, gloss: 0.3, edge: 0.1, scale: 1.75 };
    const kit = await Kit.load(this.ctx, 'aasha', {
      land: near({ ao: 0.9 } as Partial<Look>),
      road: graphite,
      houses: near(),
      clinic: near(),
      bridge: near(),
      dark: graphite,
      clinic_dark: graphite,
      posts: graphite,
      trees: { ...graphite, plain: false, light: ['#4F5551', '#525854'], dark: ['#101211', '#171A18'], from: 0.95, to: 0, soft: 0.8 } as Look,
      panes_home: pane({ value: 0 }),
      panes_clinic: pane(this.lit),
      bubble: green,
      bubble_lines: { as: 'ink', light: ['#F6F6F2', '#F6F6F2'], dark: ['#F6F6F2', '#F6F6F2'], plain: true, ao: 0, edge: 0 },
      reply: near({ ao: 0.2 } as Partial<Look>),
      reply_lines: graphite,
      frame: titan,
      buttons: titan,
      lens: { ...black, light: ['#2B302D', '#2B302D'], gloss: 0.3 } as Look,
      cameras: titan,
      stand: titan,
      face: { ...black, gloss: 0 } as Look,
      island: { ...black, light: ['#040504', '#050606'], gloss: 0.7 } as Look,
      optics: black,
      inlay: graphite,
      mount: graphite,
      back: near(),
      plateau: near(),
      display: { ...black, light: ['#080908', '#090A09'], paint: GLASS, gloss: 0 } as Look,
      chart: { ...graphite, light: ['#646C67', '#646C67'], dark: ['#646C67', '#646C67'], ao: 0, edge: 0 } as Look,
    });
    this.use(kit);
    this.way = new Way(kit.get('line').userData.way as number[]);
    const phone = kit.get('phone');
    const thread = new THREE.Mesh(new THREE.TubeGeometry(this.way, 460, THREAD, 8));
    thread.name = 'thread';
    thread.frustumCulled = false;
    kit.dress(thread, { ...green, deform: DRAWN, uniforms: { uReach: this.reach, uFront: this.ends.front, uBack: this.ends.back, uKnot: this.knot } } as Look);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14));
    kit.dress(this.head, green);
    const mirror = mirrored(kit.get('land'));
    kit.own(mirror.material as THREE.ShaderMaterial);
    kit.get('display').renderOrder = -2;
    for (const m of [thread, this.head, mirror]) phone.add(m);
    this.ctx.prepare(phone);
    this.pose();
  }

  protected begin(mode: EnterMode) {
    if (mode === 'still') this.at = STILL;
    else this.at = mode === 'first' ? -0.1 : -0.7;
    this.pose();
  }

  protected tick(dt: number) {
    if (this.here && !this.reduced) {
      this.at += dt;
      if (this.at > T.quiet + REST) this.at = 0;
    }
    this.pose();
  }

  private pose() {
    const { kit, at } = this;
    const t = this.reduced ? STILL : at;
    for (const [name, k] of [['bubble', message(t)], ['reply', answer(t)]] as const) {
      const m = kit.get(name);
      m.visible = k > 0.01;
      m.scale.setScalar(Math.max(0.001, k));
    }
    const [a, b] = [back(t), front(t)];
    this.reach.value.set(a, b);
    this.way.getPoint(a, this.ends.back.value);
    this.way.getPoint(b, this.ends.front.value);
    // its front is a drop that is taken up where it arrives
    const going = b > 0 && b < 1 ? Math.min(1, b * 14, (1 - b) * 14) : 0;
    this.head.visible = going > 0.01;
    this.head.position.copy(this.ends.front.value);
    this.head.scale.setScalar(Math.max(1e-4, 0.0105 * going));
    const r = reply(t);
    this.knot.value.set(r ?? 0, r === null ? 0 : 0.0095 * Math.min(1, r * 14, (1 - r) * 14));
    this.lit.value = light(t);
  }

  shadows(pen: ShadowPen) {
    pen(0.02, -0.1, 0.3, 0.26, 0, 0.8, 0);
    pen(0, 0.05, 0.86, 0.42, (17 * Math.PI) / 180, 0.34, 0.4);
  }

  dispose() {
    this.head.geometry.dispose();
    super.dispose();
  }
}
