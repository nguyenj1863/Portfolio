import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';
import { createSolidMaterial } from './stipple/materials';
import { ENV } from './palette';

/**
 * Physical typography: heavy extruded letters (Archivo Black glyph meshes from
 * Blender, see assets-src/blender/stage/build_letters.py) standing along the
 * front arc of a round plinth, each on its own pivot so it can rise, tip over,
 * hop when poked and settle with weight.
 */

export const PLINTH = { radius: 1.42, height: 0.17, top: 0 };

/**
 * Halftone shadows on the plinth's top, cast by whatever floats above it:
 * x, z (plinth frame), radius, strength. The scene on stage writes them.
 */
export const PLINTH_SHADOWS = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] };

export interface GlyphSet {
  geo: Map<string, THREE.BufferGeometry>;
  advance: Map<string, number>;
}

const NAMES: Record<string, string> = { '-': 'dash', '&': 'amp', "'": 'apos', '.': 'dot', '!': 'excl', '?': 'quest' };

export function glyphsFrom(root: THREE.Object3D): GlyphSet {
  const geo = new Map<string, THREE.BufferGeometry>();
  const advance = new Map<string, number>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.name.startsWith('G_')) return;
    const key = m.name.slice(2);
    const ch = (m.userData.char as string) ?? Object.keys(NAMES).find((k) => NAMES[k] === key) ?? key;
    geo.set(ch, m.geometry);
    advance.set(ch, (m.userData.advance as number) ?? 0.7);
  });
  return { geo, advance };
}

export interface Letter {
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  ch: string;
  /** arc angle of the letter's centre */
  angle: number;
  /** springs for the physical motion */
  rise: number;
  riseV: number;
  tip: number;
  tipV: number;
  spin: number;
  spinV: number;
  hop: number;
  hopV: number;
  target: number;
  delay: number;
}

const TRACK = 0.06;
const SPACE = 0.32;

export class Word {
  readonly group = new THREE.Group();
  readonly letters: Letter[] = [];
  readonly cap: number;

  constructor(readonly text: string, glyphs: GlyphSet, material: THREE.Material, radius = PLINTH.radius - 0.14, maxArc = 1.75, maxCap = 0.34) {
    const chars = [...text.toUpperCase()];
    let width = 0;
    for (const [i, c] of chars.entries()) {
      if (c === ' ') width += SPACE;
      else width += (glyphs.advance.get(c) ?? 0.7) + (i < chars.length - 1 ? TRACK : 0);
    }
    const cap = Math.min(maxCap, (maxArc * radius) / width);
    this.cap = cap;
    let s = -width / 2;
    for (const [i, c] of chars.entries()) {
      if (c === ' ') {
        s += SPACE;
        continue;
      }
      const adv = glyphs.advance.get(c) ?? 0.7;
      const centre = s + adv / 2;
      s += adv + (i < chars.length - 1 ? TRACK : 0);
      const g = glyphs.geo.get(c);
      if (!g) continue;
      const angle = (centre * cap) / radius;
      const pivot = new THREE.Group();
      pivot.position.set(Math.sin(angle) * radius, PLINTH.top, Math.cos(angle) * radius);
      pivot.rotation.y = angle;
      const mesh = new THREE.Mesh(g, material);
      mesh.scale.setScalar(cap);
      // glyph origin is its left ink edge; centre it on the pivot, half its depth behind
      mesh.position.set((-adv / 2) * cap, 0, -0.18 * cap);
      mesh.name = `L_${c}`;
      pivot.add(mesh);
      this.group.add(pivot);
      this.letters.push({ pivot, mesh, ch: c, angle, rise: 1, riseV: 0, tip: 0, tipV: 0, spin: 0, spinV: 0, hop: 0, hopV: 0, target: 1, delay: 0 });
    }
    this.group.name = `word:${text}`;
  }

  /** letters rise out of the plinth one after another (enter) or tip back and sink (leave) */
  setTarget(on: boolean, stagger = 0.045, from: 'left' | 'centre' = 'left', delay = 0) {
    const n = this.letters.length;
    this.letters.forEach((l, i) => {
      l.target = on ? 1 : 0;
      const k = from === 'centre' ? Math.abs(i - (n - 1) / 2) : i;
      l.delay = delay + k * stagger;
    });
    if (on) this.group.visible = true;
  }

  /** nothing of the word is above the plinth */
  get gone() {
    return this.letters.every((l) => l.target === 0 && l.delay <= 0 && l.rise < 0.02 && Math.abs(l.riseV) < 0.05);
  }

  snap(on: boolean) {
    for (const l of this.letters) {
      l.rise = on ? 1 : 0;
      l.riseV = 0;
      l.tip = 0;
      l.tipV = 0;
      l.target = on ? 1 : 0;
      l.delay = 0;
    }
    this.apply();
  }

  /** a poke: the letter hops, spins and lands */
  poke(i: number, strength = 1) {
    const l = this.letters[i];
    if (!l) return;
    l.hopV += 3.4 * strength;
    l.spinV += (Math.random() < 0.5 ? -1 : 1) * 15 * strength;
  }

  update(dt: number) {
    const h = Math.min(dt, 1 / 30);
    for (const l of this.letters) {
      if (l.delay > 0) {
        l.delay -= dt;
        this.apply();
        continue;
      }
      // rise: an underdamped spring, so letters overshoot a touch and settle with weight
      const kR = 150, cR = 13;
      l.riseV += (kR * (l.target - l.rise) - cR * l.riseV) * h;
      l.rise += l.riseV * h;
      // tip: leaving letters fall backwards, arriving ones straighten up
      const tipTarget = l.target > 0.5 ? 0 : -1.25;
      l.tipV += (90 * (tipTarget - l.tip) - 12 * l.tipV) * h;
      l.tip += l.tipV * h;
      // hop under gravity, spin damped toward the nearest upright turn
      if (l.hop > 0 || l.hopV !== 0) {
        l.hopV -= 9.8 * h;
        l.hop += l.hopV * h;
        if (l.hop <= 0) {
          l.hop = 0;
          l.hopV = Math.abs(l.hopV) > 0.6 ? -l.hopV * 0.32 : 0;
        }
      }
      const upright = Math.round(l.spin / (Math.PI * 2)) * Math.PI * 2;
      const grounded = l.hop <= 0.001;
      l.spinV += ((grounded ? 60 : 0) * (upright - l.spin) - (grounded ? 10 : 0.6) * l.spinV) * h;
      l.spin += l.spinV * h;
    }
    this.apply();
  }

  private apply() {
    for (const l of this.letters) {
      const r = THREE.MathUtils.clamp(l.rise, -0.2, 1.3);
      l.pivot.position.y = PLINTH.top - (1 - r) * this.cap * 1.25 + l.hop * this.cap;
      l.pivot.rotation.set(l.tip * (1 - Math.min(1, r)) * 0.9 + (r < 0.999 ? (1 - r) * -0.35 : 0), l.angle + l.spin, 0, 'YXZ');
      l.mesh.visible = r > 0.02 || l.target > 0;
    }
  }

  get settled() {
    return this.letters.every((l) => l.delay <= 0 && Math.abs(l.rise - l.target) < 0.002 && Math.abs(l.riseV) < 0.01 && l.hop === 0);
  }
}

export function createLetterMaterial() {
  return createSolidMaterial({
    face: [ENV.dark.letter, ENV.light.letter],
    side: [ENV.dark.letterSide, ENV.light.letterSide],
    faceAxis: [0, 0, 1],
    spec: 0.05,
    floor: PLINTH.top - 0.002,
  });
}

// ---------------------------------------------------------------------------
// Plinth: a round base with a fine dial of ticks around its rim
// ---------------------------------------------------------------------------

const PLINTH_VERT = /* glsl */ `
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vNv;
void main() {
  vNo = normal;
  vPo = position;
  vNv = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLINTH_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uPlinthD;
uniform vec3 uPlinthL;
uniform vec3 uPlinthEdgeD;
uniform vec3 uPlinthEdgeL;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uKeyV;
uniform float uRadius;
uniform float uPx;
uniform vec4 uShadow[4];
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vNv;
void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 top = mix(uPlinthD, uPlinthL, th);
  vec3 edge = mix(uPlinthEdgeD, uPlinthEdgeL, th);
  vec3 ink = mix(uInkD, uInkL, th);
  float up = smoothstep(0.6, 0.95, vNo.y);
  vec3 col = mix(edge, top, up);
  float k = max(dot(normalize(vNv), uKeyV), 0.0);
  col *= 0.9 + 0.16 * k;
  if (up > 0.5) {
    float r = length(vPo.xz);
    float a = atan(vPo.x, vPo.z);
    // fine ticks every 2 degrees near the rim, longer every 10
    float t = a / radians(2.0);
    float tick = abs(fract(t + 0.5) - 0.5) / fwidth(t);
    float major = step(0.5, 1.0 - abs(fract(a / radians(10.0) + 0.5) - 0.5) * 2.0 * 10.0);
    float len = mix(0.035, 0.075, major);
    float band = step(uRadius - 0.04 - len, r) * step(r, uRadius - 0.04);
    float tk = (1.0 - smoothstep(0.4 * uPx, 0.4 * uPx + 1.0, tick)) * band;
    // two hairline rings
    float ring = 0.0;
    for (int i = 0; i < 2; i++) {
      float rr = i == 0 ? uRadius - 0.04 : uRadius * 0.62;
      float d = abs(r - rr) / fwidth(r);
      ring = max(ring, 1.0 - smoothstep(0.4 * uPx, 0.4 * uPx + 1.0, d));
    }
    col = mix(col, ink, max(tk * 0.22, ring * 0.12));
    // halftone shadows: dots on a fine grid, larger where the shadow is deeper
    float sh = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 s = uShadow[i];
      if (s.w <= 0.0) continue;
      vec2 d = (vPo.xz - s.xy) / vec2(s.z, s.z * 0.75);
      sh = max(sh, s.w * (1.0 - smoothstep(0.15, 1.0, length(d))));
    }
    if (sh > 0.002) {
      const float c = 0.70710678;
      vec2 g = vec2(c * vPo.x - c * vPo.z, c * vPo.x + c * vPo.z) / 0.026;
      float dist = length(fract(g) - 0.5);
      float rr = sqrt(sh) * 0.5;
      float aa = fwidth(dist);
      float dotK = 1.0 - smoothstep(rr - aa, rr + aa, dist);
      col = mix(col, mix(vec3(0.0), ink, th), dotK * mix(0.7, 0.42, th));
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createPlinth() {
  const R = PLINTH.radius;
  const H = PLINTH.height;
  const b = 0.035;
  // lathe profile: bottom centre -> rim with a rounded top edge -> top centre
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -H), new THREE.Vector2(R - 0.02, -H), new THREE.Vector2(R, -H + 0.02)];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - b + Math.cos(a) * b, -b + Math.sin(a) * b));
  }
  pts.push(new THREE.Vector2(0, 0));
  const geo = new THREE.LatheGeometry(pts, 160);
  geo.computeVertexNormals();
  const cu = colorUniforms('plinth', 'plinthEdge', 'ink');
  const mat = new THREE.ShaderMaterial({
    name: 'stage:plinth',
    uniforms: { ...envUniforms(), ...cu.uniforms, uKeyV: SHARED.uKeyV, uRadius: { value: R }, uPx: SHARED.uPx, uShadow: PLINTH_SHADOWS },
    vertexShader: PLINTH_VERT,
    fragmentShader: PLINTH_FRAG,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'plinth';
  mesh.position.y = PLINTH.top;
  return mesh;
}
