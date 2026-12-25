import * as THREE from 'three';
import { COLORS, ENV_GLSL, SHARED, envUniforms } from '../shared';

/**
 * A mesh drawn as lines of an even width on the screen, in one of two ways:
 *
 * - the mesh itself: every edge between two of its faces, as the one who made
 *   it sees it. A line is there when one of its faces is turned to the eye, so
 *   the far side doesn't show through;
 * - its contour: only the edges where the surface turns away, and the ones
 *   where it ends. That is what a pen would draw.
 *
 * Lines come and go by drawing themselves from one end to the other.
 */

export interface Edges {
  count: number;
  from: Float32Array;
  to: Float32Array;
  /** the normals of the two faces it belongs to; w is 1 where the surface ends and there is only one */
  a: Float32Array;
  b: Float32Array;
}

/**
 * The edges of a mesh:
 * - quads: as it was modelled, without the diagonals that cut its four-sided faces into triangles;
 * - faces: only where two flat areas meet;
 * - all: every one of them. A contour needs these, because it may run along a diagonal.
 */
export function edgesOf(g: THREE.BufferGeometry, which: 'quads' | 'faces' | 'all' = 'quads'): Edges {
  const pos = g.getAttribute('position');
  const ids = new Map<string, number>();
  const at: number[] = [];
  const weld = new Uint32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${Math.round(x * 2e4)},${Math.round(y * 2e4)},${Math.round(z * 2e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = at.length / 3;
      ids.set(key, id);
      at.push(x, y, z);
    }
    weld[i] = id;
  }
  const N = at.length / 3;
  const index = g.index;
  const n = index ? index.count : pos.count;
  const edges = new Map<number, { p: number; q: number; n: number[]; long: boolean[] }>();
  for (let t = 0; t < n; t += 3) {
    const v = [0, 1, 2].map((k) => weld[index ? index.getX(t + k) : t + k]);
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v.flatMap((i) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-14) continue;
    nx /= l;
    ny /= l;
    nz /= l;
    const len = [Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - bx, cy - by, cz - bz), Math.hypot(ax - cx, ay - cy, az - cz)];
    for (let k = 0; k < 3; k++) {
      const p = Math.min(v[k], v[(k + 1) % 3]), q = Math.max(v[k], v[(k + 1) % 3]);
      let e = edges.get(p * N + q);
      if (!e) edges.set(p * N + q, (e = { p, q, n: [], long: [] }));
      e.n.push(nx, ny, nz);
      e.long.push(len[k] > Math.max(len[(k + 1) % 3], len[(k + 2) % 3]) * 1.001);
    }
  }
  const keep = [...edges.values()].filter((e) => {
    if (which === 'all' || e.long.length !== 2) return true;
    const level = e.n[0] * e.n[3] + e.n[1] * e.n[4] + e.n[2] * e.n[5] > 0.9995;
    return !(level && (which === 'faces' || (e.long[0] && e.long[1])));
  });
  const out: Edges = { count: keep.length, from: new Float32Array(keep.length * 3), to: new Float32Array(keep.length * 3), a: new Float32Array(keep.length * 4), b: new Float32Array(keep.length * 4) };
  keep.forEach((e, i) => {
    for (let c = 0; c < 3; c++) {
      out.from[i * 3 + c] = at[e.p * 3 + c];
      out.to[i * 3 + c] = at[e.q * 3 + c];
      out.a[i * 4 + c] = e.n[c];
      out.b[i * 4 + c] = e.n[(e.long.length > 1 ? 3 : 0) + c];
    }
    out.a[i * 4 + 3] = e.long.length > 1 ? 0 : 1;
  });
  return out;
}

const VERT = /* glsl */ `
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec4 aA;
attribute vec4 aB;
uniform vec2 uRes;
uniform float uPx;
uniform float uWidth;
uniform float uNear;
uniform float uAppear;
varying float vAcross;
varying float vHalf;
varying vec3 vPv;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main() {
  vec3 a = (modelViewMatrix * vec4(aFrom, 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(aTo, 1.0)).xyz;
  vec3 v = -normalize(a + b);
  float fa = dot(normalMatrix * aA.xyz, v);
  float fb = dot(normalMatrix * aB.xyz, v);
  #if WIRE_MODE == 0
  bool seen = max(fa, fb) > 0.0;
  #elif WIRE_MODE == 1
  bool seen = aA.w > 0.5 ? THROUGH || fa > 0.0 : (fa > 0.0) != (fb > 0.0);
  #else
  bool seen = true;
  #endif
  // each line draws itself, one a little after the other
  float when = hash(aFrom + aTo) * 0.6;
  float drawn = clamp((uAppear - when) / 0.4, 0.0, 1.0);
  b = mix(a, b, drawn);
  // toward the eye, so that lines win against the surface they lie on
  a *= 1.0 - uNear / length(a);
  b *= 1.0 - uNear / length(b);
  vec4 ca = projectionMatrix * vec4(a, 1.0);
  vec4 cb = projectionMatrix * vec4(b, 1.0);
  vec2 d = (cb.xy / cb.w - ca.xy / ca.w) * uRes;
  d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0);
  // half the line, and half a pixel to fade out in
  vHalf = max(0.5, uWidth * uPx * 0.5);
  float w = vHalf + 0.75;
  vAcross = position.x * w;
  vec4 c = mix(ca, cb, position.y);
  vPv = mix(a, b, position.y);
  c.xy += (vec2(-d.y, d.x) * position.x * w + d * (position.y - 0.5) * vHalf) * 2.0 / uRes * c.w;
  gl_Position = seen && drawn > 0.0 ? c : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uLineD;
uniform vec3 uLineL;
uniform float uOpacity;
varying float vAcross;
varying float vHalf;
varying vec3 vPv;
#ifdef CUT
uniform vec4 uCut;
#endif
void main() {
  #ifdef CUT
  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;
  #endif
  float a = clamp(vHalf - abs(vAcross) + 0.5, 0.0, 1.0) * uOpacity;
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(uLineD, uLineL, envAt(gl_FragCoord.xy)), a);
  #include <colorspace_fragment>
}
`;

export interface WireOpts {
  /** mesh: its edges; contour: what a pen would draw; all: every line, near and far */
  as?: 'mesh' | 'contour' | 'all';
  /** CSS px */
  width?: number;
  /** on a dark page, on a light one (default: ink) */
  color?: [THREE.ColorRepresentation, THREE.ColorRepresentation];
  opacity?: number;
  /** contour: the ends of a surface show even where it faces away (the far side of a glass's rim) */
  through?: boolean;
  /** metres it is drawn closer to the eye than it is */
  near?: number;
  /** it ends at this plane (in the camera's frame): nothing is drawn on the side its normal points to */
  cut?: { value: THREE.Vector4 };
}

export type Wire = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

export function createWire(e: Edges, o: WireOpts = {}): Wire {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(e.from, 3));
  g.setAttribute('aTo', new THREE.InstancedBufferAttribute(e.to, 3));
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(e.a, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(e.b, 4));
  g.instanceCount = e.count;
  const m = new THREE.ShaderMaterial({
    name: 'stage:wire',
    uniforms: {
      ...envUniforms(),
      uRes: SHARED.uRes,
      uPx: SHARED.uPx,
      uWidth: { value: o.width ?? 1 },
      uNear: { value: o.near ?? 0.004 },
      uAppear: { value: 1 },
      uOpacity: { value: o.opacity ?? 1 },
      uLineD: { value: o.color ? new THREE.Color(o.color[0]) : COLORS.ink.d.value },
      uLineL: { value: o.color ? new THREE.Color(o.color[1]) : COLORS.ink.l.value },
      ...(o.cut ? { uCut: o.cut } : {}),
    },
    defines: { WIRE_MODE: { mesh: 0, contour: 1, all: 2 }[o.as ?? 'mesh'], THROUGH: o.through ? 'true' : 'false', ...(o.cut ? { CUT: '' } : {}) },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m) as Wire;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.raycast = () => {};
  return mesh;
}

/** the twelve edges of a box, by half its sizes */
export function boxEdges(hx: number, hy: number, hz: number): Edges {
  const g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
  const e = edgesOf(g, 'faces');
  g.dispose();
  return e;
}
