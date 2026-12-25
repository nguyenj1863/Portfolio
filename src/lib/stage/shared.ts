import * as THREE from 'three';
import { ENV, type Env } from './palette';

/**
 * Uniforms every stage material shares by reference, and the GLSL they all
 * include. The engine writes them once a frame.
 *
 * Theme and the halftone wave: a scene change flips the environment between
 * dark (0) and light (1) through a field of circles that grows across the
 * screen. Every material that has an environment colour (the room, the plinth,
 * the letters, the sculptures) asks `envAt` for its fragment's theme, so the
 * whole frame turns over together, dot by dot.
 */

const lin = (hex: string) => new THREE.Color(hex);

function pair(key: keyof Env) {
  return { d: { value: lin(ENV.dark[key]) }, l: { value: lin(ENV.light[key]) } };
}

export const COLORS = {
  bg: pair('bg'),
  grid: pair('grid'),
  ink: pair('ink'),
  letter: pair('letter'),
  letterSide: pair('letterSide'),
  plinth: pair('plinth'),
  plinthEdge: pair('plinthEdge'),
};

export const SHARED = {
  /** device pixels per CSS pixel */
  uPx: { value: 1 },
  /** drawing buffer size in device pixels */
  uRes: { value: new THREE.Vector2(1, 1) },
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
};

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
