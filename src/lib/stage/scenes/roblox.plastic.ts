import * as THREE from 'three';
import { Kit, type Look } from './kit';
import { createLamp } from '../stipple/lamp';
import { GRAIN_GLSL, grainUniforms } from '../stipple/ink';
import { createOil } from '../stipple/oil';
import { inOut, lerp, smooth, win } from './motion';
import type { World } from './roblox.world';

/** Plastic Island: what it looks like, its sea, and the ship that sails round it when the lighthouse is lit. */

/** as in build_plastic.py: how high the water is, and the lighthouse */
const W = 0.55;
const SEA = new THREE.Vector3(0, W, 0);
const LIGHT = new THREE.Vector3(0.535, 0.05 + 0.285, 0.15);

/** the way the ship goes: an ellipse round the island (m), and where on it the ship lies at rest */
const WAY = { x: 0.8, z: 0.46, from: (195 * Math.PI) / 180, turn: (138 * Math.PI) / 180 } as const;
/** s: one time round, how long the lamp takes to come on, and what the beam does */
const TRIP = 8;
const BEAM = { on: 0.35, turn: [0.5, 5.2], off: 0.7 } as const;

/** how high the water is at a place (m); the shader below knows the same waves */
const swell = (x: number, z: number, t: number) => 0.0032 * (Math.sin(9 * x + 0.9 * t) + Math.sin(13 * z + 4 * x - 1.1 * t));

const WAVES = /* glsl */ `
uniform float uTime;
void deform(inout vec3 p, inout vec3 n) {
  if (p.y < -0.02) return;
  float a = 9.0 * p.x + 0.9 * uTime;
  float b = 13.0 * p.z + 4.0 * p.x - 1.1 * uTime;
  p.y += 0.0032 * (sin(a) + sin(b));
  if (n.y > 0.5) n = normalize(n - vec3(0.0032 * (9.0 * cos(a) + 4.0 * cos(b)), 0.0, 0.0032 * 13.0 * cos(b)) * 2.4);
}
`;

/** foam: a ragged line where the water meets the ground, two more that come in, and what the ship leaves behind it */
const FOAM = /* glsl */ `
uniform float uTime;
uniform vec4 uShip;
uniform float uSail;
float shore(vec2 p, vec2 r) {
  vec2 q = p / r;
  float a = atan(q.y, q.x);
  return (length(q) - (1.0 + 0.05 * sin(2.0 * a + 0.6) + 0.035 * sin(3.0 * a + 2.0) + 0.02 * sin(5.0 * a))) * length(p) / max(length(q), 0.001);
}
void paint(vec3 at, inout vec3 hi, inout vec3 lo) {
  vec2 p = at.xz;
  if (at.y < -0.006) {
    // its side: deeper down it is darker
    float deep = smoothstep(-0.006, -0.05, at.y);
    hi *= 1.0 - 0.42 * deep;
    lo *= 1.0 - 0.3 * deep;
    return;
  }
  float d = min(shore(p, vec2(0.43, 0.262)), length((p - vec2(0.535, 0.15)) * vec2(1.0, 1.1)) - 0.083);
  float rag = 0.006 * sin(p.x * 61.0 + p.y * 23.0) + 0.005 * sin(p.y * 83.0 - p.x * 31.0 + uTime * 0.5);
  float f = 1.0 - smoothstep(0.011, 0.017, d + rag);
  for (int i = 0; i < 2; i++) {
    float u = fract(uTime * 0.085 + 0.5 * float(i));
    float r = mix(0.115, 0.02, u);
    float line = 1.0 - smoothstep(0.002, 0.0062, abs(d + rag * 1.4 - r));
    f = max(f, line * smoothstep(0.0, 0.3, u) * 0.85 * step(0.0, sin(p.x * 37.0 - p.y * 29.0 + float(i) * 2.0) + 0.55));
  }
  // shallower water is lighter
  hi = mix(hi, hi * 1.16 + 0.05, 1.0 - smoothstep(0.0, 0.14, d));
  vec2 b = p - uShip.xy;
  float along = -dot(b, uShip.zw);
  float side = abs(b.x * uShip.w - b.y * uShip.z);
  float tail = smoothstep(-0.12, -0.08, along) * (1.0 - smoothstep(0.1, 0.42, along));
  float vee = 1.0 - smoothstep(0.004, 0.0105, abs(side - 0.031 - max(along, -0.1) * 0.16 + rag * 0.5));
  f = max(f, vee * tail * uSail);
  hi = mix(hi, vec3(0.93, 0.965, 0.95), f);
  lo = mix(lo, vec3(0.42, 0.55, 0.56), f);
}
`;

export const PLASTIC: Record<string, Look | string> = (() => {
  // the game's ground was pink with dark specks; dots are how this site draws, so here they are the shade
  const coral: Look = { as: 'ink', light: ['#CB6A7E', '#E88E9B'], dark: ['#55172C', '#96304E'], from: 0.9, to: -0.06, soft: 0.5, pale: 0.86, edge: 0.3, scale: 1.45 };
  const white: Look = { as: 'oil', light: ['#F2ECE0', '#FFFCF5'], dark: ['#6A6358', '#B4A99B'], second: ['#FAF6EC', '#FFFEFA'], along: 'x', span: [0.4, 0.16], strokes: 0.3, relief: 0.4, gloss: 0.14 };
  const red: Look = { as: 'oil', light: ['#C63C2D', '#CC4534'], dark: ['#3E0E09', '#6E1D14'], second: ['#DB5B45', '#DF644D'], along: 'x', span: [0.3, 0.12], strokes: 0.5, gloss: 0.16 };
  const wood: Look = { as: 'oil', light: ['#8F6340', '#9A6B44'], dark: ['#2A180D', '#4A2E1A'], second: ['#A87A52', '#B28357'], along: 'z', span: [0.3, 0.12], strokes: 0.5, gloss: 0.12 };
  const navy: Look = { as: 'oil', light: ['#2C4256', '#31485D'], dark: ['#0C141C', '#15222E'], second: ['#3A546B', '#3F5B73'], along: 'y', span: [0.4, 0.2], strokes: 0.4, gloss: 0.25 };
  const leaf: Look = { as: 'felt', light: ['#3E7D52', '#4A8C5C'], dark: ['#0F2618', '#1F4530'], nap: 0.005 };
  const five = (n: string, l: Look) => Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`${n}_${i}`, l]));
  return {
    water: 'own',
    bed: coral,
    ground: coral,
    rock: coral,
    moss: { as: 'felt', light: ['#4F8045', '#5C924F'], dark: ['#152B12', '#2A4B22'], nap: 0.011 },
    house: white,
    mullions: white,
    bands: { as: 'solid', tone: ['#26353E', '#2E3F49'], spec: 0.4 },
    rail: 'graphite',
    ...five('trunk', { ...wood, along: 'y', light: ['#7C5335', '#87593A'] }),
    ...five('crown', leaf),
    stalks: wood,
    shrubs: { as: 'felt', light: ['#C89B2B', '#D2A437'], dark: ['#4A330A', '#7A5A17'], nap: 0.008 },
    dock: { ...wood, light: ['#7E5539', '#8A5E3E'] },
    stand: wood,
    awning: red,
    canopy: white,
    crates: { as: 'oil', light: ['#BC7631', '#C98338'], dark: ['#3E2008', '#6E3F15'], along: 'y', span: [0.2, 0.08], strokes: 0.6, gloss: 0.1 },
    braces: { ...wood, light: ['#5E3E28', '#68452D'], along: 'y' },
    post: navy,
    stones: { as: 'oil', light: ['#7D8088', '#8B8E97'], dark: ['#1C1D22', '#33353D'], along: 'x', span: [0.2, 0.1], strokes: 0.7, relief: 0.8 },
    tower: { ...white, along: 'y' },
    sash: red,
    iron: navy,
    hull: { ...wood, light: ['#83492F', '#8F5236'], dark: ['#260F07', '#43200F'], along: 'x' },
    deck: { ...wood, light: ['#A9784C', '#B58556'], along: 'x' },
    masts: { ...wood, light: ['#5E3E28', '#68452D'], along: 'y' },
    sails: { as: 'oil', light: ['#4C5963', '#58666F'], dark: ['#151B20', '#262F36'], second: ['#64737E', '#6F7F8A'], along: 'y', span: [0.16, 0.08], strokes: 0.4, gloss: 0 },
    flag: red,
  };
})();

export class Plastic implements World {
  readonly root: THREE.Object3D;
  readonly shown = new THREE.Quaternion();
  readonly settles: World['settles'];
  readonly gate = { at: new THREE.Vector3(0.15, 0.057, 0.112), turn: -0.2 };
  readonly spot = new THREE.Vector3(0.045, 0.03, 0.2);
  readonly names = ['rock', 'moss', 'ground', 'house', 'bands', 'tower', 'sash', 'iron', 'lamp', 'hull', 'sails', 'deck', 'water', 'bed', 'dock', 'stand', 'awning', 'canopy', 'crates'];
  private readonly palms: { o: THREE.Object3D; crown: THREE.Object3D }[] = [];
  private readonly ship: THREE.Object3D;
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** s since it was set off; past the end of the trip: nothing happens */
  private s = 99;
  private gust = 0;

  static readonly own = (k: Kit) => {
    k.get('lamp').material = k.own(createLamp('#FFDC8C', '#8D8B80'));
    k.get('lantern').material = k.own(createLamp('#FFE2A6', '#8D8B80'));
    k.uniforms('lantern').uOn.value = 0.55;
    k.get('water').material = k.own(
      createOil({
        light: ['#2F8C97', '#48A9B0'],
        dark: ['#0C3640', '#1B626D'],
        second: ['#63B9BA', '#86CDCB'],
        broken: 0.45,
        along: 'x',
        span: [0.62, 0.2],
        strokes: 0.55,
        relief: 0.5,
        gloss: 0.35,
        baked: true,
        deform: WAVES,
        paint: FOAM,
        uniforms: { uTime: { value: 0 }, uShip: { value: new THREE.Vector4(0, 0, 1, 0) }, uSail: { value: 0 } },
      }),
    );
  };

  constructor(readonly kit: Kit) {
    this.root = kit.get('sea');
    this.ship = kit.get('ship');
    for (let i = 0; i < 5; i++) this.palms.push({ o: kit.get(`palm_${i}`), crown: kit.get(`crown_${i}`) });
    this.beam = beam();
    this.beam.position.copy(LIGHT);
    this.root.add(this.beam);
    kit.own(this.beam.material);
    this.settles = [
      { o: kit.get('house'), at: 0 },
      { o: kit.get('bands'), at: 0 },
      { o: kit.get('mullions'), at: 0 },
      { o: kit.get('rail'), at: 0 },
      ...this.palms.map(({ o }, i) => ({ o, at: 0.2 + i * 0.1 })),
      { o: kit.get('dock'), at: 0.3 },
      ...['stand', 'awning', 'canopy'].map((n) => ({ o: kit.get(n) as THREE.Object3D, at: 0.5 })),
      ...['crates', 'braces', 'post', 'lantern'].map((n) => ({ o: kit.get(n) as THREE.Object3D, at: 0.55 })),
      ...['tower', 'sash', 'iron', 'lamp'].map((n) => ({ o: kit.get(n) as THREE.Object3D, at: 0.35 })),
      { o: kit.get('water'), at: 0.35, flat: true },
      { o: this.ship, at: 1 },
    ];
  }

  act() {
    if (this.s < TRIP * 0.94) return;
    this.s = 0;
  }

  rest() {
    this.s = 99;
    this.gust = 0;
  }

  step(dt: number, t: number, calm: boolean, ax: number) {
    const { kit, root, ship } = this;
    const time = calm ? 0 : t;
    this.s += dt;
    const { s } = this;

    root.position.set(SEA.x, SEA.y + 0.006 * Math.sin(time * 0.8), SEA.z);
    root.quaternion.setFromAxisAngle(X, 0.004 * Math.sin(time * 0.6)).premultiply(this.shown);

    // the lamp, and its beam going round once
    const lit = win(s, 0, BEAM.on) * (1 - win(s, BEAM.turn[1] + 0.2, BEAM.turn[1] + BEAM.off + 0.4));
    kit.uniforms('lamp').uOn.value = 0.22 + 0.78 * smooth(lit);
    const shown = win(s, 0.2, 0.8) * (1 - win(s, BEAM.turn[1] - 0.5, BEAM.turn[1]));
    this.beam.visible = shown > 0;
    this.beam.material.uniforms.uOn.value = smooth(shown);
    this.beam.rotation.y = -2.5 - inOut(win(s, ...BEAM.turn)) * Math.PI * 2;

    // the ship: it turns into its way, goes round, and comes back to where it was
    const u = win(s, 0.25, TRIP);
    const under = smooth(win(u, 0, 0.14)) * (1 - smooth(win(u, 0.86, 1)));
    const a = WAY.from - Math.PI * 2 * lap(u);
    const x = WAY.x * Math.cos(a);
    const z = WAY.z * Math.sin(a);
    const head = Math.atan2(WAY.z * Math.cos(a), WAY.x * Math.sin(a));
    const free = Math.atan2(WAY.z * Math.cos(WAY.turn), WAY.x * Math.sin(WAY.turn));
    const yaw = under > 0 ? free + near(head - free) * under : free;
    ship.position.set(x, swell(x, z, time) - 0.003, z);
    const pitch = (swell(x + 0.08 * Math.cos(yaw), z - 0.08 * Math.sin(yaw), time) - swell(x - 0.08 * Math.cos(yaw), z + 0.08 * Math.sin(yaw), time)) / 0.16;
    ship.rotation.set(0.05 * Math.sin(time * 1.3) - 0.13 * under, yaw, pitch * 1.6 + 0.02 * under, 'YXZ');
    const w = kit.uniforms('water');
    w.uTime.value = time;
    (w.uShip.value as THREE.Vector4).set(x, z, Math.cos(yaw), -Math.sin(yaw));
    w.uSail.value = under;

    // palms: a breeze, and what the turning of the sculpture does to them
    this.gust += (Math.min(1, Math.abs(ax) * 0.02) - this.gust) * (1 - Math.exp(-5 * dt));
    this.palms.forEach(({ o, crown }, i) => {
      const k = calm ? 0 : 1;
      o.rotation.z = k * (0.016 * Math.sin(t * 0.9 + i * 1.7) + 0.05 * this.gust * Math.sin(t * 9 + i));
      crown.rotation.x = k * 0.05 * Math.sin(t * 1.3 + i * 2.1);
      crown.rotation.z = k * 0.05 * Math.sin(t * 1.1 + i * 1.3 + 1);
    });
  }

  dispose() {
    this.beam.geometry.dispose();
    this.kit.dispose();
  }
}

const X = new THREE.Vector3(1, 0, 0);
/** the shorter way round */
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** along the way: it gathers speed, keeps it, and loses it */
const lap = (u: number) => {
  const e = 0.2;
  const v = 1 / (1 - e);
  if (u < e) return (v * u * u) / (2 * e);
  if (u > 1 - e) return 1 - (v * (1 - u) * (1 - u)) / (2 * e);
  return lerp((v * e) / 2, 1 - (v * e) / 2, (u - e) / (1 - 2 * e));
};

/** light, drawn as everything here is: with dots, fewer the further it reaches */
function beam() {
  const long = 0.74;
  const g = new THREE.CylinderGeometry(0.105, 0.012, long, 28, 6, true).translate(0, long / 2, 0).rotateZ(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    name: 'stage:beam',
    side: THREE.DoubleSide,
    uniforms: { ...grainUniforms(), uOn: { value: 0 }, uAppear: { value: 1 } },
    vertexShader: /* glsl */ `
varying vec3 vAt;
void main() {
  vAt = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
${GRAIN_GLSL}
uniform float uOn;
uniform float uAppear;
varying vec3 vAt;
void main() {
  float k = (1.0 - smoothstep(0.02, ${long.toFixed(2)}, vAt.x)) * uOn * uAppear;
  if (grainOf(vAt) > k * 0.62) discard;
  gl_FragColor = vec4(mix(vec3(0.93, 0.66, 0.14), vec3(1.0, 0.82, 0.36), k), 1.0);
  #include <colorspace_fragment>
}
`,
  });
  const o = new THREE.Mesh(g, m);
  o.name = 'beam';
  o.visible = false;
  return o;
}
