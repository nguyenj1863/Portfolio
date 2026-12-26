import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from './ink';
import { GRAIN_SPAN } from './grain.ts';

/**
 * A sculpture before it is finished, on its own surface:
 *
 * - `pen`: a line drawing on black paper, the way a scraperboard is made. A
 *   line goes along every edge where the shape turns away, and strokes that
 *   follow the shape lie where light falls on it;
 * - `mesh`: plain clay with the lines and points of its mesh.
 *
 * Both keep the width of their lines on the screen, near and far.
 */

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

export interface DraftOpts {
  /** what it is drawn on, and what it is drawn with (on a dark page, on a light one) */
  paper: Pair;
  line: Pair;
  /** pen: 0..1, how densely strokes fill the light (nothing: only its edges are drawn) */
  strokes?: number;
  /** pen: 0..1, how much of a line there is where two sides meet (cream has no such edges) */
  crease?: number;
  /** pen: GLSL with `void detail(vec3 at, inout float line)`, for what is drawn by hand: an eye */
  detail?: string;
  /**
   * mesh: GLSL with `void gridOf(vec3 p, out vec2 g, out vec2 w)`: whole numbers of g are where a line runs, w is
   * how much of g there is to a pixel. `turn` and `along` (below) help with both
   */
  grid?: string;
  /** mesh: 0..1 */
  opacity?: number;
  baked?: boolean;
  uniforms?: Record<string, THREE.IUniform>;
}

const VERT = /* glsl */ `
#ifdef USE_BAKED
attribute vec4 color;
varying float vAo;
#endif
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
void main() {
  #ifdef USE_BAKED
  vAo = color.r;
  #endif
  vRest = position;
  vNv = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const HEAD = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
uniform vec3 uPaperD;
uniform vec3 uPaperL;
uniform vec3 uLineD;
uniform vec3 uLineL;
uniform vec3 uSunV;
uniform vec3 uFillV;
uniform float uPx;
uniform float uAppear;
uniform vec4 uCut;
uniform vec4 uBeam;
uniform float uBeamK;
uniform vec3 uBeamColor;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
#ifdef USE_BAKED
varying float vAo;
#endif
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = vec4(0.0, 57.0, 113.0, 170.0) + dot(i, vec3(1.0, 57.0, 113.0));
  vec4 a = fract(sin(h) * 43758.5453), b = fract(sin(h + 1.0) * 43758.5453);
  vec4 x = mix(a, b, f.x);
  return mix(mix(x.x, x.y, f.y), mix(x.z, x.w, f.y), f.z);
}
// how far it is to where the surface turns away from the eye (px)
float turning(vec3 n, vec3 v) {
  float nv = dot(n, v);
  return nv / max(length(vec2(dFdx(nv), dFdy(nv))), 1e-5);
}
vec3 beam(vec3 col) {
  float off = abs(dot(vPv, uBeam.xyz) + uBeam.w);
  return mix(col, uBeamColor, clamp(smoothstep(0.011, 0.004, off) + smoothstep(0.075, 0.0, off) * 0.3, 0.0, 1.0) * uBeamK);
}
`;

const PEN = /* glsl */ `
${HEAD}
uniform float uStrokes;
uniform float uCrease;
DETAIL_GLSL
// strokes along the surface: how much of a place they cover (0..1), and how far apart they are (px)
float strokes(vec3 at, vec3 dir, float cover, float gap) {
  float s = dot(at, dir) * uGrainK * ${(GRAIN_SPAN * 3).toFixed(1)} / gap + n3(at * 9.0) * 0.55;
  float w = max(length(vec2(dFdx(s), dFdy(s))), 1e-4);
  float d = abs(fract(s) * 2.0 - 1.0);
  float line = smoothstep(cover + w, cover - w, d) * smoothstep(0.0, 0.08, cover);
  // too close together to be told apart they are a grey
  return mix(line, cover, smoothstep(0.55, 1.1, w));
}
void main() {
  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;
  if (uAppear < 1.0 && grainOf(vRest) > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv), v = normalize(-vPv);
  float ao = 1.0;
  #ifdef USE_BAKED
  ao = vAo;
  #endif
  float key = clamp((dot(n, uSunV) + 0.25) / 1.25, 0.0, 1.0);
  float lit = (0.02 + 0.94 * key + 0.1 * max(dot(n, uFillV), 0.0)) * ao;
  // the hand presses harder here than there; a smaller drawing is made with finer strokes
  float hand = n3(vRest * 21.0);
  float gap = clamp(uGrainK * ${(GRAIN_SPAN * 3 * 0.0172).toFixed(4)}, 3.0, 5.4);
  float first = strokes(vRest, normalize(vec3(0.34, 0.9, -0.28)), smoothstep(0.34, 1.1, lit) * 0.62 * uStrokes * (0.72 + 0.56 * hand), gap);
  float second = strokes(vRest, normalize(vec3(-0.62, 0.7, 0.36)), smoothstep(0.74, 1.12, lit) * 0.42 * uStrokes * (0.6 + 0.8 * hand), gap * 1.13);
  // an edge: where it turns away, and where two sides meet
  float away = turning(n, v) / uPx;
  float wide = 0.75 + 0.9 * hand;
  float edge = 1.0 - smoothstep(wide - 0.5, wide + 0.6, away);
  float bend = length(vec2(length(dFdx(n)), length(dFdy(n)))) * uPx;
  edge = max(edge, smoothstep(0.3, 0.62, bend) * 0.85 * uCrease);
  vec3 paper = mix(uPaperD, uPaperL, th);
  vec3 line = mix(uLineD, uLineL, th);
  float drawn = max(edge, max(first, second * 0.9));
  #ifdef DETAIL
  detail(vRest, drawn);
  #endif
  vec3 col = mix(paper, line, drawn);
  gl_FragColor = vec4(beam(col), 1.0);
  #include <colorspace_fragment>
}
`;

const MESH = /* glsl */ `
${HEAD}
uniform float uOpacity;
// an angle and a length, each with how much of it there is to a pixel (from what is smooth: an angle jumps where it begins again)
vec2 turn(float a, float b, vec2 da, vec2 db) { return vec2(atan(a, b), length(b * da - a * db) / max(a * a + b * b, 1e-6)); }
vec2 along(float a) { return vec2(a, length(vec2(dFdx(a), dFdy(a)))); }
GRID_GLSL
void main() {
  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;
  if (uAppear < 1.0 && grainOf(vRest) > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv), v = normalize(-vPv);
  float ao = 1.0;
  #ifdef USE_BAKED
  ao = vAo;
  #endif
  // clay, plainly lit
  float key = clamp((dot(n, uSunV) + 0.4) / 1.4, 0.0, 1.0);
  float lit = (0.18 + 0.82 * key) * mix(0.5, 1.0, ao);
  vec3 col = mix(uPaperD, uPaperL, th) * lit;
  vec3 line = mix(uLineD, uLineL, th);
  #ifdef GRID
  vec2 g, w;
  gridOf(vRest, g, w);
  w = max(w, 1e-5);
  vec2 far = abs(fract(g + 0.5) - 0.5) / w / uPx;
  // lines that stand too close together thin out
  vec2 room = smoothstep(vec2(0.42), vec2(0.16), w * uPx);
  vec2 l = (1.0 - smoothstep(vec2(0.1), vec2(0.9), far)) * room;
  float dot_ = (1.0 - smoothstep(0.9, 1.7, length(far))) * room.x * room.y;
  col = mix(col, line, max(max(l.x, l.y) * uOpacity, dot_));
  #endif
  float away = turning(n, v) / uPx;
  col = mix(col, line, (1.0 - smoothstep(0.4, 1.4, away)) * uOpacity);
  gl_FragColor = vec4(beam(col), 1.0);
  #include <colorspace_fragment>
}
`;

export function createDraft(kind: 'pen' | 'mesh', o: DraftOpts): THREE.ShaderMaterial {
  const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
  const defines: Record<string, string> = {};
  if (o.baked) defines.USE_BAKED = '';
  if (o.grid) defines.GRID = '';
  if (o.detail) defines.DETAIL = '';
  return new THREE.ShaderMaterial({
    name: `stage:${kind}`,
    defines,
    uniforms: {
      ...envUniforms(),
      ...grainUniforms(),
      uPaperD: color(o.paper[0]),
      uPaperL: color(o.paper[1]),
      uLineD: color(o.line[0]),
      uLineL: color(o.line[1]),
      uSunV: SHARED.uSunV,
      uFillV: SHARED.uFillV,
      uPx: SHARED.uPx,
      uAppear: { value: 1 },
      uStrokes: { value: o.strokes ?? 1 },
      uCrease: { value: o.crease ?? 1 },
      uOpacity: { value: o.opacity ?? 0.8 },
      uCut: { value: new THREE.Vector4(0, 0, 0, -1) },
      uBeam: { value: new THREE.Vector4() },
      uBeamK: { value: 0 },
      uBeamColor: { value: new THREE.Color('#1E9A57') },
      ...o.uniforms,
    },
    vertexShader: VERT,
    fragmentShader: kind === 'pen' ? PEN.replace('DETAIL_GLSL', o.detail ?? '') : MESH.replace('GRID_GLSL', o.grid ?? ''),
  });
}
