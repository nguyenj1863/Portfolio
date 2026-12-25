import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from './ink';
import { WOOL_GLSL, type Pair } from './felt';
import { brushTile, CANVAS } from './brush.ts';

/**
 * Painted things: wood with a coat of paint on it, model houses, rock and
 * ground.
 *
 * The strokes (brush.ts) lie on the thing and follow it: up a wall, along a
 * plank, down a slope. A painter mixes one colour for each stroke, so a stroke
 * is one shade and one colour here as well: light and shade meet along the
 * edges of strokes, not in a smooth blend, and now and then a stroke has some
 * of a second colour in it.
 */

let canvas: THREE.DataTexture | null = null;
export function brushTexture() {
  if (!canvas) {
    canvas = new THREE.DataTexture(brushTile(), CANVAS, CANVAS, THREE.RGBAFormat, THREE.UnsignedByteType);
    canvas.wrapS = canvas.wrapT = THREE.RepeatWrapping;
    canvas.magFilter = THREE.LinearFilter;
    canvas.minFilter = THREE.LinearMipmapLinearFilter;
    canvas.generateMipmaps = true;
    canvas.anisotropy = 4;
    canvas.needsUpdate = true;
  }
  return canvas;
}

export interface OilOpts {
  /** its colour in the light, on a dark page and on a light one; and in the shade */
  light: Pair;
  dark: Pair;
  /** what some strokes have in them as well, and how much of it (0..1) */
  second?: Pair;
  broken?: number;
  /** which way a brush goes over it (nothing: up and down) */
  along?: 'x' | 'y' | 'z';
  /** m: one canvas of strokes on its surface, along them and across */
  span?: [number, number];
  /** how much every stroke is a shade of its own (0..1), and how thick the paint is */
  strokes?: number;
  relief?: number;
  /** a shine: varnish */
  gloss?: number;
  baked?: boolean;
  paints?: { light: Pair; dark: Pair }[];
  ao?: number;
  /** GLSL with `void deform(inout vec3 p, inout vec3 n)` */
  deform?: string;
  /** GLSL with `void paint(vec3 at, inout vec3 hi, inout vec3 lo)` */
  paint?: string;
  scale?: number;
  uniforms?: Record<string, THREE.IUniform>;
}

const VERT = /* glsl */ `
#ifdef USE_BAKED
attribute vec4 color;
varying vec2 vBaked;
#endif
#ifdef PAINTED
flat varying int vPaint;
#endif
uniform float uUnit;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
varying vec3 vRestN;
#ifdef DEFORM
DEFORM_GLSL
#endif
void main() {
  vec3 p = position;
  vec3 n = normal;
  vRest = position * uUnit;
  vRestN = normal;
  #ifdef USE_BAKED
  vBaked = color.rg;
  #endif
  #ifdef PAINTED
  vPaint = int((1.0 - color.a) * 8.0 + 0.5);
  #endif
  #ifdef DEFORM
  deform(p, n);
  #endif
  #ifdef USE_INSTANCING
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vNv = normalMatrix * (mat3(instanceMatrix) * n);
  vRest += instanceMatrix[3].xyz * 1.7;
  #else
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNv = normalMatrix * n;
  #endif
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
${WOOL_GLSL}
uniform sampler2D uBrush;
uniform mat3 normalMatrix;
uniform vec3 uHiD;
uniform vec3 uHiL;
uniform vec3 uLoD;
uniform vec3 uLoL;
uniform vec3 uSecondD;
uniform vec3 uSecondL;
uniform float uBroken;
uniform float uStrokes;
uniform float uRelief;
uniform float uGloss;
uniform vec2 uSpan;
uniform float uAo;
uniform float uAppear;
uniform float uTint;
uniform vec3 uTintColor;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
varying vec3 vRestN;
#ifdef USE_BAKED
varying vec2 vBaked;
#endif
#ifdef PAINTED
uniform vec3 uPaintHiD[PAINTED];
uniform vec3 uPaintHiL[PAINTED];
uniform vec3 uPaintLoD[PAINTED];
uniform vec3 uPaintLoL[PAINTED];
flat varying int vPaint;
#endif
#ifdef PRINT
PRINT_GLSL
#endif
// a side of the thing: the strokes run along \`a\`; b is across them
vec4 side(vec2 ab, vec2 off) { return texture(uBrush, ab / uSpan + off); }
void main() {
  float t = grainOf(vRest);
  if (uAppear < 1.0 && t > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  vec3 w = abs(vRestN);
  // one side for each place: where two meet, the strokes of one end over the other's
  vec3 p = vRest;
  vec3 slope = vec3(0.0);
  vec4 s;
  float near = 0.16 * (texture(uBrush, p.xz / uSpan * 0.7).g + texture(uBrush, p.zy / uSpan * 0.7).g - 1.0);
  #if ALONG == 0
  if (w.x > max(w.y, w.z) + near) { s = side(p.yz, vec2(0.31, 0.17)); slope.z = s.a - 0.5; }
  else if (w.y > w.z + near) { s = side(p.xz, vec2(0.0)); slope.z = s.a - 0.5; }
  else { s = side(p.xy, vec2(0.63, 0.41)); slope.y = s.a - 0.5; }
  #elif ALONG == 1
  if (w.y > max(w.x, w.z) * 1.25 + near) { s = side(p.xz, vec2(0.0)); slope.z = s.a - 0.5; }
  else if (w.x > w.z + near) { s = side(p.yz, vec2(0.31, 0.17)); slope.z = s.a - 0.5; }
  else { s = side(p.yx, vec2(0.63, 0.41)); slope.x = s.a - 0.5; }
  #else
  if (w.z > max(w.y, w.x) + near) { s = side(p.yx, vec2(0.31, 0.17)); slope.x = s.a - 0.5; }
  else if (w.y > w.x + near) { s = side(p.zx, vec2(0.0)); slope.x = s.a - 0.5; }
  else { s = side(p.zy, vec2(0.63, 0.41)); slope.y = s.a - 0.5; }
  #endif
  float far = smoothstep(2.0, 7.0, length(fwidth(p)) / uSpan.y * ${CANVAS.toFixed(1)});
  float ao = 1.0;
  float tone = 1.0;
  #ifdef USE_BAKED
  ao = mix(1.0, vBaked.r, uAo);
  tone = vBaked.g;
  #endif
  vec3 hi = mix(uHiD, uHiL, th);
  vec3 lo = mix(uLoD, uLoL, th);
  #ifdef PAINTED
  if (vPaint > 0) {
    hi = mix(uPaintHiD[vPaint - 1], uPaintHiL[vPaint - 1], th);
    lo = mix(uPaintLoD[vPaint - 1], uPaintLoL[vPaint - 1], th);
  }
  #endif
  #ifdef PRINT
  paint(vRest, hi, lo);
  #endif
  vec3 two = mix(uSecondD, uSecondL, th);
  float some = s.b * uBroken;
  hi = mix(hi, two, some);
  lo = mix(lo, two * 0.4, some * 0.6);
  hi = mix(hi, uTintColor, uTint);
  vec3 b = normalize(n - normalMatrix * slope * uRelief);
  float lit = woolLight(n, ao);
  // one shade to a stroke
  float mine = (s.g - 0.5) * uStrokes;
  float each = floor(lit * 5.0 + s.g) / 5.0;
  lit = mix(lit, each + 0.02, 0.6 * min(1.0, uStrokes * 1.4)) + mine * 0.2;
  // the furrows in the paint catch the light
  lit += (woolLight(b, 1.0) - woolLight(n, 1.0)) * 0.9 * (1.0 - far);
  vec3 col = mix(lo, hi, clamp(lit, 0.0, 1.0)) * tone;
  col *= 1.0 + mine * 0.14 + (s.r - 0.62) * 0.18 * (1.0 - far);
  if (uGloss > 0.0) {
    float h = pow(max(dot(b, normalize(uSunV + v)), 0.0), 38.0);
    col += vec3(1.0, 0.97, 0.92) * h * uGloss * 0.5;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createOil(o: OilOpts, own: Record<string, THREE.IUniform> = {}) {
  const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
  const second = o.second ?? o.light;
  const uniforms: Record<string, THREE.IUniform> = {
    ...envUniforms(),
    ...grainUniforms(),
    uBrush: { value: brushTexture() },
    uHiD: color(o.light[0]),
    uHiL: color(o.light[1]),
    uLoD: color(o.dark[0]),
    uLoL: color(o.dark[1]),
    uSecondD: color(second[0]),
    uSecondL: color(second[1]),
    uBroken: { value: o.broken ?? (o.second ? 0.5 : 0) },
    uStrokes: { value: o.strokes ?? 0.8 },
    uRelief: { value: o.relief ?? 0.7 },
    uGloss: { value: o.gloss ?? 0 },
    uSpan: { value: new THREE.Vector2(...(o.span ?? [0.34, 0.9])) },
    uSunV: SHARED.uSunV,
    uFillV: SHARED.uFillV,
    uRimV: SHARED.uRimV,
    uAo: { value: o.ao ?? 1 },
    uUnit: { value: o.scale ?? 1 },
    uAppear: { value: 1 },
    uTint: { value: 0 },
    uTintColor: color('#1c9a5b'),
    ...o.uniforms,
    ...own,
  };
  const defines: Record<string, string> = { ALONG: String({ x: 0, y: 1, z: 2 }[o.along ?? 'y']) };
  if (o.baked) defines.USE_BAKED = '';
  if (o.paints) {
    defines.PAINTED = String(o.paints.length);
    const each = (pick: (p: { light: Pair; dark: Pair }) => THREE.ColorRepresentation) => ({ value: o.paints!.map((p) => new THREE.Color(pick(p))) });
    uniforms.uPaintHiD = each((p) => p.light[0]);
    uniforms.uPaintHiL = each((p) => p.light[1]);
    uniforms.uPaintLoD = each((p) => p.dark[0]);
    uniforms.uPaintLoL = each((p) => p.dark[1]);
  }
  if (o.deform) defines.DEFORM = '';
  if (o.paint) defines.PRINT = '';
  return new THREE.ShaderMaterial({
    name: 'stage:oil',
    uniforms,
    defines,
    vertexShader: VERT.replace('DEFORM_GLSL', o.deform ?? ''),
    fragmentShader: FRAG.replace('PRINT_GLSL', o.paint ?? ''),
  });
}
