import * as THREE from 'three';
import { ENV, type Env } from './palette';

/**
 * Uniforms every stage material shares by reference, and the GLSL they all
 * include. The engine writes them once a frame.
 *
 * Theme and the halftone wave: a scene change flips the environment between
 * dark (0) and light (1) through a field of circles that grows across the
 * screen. Every material that has an environment colour (the room, the plinth,
 * the letters, the paper behind dots, the dots themselves) asks `envAt` for its
 * fragment's theme, so the whole frame turns over together, dot by dot.
 */

const lin = (hex: string) => new THREE.Color(hex);

function pair(key: keyof Env) {
  return { d: { value: lin(ENV.dark[key]) }, l: { value: lin(ENV.light[key]) } };
}

export const COLORS = {
  bg: pair('bg'),
  grid: pair('grid'),
  paper: pair('paper'),
  ink: pair('ink'),
  letter: pair('letter'),
  letterSide: pair('letterSide'),
  plinth: pair('plinth'),
  plinthEdge: pair('plinthEdge'),
  accent: pair('accent'),
  matcha: pair('matcha'),
};

export const SHARED = {
  uTime: { value: 0 },
  /** device pixels per CSS pixel */
  uPx: { value: 1 },
  /** drawing buffer size in device pixels */
  uRes: { value: new THREE.Vector2(1, 1) },
  /** device pixels per world unit at view depth 1 (projection[1][1] × height / 2) */
  uProj: { value: 1 },
  uThemeA: { value: 0 },
  uThemeB: { value: 0 },
  /** xy: where the wave starts (device px), z: how far its front has travelled (px), w: width of its band (px) */
  uWave: { value: new THREE.Vector4(0, 0, 0, 1) },
  uWaveDir: { value: new THREE.Vector2(-0.8, -0.6) },
  uWaveCell: { value: 22 },
  /** light directions in view space (written each frame from the world ones) */
  uKeyV: { value: new THREE.Vector3(0, 0, 1) },
  uFillV: { value: new THREE.Vector3(0, 0, 1) },
  uRimV: { value: new THREE.Vector3(0, 0, -1) },
  /** the light the sculptures are drawn by (stipple/ink.ts): more from the front than the letters' */
  uSunV: { value: new THREE.Vector3(0, 0, 1) },
  /** blocks of dots to a metre (stipple/grain.ts) */
  uGrainK: { value: 5 },
  /** global stipple controls */
  uDensity: { value: 1 },
  uDot: { value: 1.55 },
  uGap: { value: 1.6 },
  /** reduced motion: idle wobble and drift scaled down */
  uMotion: { value: 1 },
  /** the intro: dots assemble out of this one point (world) instead of from a scatter */
  uBurst: { value: 0 },
  uBurstFrom: { value: new THREE.Vector3() },
  /** how far the loosest dots trail behind while the stage travels (room units) */
  uLag: { value: new THREE.Vector3() },
  /** a poke that travels over a sculpture's surface: where it started (room) and seconds since (negative: none) */
  uPoke: { value: new THREE.Vector4(0, 0, 0, -1) },
  uPokeK: { value: 1 },
};

/**
 * GLSL for what stands on, or is part of, a floor in many pieces that go up
 * and down by themselves (GreenShift's neighbourhoods). `aTile` says which
 * piece it belongs to (-1: none), and one texel of `uTiles` holds that piece's
 * state: how far it is lifted (m), how much of the tint it has, how brightly
 * it is lit, and how much larger than usual the things on it are.
 */
export const TILE_GLSL = /* glsl */ `
#ifdef TILED
attribute float aTile;
uniform sampler2D uTiles;
vec4 tileOf() { return aTile < -0.5 ? vec4(0.0) : texelFetch(uTiles, ivec2(int(aTile + 0.5), 0), 0); }
#endif
`;

/** where a mesh, or one of many copies of it (THREE.InstancedMesh), stands in the room, and its normals in the camera's frame */
export const PLACE_GLSL = /* glsl */ `
${TILE_GLSL}
mat4 placeOf() {
  #ifdef USE_INSTANCING
  mat4 m = modelMatrix * instanceMatrix;
  #else
  mat4 m = modelMatrix;
  #endif
  #ifdef TILED
  vec4 tile = tileOf();
  #ifdef TILE_GROWS
  m[0] *= 1.0 + tile.w;
  m[1] *= 1.0 + tile.w;
  m[2] *= 1.0 + tile.w;
  #endif
  m[3].y += tile.x;
  #endif
  return m;
}
vec3 viewNormal(vec3 n) {
  #ifdef USE_INSTANCING
  return normalize(mat3(viewMatrix) * (mat3(modelMatrix) * (mat3(instanceMatrix) * n)));
  #else
  return normalize(normalMatrix * n);
  #endif
}
`;

/** GLSL for a poke: a ring of raised surface that runs outward from where the visitor clicked */
export const POKE_GLSL = /* glsl */ `
uniform vec4 uPoke;
uniform float uPokeK;
vec3 poked(vec3 at, vec3 n) {
  if (uPoke.w < 0.0) return at;
  float d = distance(at, uPoke.xyz) - uPoke.w * 2.5;
  float k = exp(-d * d / 0.022) * exp(-uPoke.w * 3.4);
  return at + n * k * 0.07 * uPokeK;
}
`;

/** GLSL (after POKE_GLSL and PLACE_GLSL): a point of a mesh in the room, with the poke's ring running through it */
export const RIDE_GLSL = /* glsl */ `
vec3 ride(mat4 m, vec3 p, vec3 n) {
  vec3 at = (m * vec4(p, 1.0)).xyz;
  #ifdef TILED
  // the pieces of a floor only go up and down, and what stands on them goes along whole
  if (aTile < -0.5) return at;
  #ifdef USE_INSTANCING
  return at + poked(m[3].xyz, vec3(0.0, 1.0, 0.0)) - m[3].xyz;
  #else
  return poked(at, vec3(0.0, 1.0, 0.0));
  #endif
  #else
  return poked(at, normalize(mat3(m) * n));
  #endif
}
`;

/** GLSL for the intro's burst: a point leaves `from` in a fountain and lands on `target` as e goes 0 -> 1 */
export const BURST_GLSL = /* glsl */ `
uniform float uBurst;
uniform vec3 uBurstFrom;
vec3 burstPath(vec3 target, vec3 dir, float h, float e) {
  vec3 from = uBurstFrom + dir * 0.015;
  vec3 mid = mix(from, target, 0.42) + vec3(0.0, 0.3 + 0.6 * h, 0.0) + dir * (0.12 + 0.34 * h);
  return mix(mix(from, mid, e), mix(mid, target, e), e);
}
`;

/** world-space light directions (towards the light) */
export const LIGHTS = {
  key: new THREE.Vector3(-0.78, 0.66, 0.3).normalize(),
  fill: new THREE.Vector3(0.75, 0.15, 0.55).normalize(),
  rim: new THREE.Vector3(0.2, 0.35, -0.95).normalize(),
  sun: new THREE.Vector3(-0.5, 0.72, 0.52).normalize(),
};

export const ENV_GLSL = /* glsl */ `
uniform float uThemeA;
uniform float uThemeB;
uniform vec4 uWave;
uniform vec2 uWaveDir;
uniform float uWaveCell;
// 0 = dark, 1 = light, for this fragment (or point) while a halftone wave crosses the screen
float envAt(vec2 frag) {
  if (abs(uThemeA - uThemeB) < 0.001) return uThemeA;
  const float c = 0.70710678;
  vec2 p = vec2(c * frag.x - c * frag.y, c * frag.x + c * frag.y) / uWaveCell;
  vec2 cell = floor(p) + 0.5;
  vec2 q = p - cell;
  vec2 cw = cell * uWaveCell;
  vec2 centre = vec2(c * cw.x + c * cw.y, -c * cw.x + c * cw.y);
  float along = dot(centre - uWave.xy, uWaveDir);
  float k = clamp((uWave.z - along) / uWave.w, 0.0, 1.0);
  float r = k * 0.76;
  float aa = 1.2 / uWaveCell;
  float inside = k > 0.999 ? 1.0 : 1.0 - smoothstep(r - aa, r + aa, length(q));
  return mix(uThemeA, uThemeB, inside);
}
`;

/**
 * GLSL that lets a solid surface gather out of dots: at k = 0 nothing is
 * drawn, at 1 everything, and in between only the inside of growing circles.
 */
export const GATHER_GLSL = /* glsl */ `
uniform float uAppear;
void gather(vec2 frag) {
  if (uAppear >= 1.0) return;
  vec2 p = mat2(0.866, 0.5, -0.5, 0.866) * frag / 5.0;
  if (length(fract(p) - 0.5) > uAppear * 0.74) discard;
}
`;

/** the shared uniforms a material needs for ENV_GLSL */
export function envUniforms() {
  return {
    uThemeA: SHARED.uThemeA,
    uThemeB: SHARED.uThemeB,
    uWave: SHARED.uWave,
    uWaveDir: SHARED.uWaveDir,
    uWaveCell: SHARED.uWaveCell,
  };
}

/** declare `uniform vec3 <name>D; uniform vec3 <name>L;` pairs for the given colours */
export function colorUniforms(...keys: (keyof typeof COLORS)[]) {
  const out: Record<string, { value: unknown }> = {};
  let glsl = '';
  for (const k of keys) {
    const cap = k[0].toUpperCase() + k.slice(1);
    out[`u${cap}D`] = COLORS[k].d;
    out[`u${cap}L`] = COLORS[k].l;
    glsl += `uniform vec3 u${cap}D;\nuniform vec3 u${cap}L;\n`;
  }
  return { uniforms: out, glsl };
}
