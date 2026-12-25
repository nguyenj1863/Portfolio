import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from './ink';
import { fibreTile, TILE } from './fibre.ts';

/**
 * Needle felt: what everything soft on the stage is made of.
 *
 * Wool has no edge between light and shade. Light goes a little way round it,
 * comes out again warmer, and catches the loose fibres where the surface turns
 * away. So there are no dots here: a soft tone, a tangle of fibres (fibre.ts)
 * that only just shows on it, and a thin coat of the same fibres round the
 * outside, which is what makes the outline of a thing woollen.
 *
 * That coat is a few copies of the surface, each a little further out and
 * with fewer fibres left on it. They are drawn in one go and only near the
 * outline: where a surface faces the viewer they would only make it unclear.
 */

let tile: THREE.DataTexture | null = null;
/** the fibres, made once for everything woollen */
export function fibreTexture() {
  if (!tile) {
    tile = new THREE.DataTexture(fibreTile(), TILE, TILE, THREE.RGBAFormat, THREE.UnsignedByteType);
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.magFilter = THREE.LinearFilter;
    tile.minFilter = THREE.LinearMipmapLinearFilter;
    tile.generateMipmaps = true;
    tile.anisotropy = 4;
    tile.needsUpdate = true;
  }
  return tile;
}

/** m: one tile of fibres on a thing's surface */
const SPAN = 0.6;
/** copies of the surface in the coat; a slow machine gets by with fewer (engine.ts) */
export const COAT = { layers: 7 };

export type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

export interface FeltOpts {
  /** the wool in the light, on a dark page and on a light one */
  light: Pair;
  /** and in the shade */
  dark: Pair;
  /** how far loose fibres stand off (m) */
  nap?: number;
  /** how much its fibres show (0..1) */
  relief?: number;
  /** the mesh carries occlusion, tone and paints in its vertex colours (kit.py) */
  baked?: boolean;
  /** other wools in the same mesh, in the light and in the shade */
  paints?: { light: Pair; dark: Pair }[];
  /** how deep baked occlusion goes */
  ao?: number;
  /** GLSL with `void deform(inout vec3 p, inout vec3 n)` */
  deform?: string;
  /** GLSL with `void paint(vec3 at, inout vec3 hi, inout vec3 lo)`: wool of another colour worked into it, by place (m) */
  paint?: string;
  /** the thing stands this much larger than it was made */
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
#ifdef LAYERS
uniform float uNap;
varying float vOut;
#endif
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
  #ifdef LAYERS
  vOut = (float(gl_InstanceID) + 1.0) / LAYERS;
  p += normalize(n) * uNap * vOut / uUnit;
  #endif
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNv = normalMatrix * n;
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

/** how light reaches wool, for anything soft: \`woolLight(n, v, ao)\` is 0 in the deepest shade and about 1 in the light */
export const WOOL_GLSL = /* glsl */ `
uniform vec3 uSunV;
uniform vec3 uFillV;
uniform vec3 uRimV;
float woolLight(vec3 n, float ao) {
  float key = clamp((dot(n, uSunV) + 0.38) / 1.38, 0.0, 1.0);
  key = key * (0.45 + 0.55 * key);
  float sky = 0.5 + 0.5 * n.y;
  return (0.05 + 0.13 * sky) * (0.3 + 0.7 * ao) + 0.84 * key * (0.2 + 0.8 * ao) + 0.12 * max(dot(n, uFillV), 0.0) * ao;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
${WOOL_GLSL}
uniform sampler2D uFibre;
uniform mat3 normalMatrix;
uniform vec3 uHiD;
uniform vec3 uHiL;
uniform vec3 uLoD;
uniform vec3 uLoL;
uniform float uRelief;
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
#ifdef LAYERS
varying float vOut;
#endif
#ifdef PRINT
PRINT_GLSL
#endif
// the fibres from three sides; where two sides meet, the higher fibre is on top
vec4 fibres(vec3 at, vec3 facing, out vec3 slope) {
  vec4 x = texture(uFibre, at.zy);
  vec4 y = texture(uFibre, at.xz);
  vec4 z = texture(uFibre, at.xy);
  vec3 w = facing * facing;
  w = w * w * (0.12 + vec3(x.r, y.r, z.r));
  w /= w.x + w.y + w.z;
  slope = w.x * vec3(0.0, x.b - 0.5, x.g - 0.5) + w.y * vec3(y.g - 0.5, 0.0, y.b - 0.5) + w.z * vec3(z.g - 0.5, z.b - 0.5, 0.0);
  return x * w.x + y * w.y + z * w.z;
}
void main() {
  float t = grainOf(vRest);
  if (uAppear < 1.0 && t > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  vec3 at = vRest / ${SPAN.toFixed(3)};
  // how many fibres share a pixel: further away they are only a tone
  float far = smoothstep(1.6, 4.5, length(fwidth(at)) * ${(TILE * 0.58).toFixed(1)});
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
  hi = mix(hi, uTintColor, uTint);
  #ifdef PRINT
  paint(vRest, hi, lo);
  #endif
  vec3 slope;
  #ifdef LAYERS
  float turned = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  vec4 f = fibres(at * 0.86 + vec3(0.37, 0.61, 0.83) * vOut, vRestN, slope);
  // fewer the further out they are, and none at all where the surface looks at us
  float thin = mix(0.56, 0.9, pow(vOut, 0.62));
  float a = mix(smoothstep(thin, thin + 0.13, f.r), (1.0 - vOut) * (1.0 - vOut) * 0.62, far);
  a *= smoothstep(0.32, 0.8, turned);
  if (a < 0.02) discard;
  float lit = woolLight(normalize(n - normalMatrix * slope * uRelief), mix(ao, 1.0, 0.4 * vOut));
  float back = max(dot(n, uRimV), 0.0);
  vec3 col = mix(lo, hi, clamp(lit * 1.02 + 0.1 * vOut + back * mix(0.42, 0.1, th), 0.0, 1.0)) * tone;
  gl_FragColor = vec4(col, a);
  #else
  vec4 f = fibres(at, vRestN, slope);
  n = normalize(n - normalMatrix * slope * uRelief);
  float turned = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  float lit = woolLight(n, ao);
  // the light that goes through the fibres at the edge: on a dark page it lifts the outline, on a light one it is held back
  float edge = turned * turned * turned;
  lit += edge * mix(0.1 + 0.34 * max(dot(n, uRimV), 0.0), -0.16, th);
  // between the fibres it is darker, and no two of them are quite the same colour
  lit += (f.r - 0.577) * 0.3 * (1.0 - far) * uRelief;
  vec3 col = mix(lo, hi, clamp(lit, 0.0, 1.0));
  // what comes back out of the wool where the light ends is warmer than what went in
  float turnover = smoothstep(0.16, 0.42, lit) * smoothstep(0.78, 0.46, lit);
  col *= mix(vec3(1.0), vec3(1.035, 0.995, 0.955), turnover);
  col *= tone * (1.0 + (f.a - 0.5) * 0.1 * (1.0 - far));
  gl_FragColor = vec4(col, 1.0);
  #endif
  #include <colorspace_fragment>
}
`;

export interface Felt {
  /** the surface */
  wool: THREE.ShaderMaterial;
  /** the loose fibres round it: `coat` puts them on a mesh */
  fuzz: THREE.ShaderMaterial;
}

export function createFelt(o: FeltOpts, own: Record<string, THREE.IUniform> = {}): Felt {
  const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
  const uniforms: Record<string, THREE.IUniform> = {
    ...envUniforms(),
    ...grainUniforms(),
    uFibre: { value: fibreTexture() },
    uHiD: color(o.light[0]),
    uHiL: color(o.light[1]),
    uLoD: color(o.dark[0]),
    uLoL: color(o.dark[1]),
    uSunV: SHARED.uSunV,
    uFillV: SHARED.uFillV,
    uRimV: SHARED.uRimV,
    uNap: { value: o.nap ?? 0.016 },
    uRelief: { value: o.relief ?? 0.7 },
    uAo: { value: o.ao ?? 1 },
    uUnit: { value: o.scale ?? 1 },
    uAppear: { value: 1 },
    uTint: { value: 0 },
    uTintColor: color('#1c9a5b'),
    ...o.uniforms,
    ...own,
  };
  const defines: Record<string, string> = {};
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
  const vertexShader = VERT.replace('DEFORM_GLSL', o.deform ?? '');
  const fragmentShader = FRAG.replace('PRINT_GLSL', o.paint ?? '');
  return {
    wool: new THREE.ShaderMaterial({ name: 'stage:felt', uniforms, defines, vertexShader, fragmentShader }),
    fuzz: new THREE.ShaderMaterial({ name: 'stage:felt', uniforms, defines: { ...defines, LAYERS: COAT.layers.toFixed(1) }, vertexShader, fragmentShader, transparent: true, depthWrite: false }),
  };
}

/** the coat of loose fibres for a mesh: its own surface a few times over, drawn at once */
export function coat(mesh: THREE.Mesh, fuzz: THREE.ShaderMaterial, layers = COAT.layers) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = mesh.geometry.index;
  g.attributes = mesh.geometry.attributes;
  g.boundingSphere = mesh.geometry.boundingSphere;
  g.instanceCount = layers;
  const m = new THREE.Mesh(g, fuzz);
  m.name = `${mesh.name}:fuzz`;
  // it moves with what it lies on, and never catches a pointer
  m.raycast = () => {};
  mesh.add(m);
  return m;
}
