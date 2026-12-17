import * as THREE from 'three';
import { SHARED } from './materials';
import type { Studio } from './studio';
import { dropTheNeedle } from './scenes/home';

/**
 * The opening sequence (about five seconds, skippable, once per session):
 *
 *   A 0.0–0.5  near-black room, faint grid, a tight cluster of particles
 *   B 0.5–2.5  the cluster opens into a twisting ribbon knot inside a sphere
 *              of particles; a waveform runs along the ribbon (the groove)
 *   C 2.5–3.0  everything contracts, faster and faster, trembling
 *   D 3.0–3.8  release: particles fly to points sampled on the real models
 *              and each part materialises where they land, in order:
 *              silhouette, head, hair, headphones, face, clothes, arms,
 *              turntable, surroundings (no crossfade)
 *   E 3.4–4.2  the flat grid becomes the room as the camera arrives
 *   F 3.7–4.5  the lettering rises out of the deck, spins and settles
 *   G 4.0–4.8  he presses a headphone cup and drops the needle; the first
 *              orange appears where the stylus lands; he starts nodding
 *   H 4.2–5.0  the page UI settles in
 *
 * B holds (the knot keeps moving) if the models are still loading, so the
 * sequence never waits on a loading screen and never runs ahead of them.
 */

const CENTER = new THREE.Vector3(0, 0.66, -0.25);

const VERT = /* glsl */ `
uniform float uT;
uniform float uAnim;
uniform float uDpr;
uniform float uSize;
uniform vec3 uCenter;
attribute vec4 aSeed;     // x: knot u, y: ribbon v, z: random, w: role (0 knot, 1 sphere)
attribute vec3 aDir;      // random unit direction
attribute vec3 aTarget;   // landing point (world)
attribute float aDelay;   // release delay within D
varying float vAlpha;
varying float vTone;

vec3 knot(float u, float t) {
  float R = 0.2 + 0.035 * sin(t * 1.3);
  float r = 0.085 + 0.025 * sin(t * 1.7 + 1.0);
  float a = u * 6.2831853;
  float p = 2.0, q = 3.0;
  float rr = R + r * cos(q * a);
  return vec3(rr * cos(p * a), rr * sin(p * a), -r * sin(q * a));
}

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }
float easeIn(float x) { x = clamp(x, 0.0, 1.0); return x * x * x; }

void main() {
  float T = uT;
  float u = aSeed.x;
  float v = aSeed.y - 0.5;
  float rnd = aSeed.z;
  float role = aSeed.w;

  // A: a breathing cluster
  float pulse = 1.0 + 0.25 * sin(uAnim * 5.0 + rnd * 6.0);
  vec3 cluster = uCenter + aDir * (0.035 + 0.03 * rnd) * pulse;

  // B: ribbon knot with a waveform along it, inside a slowly turning sphere
  mat3 R = rotY(uAnim * 0.55) * rotX(0.35 + 0.25 * sin(uAnim * 0.4));
  vec3 k0 = knot(u, uAnim);
  vec3 k1 = knot(u + 0.002, uAnim);
  vec3 tang = normalize(k1 - k0);
  vec3 bin = normalize(cross(tang, normalize(k0)));
  vec3 nor = cross(bin, tang);
  float wave = 0.018 * sin(u * 120.0 - uAnim * 9.0) * (0.6 + 0.4 * sin(u * 9.0 + uAnim * 1.7));
  vec3 ribbon = k0 + bin * v * 0.07 + nor * wave;
  vec3 sphere = aDir * (0.5 + 0.03 * sin(uAnim * 2.0 + rnd * 20.0));
  vec3 shape = uCenter + R * mix(ribbon, sphere, role);
  float open = easeOut((T - 0.45) / 0.55);
  vec3 pos = mix(cluster, shape, open);

  // C: contraction with tension
  float c = easeIn((T - 2.5) / 0.5);
  vec3 ball = uCenter + aDir * (0.02 + 0.025 * rnd);
  float jitter = c * c * 0.012;
  vec3 shake = vec3(sin(uAnim * 97.0 + rnd * 40.0), sin(uAnim * 83.0 + rnd * 31.0), sin(uAnim * 71.0 + rnd * 17.0)) * jitter;
  pos = mix(pos, ball, c) + shake;

  // D: release onto the models, staggered by reveal group
  float start = 3.0 + aDelay;
  float f = easeOut((T - start) / 0.36);
  vec3 side = normalize(cross(aTarget - ball + vec3(0.0001), vec3(0.0, 1.0, 0.0)) + vec3(0.0001));
  vec3 arc = side * sin(f * 3.14159) * 0.12 * (rnd - 0.5) + vec3(0.0, sin(f * 3.14159) * 0.08, 0.0);
  pos = mix(pos, aTarget + arc, f);

  float land = smoothstep(start + 0.32, start + 0.5, T);
  vAlpha = (role > 0.5 ? 0.45 : 0.9) * (1.0 - land) * smoothstep(0.0, 0.2, T);
  vTone = rnd;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = uSize * uDpr * (1.0 + 1.2 * c * (1.0 - f)) * (role > 0.5 ? 0.75 : 1.0);
  gl_PointSize = sz * (2.6 / max(0.4, -mv.z));
}
`;

const FRAG = /* glsl */ `
varying float vAlpha;
varying float vTone;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5 || vAlpha < 0.003) discard;
  float a = smoothstep(0.5, 0.32, d) * vAlpha;
  vec3 col = mix(vec3(0.78), vec3(0.97, 0.96, 0.93), vTone);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

/** reveal groups, in order, with their share of the particles and release offset (s after 3.0) */
const GROUPS = [
  { name: 'silhouette', share: 0.08, at: 0.0 },
  { name: 'head', share: 0.11, at: 0.06, meshes: ['Head'] },
  { name: 'hair', share: 0.12, at: 0.13, meshes: ['Hair'] },
  { name: 'headphones', share: 0.08, at: 0.2, meshes: ['Phones'] },
  { name: 'face', share: 0.04, at: 0.26, meshes: ['Eye_L', 'Eye_R', 'Brow_L', 'Brow_R', 'Mouth'] },
  { name: 'clothing', share: 0.15, at: 0.32, meshes: ['Shirt', 'Strap', 'Pants', 'Shoes'] },
  { name: 'arms', share: 0.08, at: 0.38, meshes: ['Arms'] },
  { name: 'turntable', share: 0.24, at: 0.46 },
  { name: 'surroundings', share: 0.1, at: 0.56 },
] as const;

type Sampler = { tris: Float32Array; cdf: Float32Array; total: number };

function samplerFor(meshes: THREE.Mesh[]): Sampler {
  const tris: number[] = [];
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    const idx = geo.getIndex();
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
    const world = new Float32Array(pos.count * 3);
    mesh.updateMatrixWorld(true);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (skinned) (mesh as THREE.SkinnedMesh).applyBoneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      world[i * 3] = v.x;
      world[i * 3 + 1] = v.y;
      world[i * 3 + 2] = v.z;
    }
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const a = idx ? idx.getX(i) : i;
      const b = idx ? idx.getX(i + 1) : i + 1;
      const c = idx ? idx.getX(i + 2) : i + 2;
      tris.push(world[a * 3], world[a * 3 + 1], world[a * 3 + 2], world[b * 3], world[b * 3 + 1], world[b * 3 + 2], world[c * 3], world[c * 3 + 1], world[c * 3 + 2]);
    }
  }
  const T = new Float32Array(tris);
  const count = T.length / 9;
  const cdf = new Float32Array(count);
  let total = 0;
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    A.fromArray(T, i * 9);
    B.fromArray(T, i * 9 + 3);
    C.fromArray(T, i * 9 + 6);
    total += B.sub(A).cross(C.sub(A)).length() * 0.5;
    cdf[i] = total;
  }
  return { tris: T, cdf, total };
}

function sample(s: Sampler, out: Float32Array, o: number) {
  const r = Math.random() * s.total;
  let lo = 0;
  let hi = s.cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (s.cdf[mid] < r) lo = mid + 1;
    else hi = mid;
  }
  let a = Math.random();
  let b = Math.random();
  if (a + b > 1) {
    a = 1 - a;
    b = 1 - b;
  }
  const t = s.tris;
  const i = lo * 9;
  for (let k = 0; k < 3; k++) out[o + k] = t[i + k] + (t[i + 3 + k] - t[i + k]) * a + (t[i + 6 + k] - t[i + k]) * b;
}

export class Intro {
  readonly points: THREE.Points;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  T = 0;
  private anim = 0;
  private targetsReady = false;
  private fired = new Set<string>();
  done = false;
  /** mesh groups revealed during D */
  private reveal: { mats: { uniforms: { uReveal: { value: number } } }[]; at: number }[] = [];

  constructor(
    private s: Studio,
    readonly count: number,
  ) {
    const g = new THREE.BufferGeometry();
    const seed = new Float32Array(count * 4);
    const dir = new Float32Array(count * 3);
    const target = new Float32Array(count * 3);
    const delay = new Float32Array(count);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const role = Math.random() < 0.3 ? 1 : 0;
      seed.set([Math.random(), Math.random(), Math.random(), role], i * 4);
      v.randomDirection();
      dir.set([v.x, v.y, v.z], i * 3);
      target.set([CENTER.x, CENTER.y, CENTER.z], i * 3);
      delay[i] = 0.5;
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(target, 3));
    g.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    g.boundingSphere = new THREE.Sphere(CENTER.clone(), 4);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uT: { value: 0 },
        uAnim: { value: 0 },
        uDpr: SHARED.uDpr,
        uSize: { value: count > 30000 ? 2.1 : count > 20000 ? 2.4 : 2.8 },
        uCenter: { value: CENTER.clone() },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  /** sample landing points on the posed models (call once they exist) */
  prepare() {
    const s = this.s;
    const actor = s.actor!;
    const deck = s.deck!;
    // pose him as he'll be when the particles land
    actor.animate(0);
    s.stage.updateMatrixWorld(true);
    // glTF splits multi-material meshes into siblings named Name, Name_1, Name_2...
    const base = (m: THREE.Mesh) => m.name.replace(/_\d+$/, '');
    const byName = new Map<string, THREE.Mesh[]>();
    actor.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.outlineOf) return;
      const k = base(m);
      byName.set(k, [...(byName.get(k) ?? []), m]);
    });
    const deckMeshes: THREE.Mesh[] = [];
    deck.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.outlineOf) deckMeshes.push(m);
    });
    const isPlinth = (m: THREE.Mesh) => base(m) === 'Plinth';
    const charMeshes = [...byName.values()].flat();
    const pickMeshes = (names: readonly string[]) => names.flatMap((n) => byName.get(n) ?? []);
    const target = this.geo.getAttribute('aTarget') as THREE.BufferAttribute;
    const delay = this.geo.getAttribute('aDelay') as THREE.BufferAttribute;
    const arr = target.array as Float32Array;
    let i = 0;
    const n = this.count;
    for (const grp of GROUPS) {
      const k = Math.round(grp.share * n);
      let sampler: Sampler | null = null;
      if (grp.name === 'silhouette') sampler = samplerFor(charMeshes);
      else if (grp.name === 'turntable') sampler = samplerFor(deckMeshes.filter((m) => !isPlinth(m)));
      else if ('meshes' in grp) sampler = samplerFor(pickMeshes(grp.meshes));
      for (let j = 0; j < k && i < n; j++, i++) {
        if (grp.name === 'surroundings') {
          if (j % 3 === 0) {
            // the plinth body
            if (!sampler) sampler = samplerFor(deckMeshes.filter(isPlinth));
            sample(sampler, arr, i * 3);
          } else {
            // the floor around the deck, which becomes the room
            const a = Math.random() * Math.PI * 2;
            const r = 0.75 + Math.pow(Math.random(), 0.7) * 1.4;
            arr.set([Math.cos(a) * r, 0.002, Math.sin(a) * r * 0.8 - 0.1], i * 3);
          }
        } else if (sampler) sample(sampler, arr, i * 3);
        delay.setX(i, grp.at + Math.random() * 0.12);
      }
    }
    for (; i < n; i++) {
      arr.set([CENTER.x, 0.002, CENTER.z], i * 3);
      delay.setX(i, 0.6);
    }
    target.needsUpdate = true;
    delay.needsUpdate = true;
    // which materials appear with which group
    const mats = (meshes: THREE.Mesh[]) => {
      const out: { uniforms: { uReveal: { value: number } } }[] = [];
      for (const m of meshes) {
        out.push(m.material as unknown as { uniforms: { uReveal: { value: number } } });
        const ol = m.userData.outline as THREE.Mesh | undefined;
        if (ol) out.push(ol.material as unknown as { uniforms: { uReveal: { value: number } } });
      }
      return out;
    };
    for (const grp of GROUPS) {
      if ('meshes' in grp) this.reveal.push({ mats: mats(pickMeshes(grp.meshes)), at: grp.at });
    }
    this.reveal.push({ mats: mats(deckMeshes.filter((m) => !isPlinth(m))), at: 0.46 });
    this.reveal.push({ mats: mats(deckMeshes.filter(isPlinth)), at: 0.56 });
    for (const r of this.reveal) for (const m of r.mats) m.uniforms.uReveal.value = 0;
    deck.motor = false;
    deck.speed = 0;
    deck.armYaw.snap(0);
    deck.armLift.snap(0);
    deck.stylusColor.snap(0);
    deck.labelColor.snap(0);
    if (s.cable) s.cable.mesh.visible = false;
    if (s.letters) s.letters.visible = false;
    this.targetsReady = true;
  }

  private once(key: string, fn: () => void) {
    if (this.fired.has(key)) return;
    this.fired.add(key);
    fn();
  }

  update(dt: number) {
    if (this.done) return;
    const s = this.s;
    this.anim += dt;
    // B holds until the models are in
    const next = this.T + dt;
    this.T = !this.targetsReady && next > 2.45 ? 2.45 : next;
    const T = this.T;
    this.mat.uniforms.uT.value = T;
    this.mat.uniforms.uAnim.value = this.anim;
    const room = s.engine.room.uniforms;
    // the faint grid of A, then the room in E
    room.uReveal.value = T < 3.4 ? 0.18 + 0.04 * Math.min(1, T / 0.5) : 0.22 + 0.78 * smooth((T - 3.4) / 0.8);
    for (const r of this.reveal) {
      const v = smooth((T - (3.0 + r.at + 0.2)) / 0.32);
      for (const m of r.mats) m.uniforms.uReveal.value = v;
    }
    if (T >= 3.5) this.once('cable', () => s.cable && (s.cable.mesh.visible = true));
    if (T >= 3.4) this.once('camera', () => s.engine.cam.go(s.poseFor(s.chapter), 0.95));
    if (T >= 3.7)
      this.once('letters', () => {
        if (!s.letters) return;
        s.letters.visible = true;
        s.letters.show('JOHN NGUYEN', { delay: 0, stagger: 0.045, spin: -0.75, from: 'left' });
      });
    if (T >= 4.0) this.once('needle', () => dropTheNeedle(s));
    if (T >= 4.2)
      this.once('ui', () => {
        s.introPlaying = false;
        s.emitChange();
      });
    if (T >= 4.7) this.finish();
  }

  /** jump to the end state (skip, or reduced motion) */
  finish() {
    if (this.done) return;
    const s = this.s;
    this.done = true;
    for (const r of this.reveal) for (const m of r.mats) m.uniforms.uReveal.value = 1;
    s.engine.room.uniforms.uReveal.value = 1;
    if (s.cable) s.cable.mesh.visible = true;
    if (s.letters && !this.fired.has('letters')) {
      s.letters.visible = true;
      s.letters.show('JOHN NGUYEN', { instant: true });
    }
    if (s.ready && !this.fired.has('needle')) {
      const d = s.deck!;
      d.motor = true;
      d.armYaw.snap(d.playYaw(0.284));
      d.armLift.snap(0);
      d.stylusColor.snap(1);
      d.labelColor.snap(1);
      s.actor!.nod.target = 1;
      s.actor!.tap.target = 1;
    }
    if (!this.fired.has('camera') && s.ready) s.engine.cam.jump(s.poseFor(s.chapter));
    this.points.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    s.introPlaying = false;
    try {
      sessionStorage.setItem('studio-intro', '1');
    } catch {
      /* private mode */
    }
    s.emitChange();
  }
}

const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** frontal, level view of the knot: the grid reads as a flat sheet until E */
export const INTRO_POSE = {
  target: [CENTER.x, CENTER.y, CENTER.z] as [number, number, number],
  az: 0,
  el: 1,
  fov: 28,
  fit: [1.35, 1.1] as [number, number],
  frac: [0.62, 0.8] as [number, number],
  shift: [0.18, 0] as [number, number],
};
