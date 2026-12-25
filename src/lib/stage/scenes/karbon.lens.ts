import * as THREE from 'three';
import { ENV_GLSL, envUniforms } from '../shared';
import { createInkMaterial, grainUniforms, INK_PAPER } from '../stipple/ink';
import type { Passage } from './karbon.page';

/**
 * Karbon's page and the lens in front of it. To the naked eye the page is a
 * poor scan: grey lines, headings that fall apart into dots. The lens finds
 * the same print in full, larger, and marks what answers a question.
 *
 * Both materials read one print and one set of marks, so what is green under
 * the lens is green on the page.
 */

const MARKS = 3;

const PRINT_GLSL = /* glsl */ `
uniform sampler2D uText;
// left, bottom, right, top of what can be marked, how far the marker has run, and the line to the slip
uniform vec4 uRect[${MARKS}];
uniform float uMark[${MARKS}];
uniform float uLink[${MARKS}];
uniform vec3 uGreen;
/** 0..1: a marker's stroke, a little uneven along its edges */
float marked(vec2 uv) {
  float k = 0.0;
  vec2 aa = fwidth(uv);
  for (int i = 0; i < ${MARKS}; i++) {
    vec4 r = uRect[i];
    float wave = 0.0009 * sin(uv.x * 23.0 + float(i) * 2.0) + 0.0004 * sin(uv.x * 61.0);
    float to = mix(r.x, r.z + 0.002 * sin(uv.y * 210.0), uMark[i]);
    float in_ = smoothstep(r.x - aa.x, r.x + aa.x, uv.x) * smoothstep(to + aa.x, to - aa.x, uv.x);
    in_ *= smoothstep(r.y + wave - aa.y, r.y + wave + aa.y, uv.y) * smoothstep(r.w + wave + aa.y, r.w + wave - aa.y, uv.y);
    k = max(k, in_ * step(0.001, uMark[i]));
  }
  return k;
}
/** the thin line from what is marked to the edge the slip comes out of */
float linked(vec2 uv) {
  float k = 0.0;
  float aa = fwidth(uv.y);
  for (int i = 0; i < ${MARKS}; i++) {
    vec4 r = uRect[i];
    float y = (r.y + r.w) * 0.5;
    float to = mix(r.z, 1.0, uLink[i]);
    k = max(k, step(r.z, uv.x) * step(uv.x, to) * smoothstep(0.0022 + aa, 0.0022 - aa * 0.2, abs(uv.y - y)) * step(0.001, uLink[i]));
  }
  return k;
}
`;

export interface Marks {
  uRect: { value: THREE.Vector4[] };
  uMark: { value: number[] };
  uLink: { value: number[] };
}

export function createMarks(passages: Passage[], page: { w: number; h: number }): Marks {
  return {
    uRect: { value: passages.map((p) => new THREE.Vector4(p.box[0] / page.w, 1 - p.box[3] / page.h, p.box[2] / page.w, 1 - p.box[1] / page.h)) },
    uMark: { value: passages.map(() => 0) },
    uLink: { value: passages.map(() => 0) },
  };
}

/** the shadow the glass throws on the page: its middle, the end of its handle (both on the page, m from its middle and from where it stands up), and how much of it there is */
export interface Cast {
  uAt: { value: THREE.Vector4 };
  uCast: { value: number };
}

export function createPage(text: THREE.Texture, marks: Marks, cast: Cast, size: { w: number; h: number; foot: number; rim: number }) {
  return createInkMaterial(
    {
      ...INK_PAPER,
      soft: 0.2,
      baked: true,
      mapped: true,
      paint: /* glsl */ `
${PRINT_GLSL}
uniform vec4 uAt;
uniform float uCast;
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  if (vFace < -0.2) return;
  float ink = 1.0 - texture2D(uText, vMap).g;
  float wide = 1.0 - texture2D(uText, vMap, 2.6).g;
  float t = grainOf(at);
  // what is large breaks up into dots, what is small runs together into grey
  float big = smoothstep(0.5, 0.95, wide);
  float dark = mix(ink * 0.8, inkedAt(ink * 0.86, t, at), big);
  hi = mix(hi, uGreen, marked(vMap) * 0.72);
  hi = mix(hi, vec3(0.012, 0.016, 0.014), dark);
  hi = mix(hi, vec3(0.008, 0.226, 0.073), linked(vMap));
  // the glass stands between this and the light
  vec2 p = vec2((vMap.x - 0.5) * ${size.w.toFixed(4)}, vMap.y * ${size.h.toFixed(4)} - ${size.foot.toFixed(4)});
  float ring = abs(length(p - uAt.xy) - ${size.rim.toFixed(4)}) - 0.022;
  vec2 to = normalize(uAt.zw - uAt.xy);
  float grip = seg(p, uAt.xy + to * ${size.rim.toFixed(4)}, uAt.zw) - 0.036;
  float d = min(ring, grip);
  covered = 1.0 - uCast * 0.62 * smoothstep(0.034, -0.03, d);
}
`,
    },
    { uText: { value: text }, uGreen: { value: new THREE.Color('#65D994') }, ...marks, ...cast },
  );
}

const VERT = /* glsl */ `
uniform mat4 uPage;
varying vec3 vP;
varying vec3 vE;
varying vec3 vC;
varying vec2 vL;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  vL = position.xy;
  vP = (uPage * modelMatrix * vec4(position, 1.0)).xyz;
  vC = (uPage * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vE = (uPage * vec4(cameraPosition, 1.0)).xyz;
  vNv = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${PRINT_GLSL}
uniform float uRim;
uniform float uAppear;
varying vec3 vP;
varying vec3 vE;
varying vec3 vC;
varying vec2 vL;
varying vec3 vNv;
varying vec3 vPv;
vec2 onPage(vec3 p) { vec3 d = p - vE; return p.xy - d.xy * (p.z / min(d.z, -1e-3)); }
void main() {
  float th = envAt(gl_FragCoord.xy);
  float r = length(vL) / uRim;
  vec3 col = vec3(1.0);
  float a = 0.0;
  if (vE.z > 0.05 && vP.z < vE.z) {
    vec2 q = onPage(vP);
    vec2 c = onPage(vC);
    // stronger in the middle, bending away toward the rim
    float zoom = mix(1.75, 1.4, smoothstep(0.86, 1.0, r));
    q = c + (q - c) / zoom;
    vec2 uv = vec2(q.x / PAGE_W + 0.5, (q.y + PAGE_FOOT) / PAGE_H);
    vec2 in_ = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    a = in_.x * in_.y;
    float ink = 1.0 - texture2D(uText, uv, -0.6).g;
    col = mix(vec3(0.985, 0.98, 0.962), uGreen, marked(uv) * 0.95);
    col = mix(col, vec3(0.008, 0.012, 0.01), smoothstep(0.05, 0.92, ink));
    col = mix(col, vec3(0.008, 0.226, 0.073), linked(uv));
    // the rim takes some light away
    col *= 1.0 - 0.34 * smoothstep(0.86, 1.0, r);
  }
  // the glass itself: a window in it, and a thin bright line along its edge
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  vec2 g = vL / uRim;
  float arc = smoothstep(0.045, 0.0, abs(length(g) - 0.84)) * smoothstep(0.55, 0.95, dot(normalize(g + 1e-4), normalize(vec2(-0.75, 0.66))));
  float shine = arc * 0.8 + pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 3.0) * 0.35;
  vec3 glass = mix(vec3(0.75), vec3(0.2), th);
  float thin = 0.05 + 0.12 * smoothstep(0.8, 1.0, r);
  col = mix(mix(glass, col, a), vec3(1.0), clamp(shine, 0.0, 1.0));
  gl_FragColor = vec4(col, clamp(max(a, thin) + shine, 0.0, 1.0) * uAppear);
  #include <colorspace_fragment>
}
`;

/** the lens: it shows the page behind it, larger */
export function createLens(text: THREE.Texture, marks: Marks, size: { w: number; h: number; foot: number; rim: number }) {
  return new THREE.ShaderMaterial({
    name: 'stage:lens',
    uniforms: {
      ...envUniforms(),
      ...grainUniforms(),
      uText: { value: text },
      uGreen: { value: new THREE.Color('#65D994') },
      ...marks,
      uPage: { value: new THREE.Matrix4() },
      uRim: { value: size.rim },
      uAppear: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { PAGE_W: size.w.toFixed(4), PAGE_H: size.h.toFixed(4), PAGE_FOOT: size.foot.toFixed(4) },
    transparent: true,
    depthWrite: false,
  });
}
