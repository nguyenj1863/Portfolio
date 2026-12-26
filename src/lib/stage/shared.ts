import * as THREE from 'three';
import { ENV, type Env } from './palette';

/**
 * Uniforms every stage material shares by reference, and the GLSL they all
 * include. The engine writes them once a frame.
 *
 * Theme: every entry is dark (0) or light (1), and between two of them the
 * room turns over with the plate, like the two sets on a theatre's revolve.
 * What belongs to the next one opens like a fan round the plate's axis, from
 * its right-hand side to its left (space.ts, drive.ts). Every material that has
 * an environment colour (the room, the plate, the letters, the sculptures)
 * asks `envAt` for its fragment's theme, so everything that stands at the same
 * place turns over at the same moment.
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
  /** how far the fan is open, and how soft its edge is to either side (rad) */
  uFan: { value: new THREE.Vector2(0, 0.05) },
  /** from a fragment (device px, and its depth) to where that is in the room */
  uFromWindow: { value: new THREE.Matrix4() },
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

/** for a vertex shader, which knows its place in the room */
export const ENV_PLACE_GLSL = /* glsl */ `
uniform float uThemeA;
uniform float uThemeB;
uniform vec2 uFan;
// 0 = dark, 1 = light, at a place in the room
float envIn(vec3 p) {
  if (abs(uThemeA - uThemeB) < 0.001) return uThemeA;
  return mix(uThemeB, uThemeA, smoothstep(uFan.x - uFan.y, uFan.x + uFan.y, atan(abs(p.z), p.x)));
}
`;

export const ENV_GLSL = /* glsl */ `
${ENV_PLACE_GLSL}
uniform mat4 uFromWindow;
// and for this fragment
float envAt(vec2 frag) {
  if (abs(uThemeA - uThemeB) < 0.001) return uThemeA;
  vec4 p = uFromWindow * vec4(frag, gl_FragCoord.z, 1.0);
  return envIn(p.xyz / p.w);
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
    uFan: SHARED.uFan,
    uFromWindow: SHARED.uFromWindow,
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
