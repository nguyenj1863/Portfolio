import * as THREE from 'three';
import { Kit, Sculpture, type Look } from './kit';
import { TECH_ACTIVE } from '../palette';
import { backOut, lerp, smooth, win } from './motion';
import { SAID, STILL, T, THINGS, along, mark, pose, pull, round, type Pose, type Thing } from './guelph.mend';
import type { EnterMode, SceneContext, ShadowPen, StageScene } from './types';

/**
 * University of Guelph: a desktop computer with a hole in its screen. What
 * doesn't work hangs in the air beside it; one after the other goes in at the
 * front and comes out at the back put right (guelph.mend.ts).
 *
 * The hole is deeper than the computer is thick. Its funnel really is there,
 * far out at the back, but it is only drawn where somebody looks at it through
 * the opening, and what goes in or comes out is only drawn where it can be
 * seen from. So there is nothing behind the computer that shouldn't be.
 */

/** the dots on steel lie this much closer than on larger things (like `silver` everywhere) */
const FINE = 1.75;

/**
 * The two openings, for everything here: `uWay` says which side of them a thing belongs to
 * (0: it is outside, 1: on its way in, or in there, 2: on its way out), `uPanel` leads from the camera to the
 * panel's own frame, and `uShown` is how much of it is there.
 */
const GATE = /* glsl */ `
uniform mat4 uPanel;
uniform vec3 uHoles;
uniform float uWay;
uniform float uShown;
/** and says how far in there a place is (m; 0: it is outside) */
float gate() {
  if (uShown < 1.0 && grainOf(vRest) > uShown * 1.02 - 0.01) discard;
  vec3 p = (uPanel * vec4(vPv, 1.0)).xyz;
  vec3 e = uPanel[3].xyz;
  bool front = e.z > -0.5 * uHoles.z;
  float plane = front ? 0.0 : -uHoles.z;
  // is it beyond the opening somebody looks at, and seen through it?
  bool beyond = front ? p.z < -0.0004 : p.z > plane + 0.0004;
  float k = (plane - e.z) / (p.z - e.z);
  bool through = beyond && k > 0.0 && length(mix(e.xy, p.xy, k)) < (front ? uHoles.x : uHoles.y);
  if (uWay < 0.5) {
    if (through) discard;
  } else if (uWay < 1.5) {
    if (front ? beyond && !through : p.z < -0.0004 || through) discard;
  } else {
    if (front ? p.z > -uHoles.z + 0.0004 || through : beyond && !through) discard;
  }
  return uWay < 0.5 ? 0.0 : uWay < 1.5 ? max(0.0, -p.z) : max(0.0, p.z + uHoles.z);
}
`;

/** whatever goes in there falls into the dark, and comes out of it */
const PLAIN = /* glsl */ `
${GATE}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float dark = smoothstep(0.03, 0.4, gate());
  hi *= 1.0 - 0.97 * dark;
  lo *= 1.0 - 0.97 * dark;
  gloss *= 1.0 - dark;
}
`;

/** the funnel, turned on a lathe: light stands in its first rings as two fans. The further in, the more ink, until there is nothing else */
const WELL = /* glsl */ `
${GATE}
uniform float uFrom;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  gate();
  float deep = clamp((abs(at.z) / ${FINE.toFixed(2)} - uFrom) / 0.4, 0.0, 1.0);
  covered = pow(1.0 - deep, 2.2);
  lo = mix(lo, vec3(0.0035), smoothstep(0.1, 0.7, deep));
  vec3 groove = normalize(vec3(-at.y, at.x, 0.0)) * mat3(uPanel);
  vec3 v = normalize(-vPv);
  float a = dot(groove, normalize(normalize(uSunV) + v));
  float b = dot(groove, normalize(normalize(uFillV) + v));
  float fan = pow(max(0.0, 1.0 - a * a), 9.0) + 0.4 * pow(max(0.0, 1.0 - b * b), 16.0);
  hi *= mix(0.62, 1.04, clamp(fan, 0.0, 1.0));
}
`;

/** black glass: its picture is rows of fine points, and the hole draws them in */
const SCREEN = /* glsl */ `
${GATE}
uniform vec2 uSize;
uniform float uPull;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  gate();
  vec3 v = normalize(-vPv);
  vec3 n = normalize(vNv);
  vec3 r = reflect(-v, n);
  float slant = r.x + 0.35 * r.y;
  float pane = smoothstep(-0.34, 0.06, slant) * smoothstep(0.075, 0.06, slant) + 0.55 * smoothstep(0.1, 0.115, slant) * smoothstep(0.2, 0.185, slant);
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  hi += vec3(0.95, 1.0, 0.97) * (pane * 0.012 + edge * 0.05);
  vec2 p = at.xy;
  float d = max(length(p), 1e-3);
  // where this place of the picture would be if there were no hole
  vec2 g = p / d * (d + 0.0052 * (1.0 + 1.1 * uPull) / (d * d)) / 0.0345;
  float w = 0.7 * max(length(dFdx(g)), length(dFdy(g)));
  float point = 1.0 - smoothstep(0.1 - w, 0.1 + w, length(fract(g) - 0.5));
  vec2 rim = uSize * 0.5 - 0.042 - abs(p);
  float there = smoothstep(0.0, 0.03, min(rim.x, rim.y)) * smoothstep(uHoles.x + 0.004, uHoles.x + 0.05, d);
  hi += vec3(0.052, 0.062, 0.057) * point * there * (1.0 + 1.4 * smoothstep(0.55, 0.36, d));
  lo = hi;
}
`;

/** the ring: the signal goes round it once */
const RING = /* glsl */ `
${GATE}
uniform float uRound;
uniform float uHot;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  gate();
  float a = fract(-atan(at.y, at.x) / 6.2831853);
  float k = max(uHot, uRound < 0.0 ? 0.0 : step(a, uRound));
  hi = lo = mix(hi, vec3(0.028, 0.342, 0.147), k);
}
`;

/** and then along a hairline over the glass, and round to the back */
const WIRE = /* glsl */ `
${GATE}
uniform float uAt;
uniform vec2 uPart;
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  gate();
  float d = uAt - mix(uPart.x, uPart.y, vMap.x);
  hi = lo = mix(hi, vec3(0.028, 0.342, 0.147), uAt < 0.0 ? 0.0 : max(exp(-d * d * 2500.0), step(0.0, d) * exp(-d * 8.0)));
}
`;

/** how each of them hangs there while it doesn't work (degrees); put right it hangs straight */
const HANGS: Record<Thing, [number, number, number]> = { lock: [4, 24, -9], window: [2, 20, 8], cable: [8, 12, -7], token: [4, 26, 12], wifi: [4, 22, -10], sheet: [4, 22, 9] };
const STRAIGHT: [number, number, number] = [3, -16, 0];
/** the parts they are made of; what is only there while they don't work, or once they do; and what turns green then */
const MADE: Record<Thing, { parts: string[]; bad?: string[]; good?: string[]; green?: string }> = {
  lock: { parts: ['lock_body', 'lock_hole', 'lock_bow'] },
  window: { parts: ['window_body', 'window_bar', 'window_text', 'window_icon'], bad: ['window_bad'], good: ['window_good'], green: 'window_icon' },
  cable: { parts: [], bad: ['cable_bad', 'cable_bad_plugs'], good: ['cable_good', 'cable_good_plugs', 'cable_strap'] },
  token: { parts: ['token_body', 'token_loop', 'token_frame', 'token_face', 'token_light'], bad: ['token_bad'], good: ['token_good'], green: 'token_light' },
  wifi: { parts: ['wifi_dot'], bad: ['wifi_bad'], good: ['wifi_good'], green: 'wifi_dot' },
  sheet: { parts: ['sheet_page', 'sheet_tile', 'sheet_x'], bad: ['sheet_bad'], good: ['sheet_good'], green: 'sheet_tile' },
};
const BADGE = ['badge_coin', 'badge_tick'];

type Spot = [number, number, number];
/** where they wait (the next one first; the last place is where a new one comes from), and where they stay when they are done (turntable frame, m) */
const PLACES: Record<'wide' | 'narrow', { line: Spot[]; done: Spot }> = {
  wide: { line: [[-1, 0.62, 0.24], [-1.08, 1.1, 0.02], [-0.84, 1.52, -0.2], [-0.62, 1.74, -0.36]], done: [1.04, 0.9, 0.04] },
  narrow: { line: [[-0.9, 0.56, 0.26], [-0.93, 1.06, 0.04], [-0.6, 1.53, -0.14], [-0.36, 1.74, -0.3]], done: [0.92, 0.86, 0.06] },
};

export async function createGuelph(ctx: SceneContext): Promise<StageScene> {
  const s = new Guelph(ctx);
  await s.build();
  return s;
}

const { degToRad } = THREE.MathUtils;
const P = new THREE.Vector3();
const L = new THREE.Vector3();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
/** what they turn about on their way in: the way they go, or nearly; and on their way out, to face the front again */
const DRAIN = new THREE.Vector3(0.16, -0.28, 1).normalize();
const ROUND = new THREE.Vector3(0.12, 1, 0.1).normalize();

/** a thing: where it hangs, which side of the openings it is on, and how much of it there is */
interface Item {
  thing: Thing;
  root: THREE.Object3D;
  way: { value: number };
  shown: { value: number };
  good: boolean | null;
}

class Guelph extends Sculpture {
  readonly scale = 1.07;
  readonly tall = 1.75;
  private panel!: THREE.Object3D;
  private readonly toPanel = { value: new THREE.Matrix4() };
  private readonly holes = { value: new THREE.Vector3() };
  private readonly items: Item[] = [];
  private readonly badge = { root: null! as THREE.Object3D, shown: { value: 1 } };
  private readonly pull = { value: 0 };
  private readonly ring = { round: { value: -1 }, hot: { value: 0 } };
  private readonly wire = { value: -1 };
  private readonly wires: THREE.Mesh[] = [];
  private readonly inward = new THREE.Matrix4();
  private ways!: Record<keyof typeof PLACES, { line: THREE.CatmullRomCurve3; in: THREE.CatmullRomCurve3; out: THREE.CatmullRomCurve3; done: THREE.Vector3 }>;
  /** which one is seen to, and for how long (s). The visitor arrives while nothing moves */
  private n = 0;
  private at: number = STILL;
  /** somebody pressed the screen: the next one, as soon as this one is done */
  private asked = false;

  async build() {
    const outside = { value: 0 };
    const whole = { value: 1 };
    /** the uniforms every material here needs */
    const gate = (way: { value: number } = outside, shown: { value: number } = whole) => ({ uPanel: this.toPanel, uHoles: this.holes, uWay: way, uShown: shown });
    const looks: Record<string, Partial<Look>> = {};
    const add = (name: string, o: Partial<Look> & { paint?: string; uniforms?: Record<string, THREE.IUniform> }) => (looks[name] = { paint: PLAIN, ...o, uniforms: { ...gate(), ...o.uniforms } } as Partial<Look>);

    const steel = { metal: 0.3, from: 0.8, to: -0.4, soft: 0.85, plain: true, ao: 0.25, edge: 0.3 } as Partial<Look>;
    for (const n of ['foot', 'neck', 'case', 'plate']) add(n, steel);
    for (const n of ['hinge', 'cord', 'eye', 'ports', 'vents']) add(n, n === 'hinge' || n === 'cord' ? {} : ({ plain: true, ao: 0, edge: 0 } as Partial<Look>));
    const inside = { value: 1 };
    const behind = { value: 2 };
    add('glass', { as: 'ink', tone: 1, light: ['#080A09', '#0A0C0B'], dark: ['#060706', '#070807'], night: false, plain: true, ao: 0, edge: 0, gloss: 0, soft: 0, paint: SCREEN, uniforms: { ...gate(inside), uPull: this.pull, uSize: { value: new THREE.Vector2() } } } as Partial<Look>);
    const well: Partial<Look> = { light: ['#C9CECA', '#DEE1DD'], dark: ['#0E1110', '#121514'], metal: 0.2, from: 0.9, to: 0, soft: 0.3, pale: 0.3, gloss: 0, edge: 0.1, ao: 0.7, paint: WELL } as Partial<Look>;
    add('funnel', { ...well, uniforms: { ...gate(inside), uFrom: { value: 0.045 } } } as Partial<Look>);
    add('outlet', { ...well, uniforms: { ...gate(behind), uFrom: { value: 0.05 } } } as Partial<Look>);
    const green = { light: [TECH_ACTIVE, TECH_ACTIVE], dark: [TECH_ACTIVE, TECH_ACTIVE], plain: true, ao: 0, edge: 0, gloss: 0 } as Partial<Look>;
    add('ring', { ...green, paint: RING, uniforms: { ...gate(inside), uRound: this.ring.round, uHot: this.ring.hot } } as Partial<Look>);
    add('outlet_ring', { ...green, uniforms: gate(behind) } as Partial<Look>);

    // small things: calm all over where they are flat, and dots only where a round shape turns away
    const small: Partial<Look> = { scale: 2.1 } as Partial<Look>;
    const flat: Partial<Look> = { scale: 2.1, plain: true, ao: 0.5, edge: 0.15 } as Partial<Look>;
    const curved = /^(lock_\w+|wifi_\w+|cable_(bad|good|strap)|token_(body|loop))$/;
    for (const thing of THINGS) {
      const item: Item = { thing, root: null!, way: { value: 0 }, shown: { value: 1 }, good: null };
      this.items.push(item);
      const { parts, bad = [], good = [] } = MADE[thing];
      for (const n of [...parts, ...bad, ...good]) add(n, { ...(curved.test(n) ? small : flat), uniforms: gate(item.way, item.shown) } as Partial<Look>);
    }
    for (const n of BADGE) add(n, { ...flat, uniforms: gate(outside, this.badge.shown) } as Partial<Look>);
    // in a white room white things are a little less than white
    for (const n of ['window_body', 'sheet_page', 'cable_bad_plugs', 'cable_good_plugs']) Object.assign(looks[n], { light: ['#DADDD9', '#E3E5E1'] });
    for (const n of ['badge_coin', 'cable_strap']) Object.assign(looks[n], { light: [TECH_ACTIVE, TECH_ACTIVE], dark: ['#0B3A25', '#0D4029'] });

    const kit = await Kit.load(this.ctx, 'guelph', looks);
    this.use(kit);
    this.panel = kit.get('panel');
    const { hole, out, thick, wide, high } = this.panel.userData as Record<'hole' | 'out' | 'thick' | 'wide' | 'high', number>;
    this.holes.value.set(hole, out, thick);
    (kit.uniforms('glass').uSize.value as THREE.Vector2).set(wide, high);
    // what is seen through the openings only is far larger than the computer
    for (const n of ['inside', 'outside']) kit.get(n).userData.behind = true;
    for (const item of this.items) {
      item.root = kit.get(item.thing);
      const name = MADE[item.thing].green;
      if (name) (kit.uniforms(name).uTintColor.value as THREE.Color).set(TECH_ACTIVE);
    }
    this.badge.root = kit.get('badge');
    this.lay(hole, out, thick, wide, gate);
    this.actions.push({ id: 'mend', label: 'Put the next one right', run: () => this.next(true) });
    this.part(['glass', 'hit_hole'], { cursor: 'pointer', click: () => this.next(true) });
    this.pose();
  }

  /** the ways in and out, and the line of the signal */
  private lay(hole: number, out: number, thick: number, wide: number, gate: (way: { value: number }) => Record<string, THREE.IUniform>) {
    this.panel.updateWorldMatrix(true, false);
    this.kit.root.updateWorldMatrix(true, false);
    const m = this.kit.root.matrixWorld.clone().invert().multiply(this.panel.matrixWorld);
    this.inward.copy(m).invert();
    const on = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m);
    const curve = (points: THREE.Vector3[]) => new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.ways = Object.fromEntries(
      Object.entries(PLACES).map(([name, { line, done }]) => {
        const v = line.map((s) => new THREE.Vector3(...s));
        const end = new THREE.Vector3(...done);
        return [
          name,
          {
            line: curve(v),
            done: end,
            in: curve([v[0], v[0].clone().add(new THREE.Vector3(0.1, 0.13, 0.22)), on(-0.3, 0.1, 0.52), on(-0.04, 0.05, 0.26), on(0.02, 0, 0), on(0, 0, -0.52)]),
            out: curve([on(0, 0, 0.36), on(0, 0, -thick - 0.05), on(0.1, 0.02, -thick - 0.36), on(0.62, 0.08, -thick - 0.42), end.clone().add(new THREE.Vector3(-0.08, 0.05, -0.22)), end]),
          },
        ];
      }),
    ) as typeof this.ways;
    // over the lip and the glass, and round the edge to the way out
    const edge = wide / 2;
    const lip = [0, 0.25, 0.5, 0.75, 1].map((k) => (k * Math.PI) / 2).map((a) => [hole - 0.052 + 0.052 * (1 - Math.cos(a)) + 0.0012, -0.045 * (1 - Math.sin(a)) + 0.0012]);
    const halves = [
      [...lip, [edge - 0.01, 0.0008]],
      [[edge - 0.01, 0.0008], [edge + 0.0008, -0.011], [edge + 0.0008, -thick + 0.011], [edge - 0.01, -thick - 0.0008], [hole + 0.048, -thick - 0.0008], [hole + 0.044, -thick - 0.012], [out + 0.03, -thick - 0.012]],
    ].map((points) => new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0));
    const share = halves[0].getLength() / (halves[0].getLength() + halves[1].getLength());
    // (on a phone it would be thinner than a pixel, and fall into dashes)
    const thin = this.ctx.compact() ? 0.0038 : 0.0021;
    halves.forEach((half, i) => {
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(half, 90, thin, 5));
      const uniforms = { ...gate({ value: i ? 0 : 1 }), uAt: this.wire, uPart: { value: i ? new THREE.Vector2(share, 1) : new THREE.Vector2(0, share) } };
      this.kit.dress(mesh, { as: 'ink', tone: 1, light: ['#1B201D', '#1B201D'], dark: ['#1B201D', '#1B201D'], plain: true, ao: 0, edge: 0, mapped: true, paint: WIRE, uniforms } as Look);
      this.wires.push(mesh);
      this.panel.add(mesh);
      this.ctx.prepare(mesh);
    });
  }

  /** the visitor wants to see the next one */
  private next(aloud = false) {
    if (this.reduced) {
      // without any movement: the next one is simply done
      this.n = (this.n + 1) % THINGS.length;
      this.at = STILL;
    } else if (this.at >= T.marked) this.turn();
    else this.asked = true;
    if (aloud) this.ctx.say(SAID[THINGS[this.asked ? (this.n + 1) % THINGS.length : this.n]]);
  }

  private turn() {
    this.asked = false;
    this.at = 0;
    this.n = (this.n + 1) % THINGS.length;
  }

  protected begin(mode: EnterMode) {
    if (mode === 'still') this.at = STILL;
    // the next one is not long in coming
    else if (this.at >= T.calm) this.at = T.end - (mode === 'first' ? 1.1 : 2.6);
    this.pose();
  }

  protected tick(dt: number) {
    if (this.here && !this.reduced) {
      this.at += dt;
      if (this.at >= T.end || (this.asked && this.at >= T.marked)) this.turn();
    }
    this.pose();
  }

  private pose() {
    const t = this.reduced ? STILL : this.at;
    this.panel.updateWorldMatrix(true, false);
    this.toPanel.value.copy(this.panel.matrixWorld).invert().multiply(this.ctx.camera.matrixWorld);
    this.pull.value = pull(t);
    const [r, a] = [round(t), along(t)];
    this.ring.round.value = r ?? -1;
    this.ring.hot.value = 0.55 * pull(t);
    this.wire.value = a ?? -1;

    const N = THINGS.length;
    let done: { item: Item; p: Pose } | null = null;
    this.items.forEach((item, i) => {
      const p = pose((i - this.n + N) % N, t);
      this.hang(item, i, p);
      if (p.on === 'done') done = { item, p };
    });
    const k = mark(t);
    const { root, shown } = this.badge;
    root.visible = k > 0.01 && !!done;
    if (!done) return;
    const { item, p } = done as { item: Item; p: Pose };
    // it comes round as it grows, and goes with the thing it belongs to
    const grown = p.u > 0 ? 1 : k;
    shown.value = p.u > 0 ? k : 1;
    root.position.copy(item.root.position).add(L.set(0.135, 0.145, 0.07));
    root.rotation.set(0, lerp(-3.4, -0.22, smooth(grown)), 0);
    root.scale.setScalar(Math.max(0.001, grown < 1 ? Math.max(0, backOut(grown, 1.4)) : 1));
  }

  /** put a thing where it is now */
  private hang(item: Item, i: number, p: Pose) {
    const { root, thing } = item;
    root.visible = p.shown > 0.005;
    if (item.good !== p.good) this.make(item, p.good);
    if (!root.visible) return;
    const ways = this.ways[this.ctx.compact() ? 'narrow' : 'wide'];
    item.shown.value = p.shown;
    item.way.value = p.on === 'in' ? 1 : p.on === 'out' ? 2 : 0;

    // it hangs in the air: up and down, and a little to and fro
    const w = this.t * 0.8 + i * 1.9;
    let floats = 1;
    let size = 1;
    let spin = 0;
    let straight = p.good ? 1 : 0;
    if (p.on === 'wait') ways.line.getPoint(p.u / 3, P);
    else if (p.on === 'done') P.copy(ways.done).add(L.set(0.07, 0.16, -0.08).multiplyScalar(smooth(p.u)));
    else {
      (p.on === 'in' ? ways.in : ways.out).getPointAt(p.u, P);
      floats = p.on === 'in' ? 1 - smooth(win(p.u, 0, 0.25)) : smooth(win(p.u, 0.72, 1));
      L.copy(P).applyMatrix4(this.inward);
      const depth = p.on === 'in' ? -L.z : L.z + this.holes.value.z;
      size = lerp(1, 0.4, smooth(win(depth, -0.3, 0.42)));
      spin = p.on === 'in' ? 4.4 * p.u * p.u * p.u : -3.2 * (1 - p.u);
      straight = p.on === 'in' ? 0 : smooth(p.u);
    }
    root.position.copy(P);
    root.position.x += 0.008 * Math.sin(w * 0.73 + 1) * floats;
    root.position.y += 0.014 * Math.sin(w) * floats;
    const h = HANGS[thing];
    const sway = (k: number, by: number) => degToRad(by) * Math.sin(w * k + i) * floats;
    E.set(degToRad(lerp(h[0], STRAIGHT[0], straight)) + sway(0.61, 1.6), degToRad(lerp(h[1], STRAIGHT[1], straight)) + sway(0.47, 5), degToRad(lerp(h[2], STRAIGHT[2], straight)) + sway(0.83, 1.8));
    root.quaternion.setFromEuler(E);
    if (spin) root.quaternion.multiply(Q.setFromAxisAngle(p.on === 'in' ? DRAIN : ROUND, spin));
    root.scale.setScalar(size);
  }

  /** broken, or put right */
  private make(item: Item, good: boolean) {
    item.good = good;
    const { bad = [], good: fine = [], green } = MADE[item.thing];
    for (const n of bad) this.kit.get(n).visible = !good;
    for (const n of fine) this.kit.get(n).visible = good;
    if (green) this.kit.tint(green, good ? 1 : 0);
    if (item.thing === 'lock') {
      const bow = this.kit.get('lock_bow');
      bow.position.y = 0.024 + (good ? 0.038 : 0);
      bow.rotation.y = good ? -0.62 : 0;
    }
  }

  shadows(pen: ShadowPen) {
    const turn = (20 * Math.PI) / 180;
    pen(0, -0.01, 0.33, 0.22, -turn, 0.85, 0.9);
    pen(0, 0.0, 0.78, 0.2, -turn, 0.34, 0.2);
  }

  dispose() {
    for (const w of this.wires) w.geometry.dispose();
    super.dispose();
  }
}
