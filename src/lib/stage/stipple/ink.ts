import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms } from '../shared';
import { GRAIN, GRAIN_SPAN, grainVolume } from './grain.ts';

/**
 * How the sculptures are drawn: like a pen illustration of a solid thing.
 *
 * Where light falls a surface is plain and calm. Where it turns away, dots
 * gather (grain.ts), more and then larger, until the deepest shade is solid.
 * So the dots only ever say one thing, how much light there is, and that is
 * what gives a shape its volume. Dark things are drawn the other way round:
 * plain and dark, with light dots only where they catch the light.
 *
 * A flat wall is as light all over: dots on it would be noise, so it has a
 * plain tone, and dots only where a corner or an edge makes it darker.
 *
 * The outline is part of the same drawing: on a light page the shade closes up
 * toward the edge, on a dark one the edge catches a little light, so a shape
 * stands out from the page without a line round it.
 */

let block: THREE.Data3DTexture | null = null;
/** the dots, made once for all surfaces (the stage asks for them ahead, while the card still builds the first shaders) */
export function grainTexture() {
  if (!block) {
    block = new THREE.Data3DTexture(grainVolume(), GRAIN, GRAIN, GRAIN);
    block.format = THREE.RedFormat;
    block.type = THREE.UnsignedByteType;
    block.minFilter = block.magFilter = THREE.LinearFilter;
    block.wrapS = block.wrapT = block.wrapR = THREE.RepeatWrapping;
    block.unpackAlignment = 1;
    block.needsUpdate = true;
  }
  return block;
}

/** CSS px between two dots (about: a surface cuts them at all depths) */
const DOT_GAP = 3;

/** how large a CSS pixel is where the sculptures stand (m): the dots keep their size on the screen */
export function setGrain(metresPerPx: number) {
  SHARED.uGrainK.value = 1 / (GRAIN_SPAN * DOT_GAP * metresPerPx);
}

/** `inked(shade, at)`: how much ink a place has. shade 0 light to 1 full shadow, at: its place on the thing itself (m) */
export const GRAIN_GLSL = /* glsl */ `
uniform sampler3D uGrain;
uniform float uGrainK;
const mat3 GRAIN_TURN = mat3(0.548286, 0.751586, -0.366743, -0.238302, 0.560765, 0.792941, 0.801620, -0.347363, 0.486564);
float grainOf(vec3 at) { return texture(uGrain, GRAIN_TURN * at * uGrainK).r; }
float inkedAt(float shade, float t, vec3 at) {
  float w = clamp(length(vec2(dFdx(t), dFdy(t))) * 0.62, 0.015, 0.3);
  float dots = smoothstep(t - w, t + w, shade * (1.0 + 2.0 * w) - w);
  // further away than dots can be told apart they are a grey
  float far = length(fwidth(at)) * uGrainK * ${GRAIN_SPAN.toFixed(1)};
  return mix(dots, shade, smoothstep(0.9, 1.7, far));
}
float inked(float shade, vec3 at) { return inkedAt(shade, grainOf(at), at); }
`;

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

export interface InkOpts {
  /** its colour in the light, on a dark page and on a light one */
  light: Pair;
  /** and what its shadows are drawn with */
  dark: Pair;
  /** a dark thing: the dots are the light on it */
  night?: boolean;
  /** 0..1: how light it is itself; the darker, the sooner its shadows close up */
  tone?: number;
  /** the shade begins below `from` and is complete at `to` (0..1 of the light there can be) */
  from?: number;
  to?: number;
  /** 0..1: how much of the shade is a plain tone under the dots (cream, cloth: things without an edge to their shadows) */
  soft?: number;
  /** 0..1: how much paler the first dots are than those in full shade (nothing: all alike) */
  pale?: number;
  /** a shine */
  gloss?: number;
  /** 0..1: it mirrors the room in bands (steel) */
  metal?: number;
  /** how deep baked occlusion goes */
  ao?: number;
  /** all of it is shaded in plain tones, like a flat wall: for many small things close together */
  plain?: boolean;
  /** the edge: how much it closes up on a light page, and lights up on a dark one */
  edge?: number;
  /** the mesh carries occlusion, tone and paints in its vertex colours (kit.py) */
  baked?: boolean;
  /** the colours of details with a paint of their own */
  paints?: Pair[];
  twoSided?: boolean;
  /** GLSL with `void deform(inout vec3 p, inout vec3 n)`, for things that change their shape; the dots go with it (vBaked can be changed there too) */
  deform?: string;
  /**
   * GLSL with `void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss)`:
   * colours by place (at: on the thing itself, m). It may also set `covered` (1: nothing between it and the light)
   */
  paint?: string;
  /** `paint` can read the mesh's texture coordinates (`vMap`) and which way its face looked at rest (`vFace`, z) */
  mapped?: boolean;
  /** the thing stands this much larger than it was made: its dots don't */
  scale?: number;
  /** a line of light can run over it: uBeam is its plane (in the camera's frame), uBeamK how bright it is, uBeamColor its colour */
  beam?: boolean;
  /** it ends at a plane (uCut, in the camera's frame): what is on the side its normal points to isn't drawn */
  cut?: boolean;
  /** uniforms of the scene's own */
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
#ifdef MAPPED
varying vec2 vMap;
varying float vFace;
#endif
#ifdef DEFORM
DEFORM_GLSL
#endif
void main() {
  vec3 p = position;
  vec3 n = normal;
  vRest = position * uUnit;
  #ifdef MAPPED
  vMap = uv;
  vFace = normal.z;
  #endif
  #ifdef USE_BAKED
  vBaked = color.rg;
  #endif
  #ifdef DEFORM
  deform(p, n);
  #endif
  #ifdef PAINTED
  vPaint = int((1.0 - color.a) * 8.0 + 0.5);
  #endif
  #ifdef USE_INSTANCING
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vNv = normalMatrix * (mat3(instanceMatrix) * n);
  // copies don't share their dots
  vRest = (mat3(instanceMatrix) * position) * uUnit + instanceMatrix[3].xyz * 1.7;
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
uniform vec3 uHiD;
uniform vec3 uHiL;
uniform vec3 uLoD;
uniform vec3 uLoL;
uniform vec3 uSunV;
uniform vec3 uFillV;
uniform vec3 uRimV;
uniform float uTone;
uniform vec2 uSpan;
uniform float uSoft;
uniform float uPale;
uniform float uGloss;
uniform float uMetal;
uniform float uAo;
uniform float uEdge;
uniform float uAppear;
uniform float uTint;
uniform vec3 uTintColor;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
#ifdef USE_BAKED
varying vec2 vBaked;
#endif
#ifdef PAINTED
uniform vec3 uPaintD[PAINTED];
uniform vec3 uPaintL[PAINTED];
flat varying int vPaint;
#endif
#ifdef MAPPED
varying vec2 vMap;
varying float vFace;
#endif
float covered = 1.0;
#ifdef BEAM
uniform vec4 uBeam;
uniform float uBeamK;
uniform vec3 uBeamColor;
#endif
#ifdef CUT
uniform vec4 uCut;
#endif
#ifdef PRINT
PRINT_GLSL
#endif
// (nearly none is none: a few dots on a plain surface would be dirt)
float shadeOf(float lit) { return max(0.0, 1.0 - smoothstep(uSpan.y, uSpan.x, lit) - 0.055) / 0.945; }
void main() {
  #ifdef CUT
  if (dot(vPv, uCut.xyz) + uCut.w > 0.0) discard;
  #endif
  float t = grainOf(vRest);
  // it gathers out of its own dots
  if (uAppear < 1.0 && t > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  // how flat it is here: by how much it turns for each metre
  #ifdef PLAIN
  const float wall = 1.0;
  #else
  float wall = 1.0 - smoothstep(0.7, 2.0, length(fwidth(n)) / max(length(fwidth(vPv)), 1e-5));
  #endif
  #ifdef TWO_SIDED
  if (!gl_FrontFacing) n = -n;
  #endif
  vec3 v = normalize(-vPv);
  float turned = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  float ao = 1.0;
  float tone = uTone;
  #ifdef USE_BAKED
  ao = mix(1.0, vBaked.r, uAo);
  tone *= vBaked.g;
  #endif
  vec3 hi = mix(uHiD, uHiL, th);
  vec3 lo = mix(uLoD, uLoL, th);
  float gloss = uGloss;
  float soft = uSoft;
  #ifdef PAINTED
  if (vPaint > 0) {
    hi = mix(uPaintD[vPaint - 1], uPaintL[vPaint - 1], th);
    lo = mix(hi * 0.16, lo, 0.35);
  }
  #endif
  hi = mix(hi, uTintColor, uTint);
  #ifdef PRINT
  paint(vRest, th, hi, lo, soft, gloss);
  #endif

  float key = clamp((dot(n, uSunV) + 0.3) / 1.3, 0.0, 1.0);
  float lit = 0.06 + 0.9 * key + 0.16 * max(dot(n, uFillV), 0.0);
  if (uMetal > 0.0) {
    // the room in it: a dark floor, a bright horizon, grey walls and a window high on the left
    vec3 r = reflect(-v, n);
    float y = r.y + 0.12 * r.x;
    float room = smoothstep(-0.16, 0.06, y) * (1.0 - 0.62 * smoothstep(0.1, 0.5, y));
    float window = smoothstep(0.42, 0.62, y) * smoothstep(0.34, 0.12, abs(r.x + 0.3));
    lit = mix(lit, 0.05 + 0.92 * max(room, window), uMetal);
  }
  float plain = shadeOf(lit * tone);
  lit *= ao * covered;
  float rim = turned * turned * turned;
  lit -= rim * uEdge * th;
  lit += rim * uEdge * (1.0 - th) * (0.35 + 0.9 * max(dot(n, uRimV), 0.0));
  lit *= tone;
  float shade = shadeOf(lit);
  #ifdef NIGHT
  // plain and dark, a little lighter toward the light; dots only where it is caught
  float light = (1.0 - shade) * 0.94;
  vec3 body = mix(lo, hi, min(1.0, soft * smoothstep(0.3, 1.0, lit) + wall * light * 0.4));
  light *= 1.0 - wall;
  vec3 col = mix(body, hi, inkedAt(light, t, vRest));
  #else
  float corner = max(0.0, shade - plain) / max(0.25, 1.0 - plain);
  float ink = inkedAt(mix(shade, corner, wall) * 0.985, t, vRest);
  // a breath of tone under the dots, so a surface curves before the first of them; walls have all of theirs that way
  vec3 body = mix(hi, lo, max(soft * clamp(1.05 - lit, 0.0, 1.0), wall * plain * (0.12 + 0.72 * plain)));
  vec3 col = mix(body, mix(lo, body, uPale * (1.0 - smoothstep(0.12, 0.9, shade))), ink);
  #endif
  if (gloss > 0.0) {
    float s = pow(max(dot(n, normalize(uSunV + v)), 0.0), 70.0);
    col = mix(col, vec3(1.0), smoothstep(0.25, 0.6, s) * gloss);
  }
  #ifdef BEAM
  float off = abs(dot(vPv, uBeam.xyz) + uBeam.w);
  col = mix(col, uBeamColor, clamp(smoothstep(0.011, 0.004, off) + smoothstep(0.075, 0.0, off) * 0.3, 0.0, 1.0) * uBeamK);
  #endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export type InkMaterial = THREE.ShaderMaterial & { uniforms: Record<string, THREE.IUniform> };

/** the uniforms a material needs for GRAIN_GLSL */
export const grainUniforms = () => ({ uGrain: { value: grainTexture() }, uGrainK: SHARED.uGrainK });

export function createInkMaterial(o: InkOpts, own: Record<string, THREE.IUniform> = {}): InkMaterial {
  const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
  const uniforms: Record<string, THREE.IUniform> = {
    ...envUniforms(),
    ...grainUniforms(),
    uHiD: color(o.light[0]),
    uHiL: color(o.light[1]),
    uLoD: color(o.dark[0]),
    uLoL: color(o.dark[1]),
    uSunV: SHARED.uSunV,
    uFillV: SHARED.uFillV,
    uRimV: SHARED.uRimV,
    uTone: { value: o.tone ?? 1 },
    uSpan: { value: new THREE.Vector2(o.from ?? 0.62, o.to ?? 0.06) },
    uSoft: { value: o.soft ?? 0.14 },
    uPale: { value: o.pale ?? 0 },
    uGloss: { value: o.gloss ?? 0 },
    uMetal: { value: o.metal ?? 0 },
    uAo: { value: o.ao ?? 0.9 },
    uEdge: { value: o.edge ?? 0.5 },
    uUnit: { value: o.scale ?? 1 },
    uAppear: { value: 1 },
    uTint: { value: 0 },
    uTintColor: { value: new THREE.Color('#1c9a5b') },
    ...o.uniforms,
    ...own,
  };
  const defines: Record<string, string> = {};
  if (o.night) defines.NIGHT = '';
  if (o.plain) defines.PLAIN = '';
  if (o.baked) defines.USE_BAKED = '';
  if (o.twoSided) defines.TWO_SIDED = '';
  if (o.paints) {
    uniforms.uPaintD = { value: o.paints.map((p) => new THREE.Color(p[0])) };
    uniforms.uPaintL = { value: o.paints.map((p) => new THREE.Color(p[1])) };
    defines.PAINTED = String(o.paints.length);
  }
  if (o.deform) defines.DEFORM = '';
  if (o.paint) defines.PRINT = '';
  if (o.mapped) defines.MAPPED = '';
  if (o.beam) {
    defines.BEAM = '';
    uniforms.uBeam ??= { value: new THREE.Vector4() };
    uniforms.uBeamK ??= { value: 0 };
    uniforms.uBeamColor ??= { value: new THREE.Color('#65D994') };
  }
  if (o.cut) {
    defines.CUT = '';
    uniforms.uCut ??= { value: new THREE.Vector4() };
  }
  return new THREE.ShaderMaterial({
    name: 'stage:ink',
    uniforms,
    defines,
    vertexShader: o.deform ? VERT.replace('DEFORM_GLSL', o.deform) : VERT.replace('DEFORM_GLSL', ''),
    fragmentShader: FRAG.replace('PRINT_GLSL', o.paint ?? ''),
    side: o.twoSided ? THREE.DoubleSide : THREE.FrontSide,
  }) as InkMaterial;
}

/** white paper, on a dark page and on a light one */
export const INK_PAPER = { light: ['#F1F0EA', '#FDFCF9'], dark: ['#101311', '#171A18'] } satisfies { light: Pair; dark: Pair };

/** a sheet with something printed on its front; its back is blank, or has a print of its own */
export function createPaperMaterial(front: THREE.Texture, o: Partial<InkOpts> & { back?: THREE.Texture } = {}, own: Record<string, THREE.IUniform> = {}) {
  const { back, ...rest } = o;
  return createInkMaterial(
    {
      ...INK_PAPER,
      soft: 0.2,
      mapped: true,
      paint: /* glsl */ `
uniform sampler2D uFront;
${back ? 'uniform sampler2D uBack;' : ''}
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  if (vFace > 0.3) hi *= texture2D(uFront, vMap).rgb;
  ${back ? 'else if (vFace < -0.3) hi *= texture2D(uBack, vMap).rgb;' : ''}
}
`,
      ...rest,
    },
    { uFront: { value: front }, ...(back ? { uBack: { value: back } } : {}), ...own },
  );
}
