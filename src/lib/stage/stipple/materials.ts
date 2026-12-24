import * as THREE from 'three';
import { SHARED, ENV_GLSL, BURST_GLSL, GATHER_GLSL, POKE_GLSL, COLORS, envUniforms, colorUniforms, PLACE_GLSL, RIDE_GLSL, TILE_GLSL } from '../shared';

/**
 * The stipple look. A dotted object is drawn in up to three layers:
 *
 * - paper: the mesh itself in the environment's paper colour. It writes depth,
 *   so whatever is behind the object (the grid, its own far side, other dots)
 *   stays hidden, exactly as on a printed page;
 * - dots: points sampled on the surface (sample.ts), lit in the vertex shader.
 *   Light decides how much "ink" a point carries: on a dark page bright
 *   surfaces collect dots, on a light page shadowed ones do. A point shows when
 *   its blue-noise rank is below that ink, so tone becomes density, not noise.
 *   Density also follows distance (a receding surface keeps its screen spacing),
 *   and the silhouette collects extra dots;
 * - ink hull (optional): back faces pushed out a constant number of pixels
 *   along welded normals, for a crisp outline on hard objects.
 */

export interface StippleOpts {
  /** the spacing the points were sampled at, in the mesh's own units */
  spacing: number;
  /** surface tone 0..1 (1 = white plaster, 0.2 = black rubber) */
  albedo?: number;
  /** extra dots along the silhouette, 0..1 */
  rim?: number;
  twoSided?: boolean;
  /** 0..1: dots take the accent colour */
  accent?: number;
  /** the accent is the drink's green, not the green of things being touched */
  matcha?: boolean;
  /** dots take this colour instead of ink or accent (Chromaticity, album art) */
  color?: THREE.ColorRepresentation;
  /** transparent glass: dots gather at grazing angles and in highlights */
  glass?: boolean;
  /** glass only: the share of dots facing the eye (0.01 = clear glass, 0.1 = frosted ice) */
  haze?: number;
  /** albedo texture (sampled at the point's uv) */
  map?: THREE.Texture | null;
  /** with a map: the dots take the map's own colours and its brightness sets how many there are (album art) */
  mapColor?: boolean;
  /** how strongly baked AO darkens, 0..1 */
  ao?: number;
  /** dot size multiplier */
  size?: number;
  /** density multiplier */
  density?: number;
  /** light contrast: 1 = normal; higher = harder terminator */
  contrast?: number;
  /** the points carry a per-point tone (aTone) that multiplies the albedo */
  tone?: boolean;
  /** 0..1: every dot alike, as sampled, before any light falls on them */
  flat?: number;
  /** a record: its points lie in grooves round the z axis, which throw the light back in two wedges (with `tone`) */
  grooves?: boolean;
  /** water: the map says how far each point is from the shore, and the dots draw lines that follow it (uTide: how many, where they are) */
  tide?: boolean;
}

const POINT_VERT = /* glsl */ `
${ENV_GLSL}
${BURST_GLSL}
${POKE_GLSL}
${TILE_GLSL}
uniform vec3 uLag;
attribute float aRank;
attribute float aAo;
#ifdef USE_TONE
attribute float aTone;
#endif
uniform float uPx;
uniform vec2 uRes;
uniform float uProj;
uniform float uDot;
uniform float uGap;
uniform float uDensity;
uniform float uTime;
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform vec3 uRimV;
uniform float uSpacing;
uniform float uAlbedo;
uniform float uRimK;
uniform float uTwoSided;
uniform float uAoK;
uniform float uSizeK;
uniform float uDensK;
uniform float uContrast;
uniform float uGlass;
uniform float uHaze;
uniform float uAppear;
uniform float uScatter;
uniform float uFade;
uniform float uFlat;
#ifdef USE_MAP
uniform sampler2D uMap;
/** blur (mip level), wobble and how strongly the map's blue channel turns dots emerald */
uniform float uMapLod;
uniform float uMapWarp;
uniform float uMapAccent;
varying vec2 vUvMap;
varying float vMapAcc;
#endif
#ifdef USE_MAP_COLOR
varying vec3 vMapCol;
#endif
#ifdef TIDE
uniform vec2 uTide;
#endif
varying float vSize;
varying float vAlpha;
varying float vInk;
varying float vTheme;

float hash11(float x) { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }

void main() {
  #ifdef USE_MAP_COLOR
  vMapCol = vec3(1.0);
  #endif
  float h = hash11(aRank * 1000.0);
  // assembly: points arrive from a scattered cloud, staggered by a per-point delay
  float local = clamp((uAppear - h * 0.45) / 0.55, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - local, 3.0);
  vec3 dir = normalize(vec3(hash11(h + 1.3) - 0.5, hash11(h + 2.9) - 0.5, hash11(h + 4.1) - 0.5) + 1e-4);
  vec3 at = position;
  #ifdef TILED
  at.y += tileOf().x;
  #endif
  vec3 p = at + dir * uScatter * (1.0 - e) * (0.4 + h);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  if (uBurst > 0.0) wp.xyz = mix(wp.xyz, burstPath((modelMatrix * vec4(at, 1.0)).xyz, dir, h, e), uBurst);
  wp.xyz = poked(wp.xyz, normalize(mat3(modelMatrix) * normal));
  // on the move the loosest dots come off and trail behind like dust
  float loose = hash11(h + 7.7);
  loose *= loose * loose;
  wp.xyz -= uLag * loose * (1.0 + dir * 0.35);

  vec4 mv = viewMatrix * wp;
  vec3 n = normalize(normalMatrix * normal);
  vec3 v = normalize(-mv.xyz);
  float ndv = dot(n, v);
  if (uTwoSided > 0.5 && ndv < 0.0) { n = -n; ndv = -ndv; }

  float sc = length(vec3(modelMatrix[0]));
  float depth = max(1e-4, -mv.z);
  // pulled a little toward the eye so the dots win the depth test against their own paper
  mv.xyz += v * uSpacing * sc * 0.75;
  vec4 clip = projectionMatrix * mv;
  gl_Position = clip;
  vec2 frag = (clip.xy / clip.w * 0.5 + 0.5) * uRes;
  float th = envAt(frag);
  vTheme = th;

  float ink;
  if (uGlass > 0.5) {
    float fres = pow(1.0 - clamp(abs(ndv), 0.0, 1.0), mix(2.2, 3.0, th));
    vec3 r = reflect(-v, n);
    float spec = pow(max(dot(r, uKeyV), 0.0), 28.0) * (1.0 - th);
    ink = clamp(uHaze + fres * mix(0.95, 0.8, th) + spec * 1.2, 0.0, 1.0);
  } else {
    float k = dot(n, uKeyV);
    float key = clamp(k * uContrast * 0.5 + 0.5, 0.0, 1.0);
    key = key * key * (3.0 - 2.0 * key);
    float fill = max(dot(n, uFillV), 0.0);
    float rimL = pow(max(dot(n, uRimV), 0.0), 2.0);
    float light = 0.05 + 0.88 * key + mix(0.09, 0.16, th) * fill + 0.22 * rimL * (1.0 - th);
    light *= mix(1.0, aAo, uAoK);
    float alb = uAlbedo;
    #ifdef USE_TONE
    alb *= aTone;
    #endif
    #ifdef USE_MAP
    vec2 muv = uv;
    if (uMapWarp > 0.0) muv += uMapWarp * vec2(sin(uv.y * 21.0 + uTime * 2.6) * 0.014, sin(uv.x * 13.0 - uTime * 1.9) * 0.02);
    vec4 tx = textureLod(uMap, muv, uMapLod);
    vUvMap = muv;
    #ifdef USE_MAP_COLOR
    // brightness as the eye sees it, leaning on the strongest channel so saturated colours keep their dots
    vec3 seen = pow(max(tx.rgb, vec3(0.0)), vec3(1.0 / 2.2));
    alb *= mix(dot(seen, vec3(0.299, 0.587, 0.114)), max(seen.r, max(seen.g, seen.b)), 0.55);
    vMapCol = tx.rgb;
    #else
    alb *= tx.r;
    #endif
    vMapAcc = tx.b * uMapAccent;
    #endif
    float tone = clamp(alb * light, 0.0, 1.0);
    // on a dark page shadows fall away faster (light dots read larger and brighter than dark ones)
    #ifdef USE_MAP_COLOR
    // a printed picture keeps its middle tones
    ink = mix(pow(tone, 1.25), 1.0 - tone, th);
    #else
    ink = mix(pow(tone, 2.0), 1.0 - tone, th);
    #endif
    // silhouette reinforcement
    ink += pow(1.0 - clamp(ndv, 0.0, 1.0), 4.0) * uRimK;
    #ifdef TIDE
    // an engraver's water: lines that follow the shore, close and dark beside it, wide and pale further out
    float off = textureLod(uMap, uv, 0.0).r;
    float line = 0.5 + 0.5 * sin((sqrt(off) * uTide.x + uTide.y) * 6.28318);
    ink = mix(0.72, 0.13, smoothstep(0.0, 0.6, off)) * mix(0.16, 1.0, smoothstep(0.3, 0.8, line)) * step(0.0001, off);
    #endif
  }
  #ifdef GROOVES
  // light only comes back from where a groove runs across it, so the wedges stay where they are while the record turns
  vec3 groove = normalize(normalMatrix * vec3(-position.y, position.x, 0.0));
  float g1 = dot(groove, normalize(uKeyV + v));
  float g2 = dot(groove, normalize(uFillV + v));
  ink = aTone * (0.1 + 0.6 * pow(1.0 - g1 * g1, 20.0) + 0.24 * pow(1.0 - g2 * g2, 70.0));
  ink = mix(ink, 0.92 - 0.6 * ink, th);
  #endif
  ink = mix(clamp(ink, 0.0, 1.0), 0.5, uFlat);

  // keep the on-screen spacing: a surface that recedes or shrinks shows fewer of its points
  float gapPx = uSpacing * sc * uProj / depth;
  float want = uGap * uPx;
  float keep = clamp((gapPx * gapPx) / (want * want), 0.0, 1.0);
  float thr = ink * keep * uDensity * uDensK;
  float vis = clamp((thr - aRank) / max(0.015, thr * 0.18), 0.0, 1.0);
  // back faces of closed objects fade out before they turn away
  float face = uTwoSided > 0.5 ? 1.0 : smoothstep(-0.02, 0.1, ndv);
  vis *= face * local * uFade;
  vInk = ink;

  float size = uDot * uPx * uSizeK * (0.66 + 0.6 * ink) * mix(0.86, 1.0, th);
  float a = vis;
  if (size < 1.4) { a *= (size * size) / (1.4 * 1.4); size = 1.4; }
  vSize = size;
  vAlpha = a;
  gl_PointSize = a > 0.003 ? size + 1.0 : 0.0;
  if (a <= 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const POINT_FRAG = /* glsl */ `
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uPaperD;
uniform vec3 uPaperL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform float uAccent;
uniform vec3 uColor;
uniform float uUseColor;
#ifdef USE_MAP
varying float vMapAcc;
#endif
#ifdef USE_MAP_COLOR
varying vec3 vMapCol;
#endif
varying float vSize;
varying float vAlpha;
varying float vInk;
varying float vTheme;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vSize + 1.0);
  float a = clamp(vSize * 0.5 - d + 0.5, 0.0, 1.0) * vAlpha;
  if (a < 0.02) discard;
  vec3 ink = mix(uInkD, uInkL, vTheme);
  vec3 paper = mix(uPaperD, uPaperL, vTheme);
  vec3 acc = mix(uAccentD, uAccentL, vTheme);
  float accent = uAccent;
  #ifdef USE_MAP
  accent = max(accent, vMapAcc);
  #endif
  vec3 col = mix(ink, acc, accent);
  col = mix(col, uColor, uUseColor);
  #ifdef USE_MAP_COLOR
  col = vMapCol;
  #endif
  // dimmer dots where there is little ink: tone inside the dot pattern
  col = mix(paper, col, 0.55 + 0.45 * vInk);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

export type StippleMaterial = THREE.ShaderMaterial & {
  uniforms: Record<string, THREE.IUniform>;
};

export function createStippleMaterial(o: StippleOpts): StippleMaterial {
  const cu = colorUniforms('ink', 'paper', 'accent');
  const uniforms: Record<string, THREE.IUniform> = {
    ...envUniforms(),
    ...cu.uniforms,
    uPx: SHARED.uPx,
    uRes: SHARED.uRes,
    uProj: SHARED.uProj,
    uDot: SHARED.uDot,
    uGap: SHARED.uGap,
    uDensity: SHARED.uDensity,
    uTime: SHARED.uTime,
    uKeyV: SHARED.uKeyV,
    uFillV: SHARED.uFillV,
    uRimV: SHARED.uRimV,
    uBurst: SHARED.uBurst,
    uBurstFrom: SHARED.uBurstFrom,
    uLag: SHARED.uLag,
    uPoke: SHARED.uPoke,
    uPokeK: SHARED.uPokeK,
    uSpacing: { value: o.spacing },
    uAlbedo: { value: o.albedo ?? 0.82 },
    uRimK: { value: o.rim ?? 0.35 },
    uTwoSided: { value: o.twoSided ? 1 : 0 },
    uAoK: { value: o.ao ?? 0.85 },
    uSizeK: { value: o.size ?? 1 },
    uDensK: { value: o.density ?? 1 },
    uContrast: { value: o.contrast ?? 1.6 },
    uGlass: { value: o.glass ? 1 : 0 },
    uHaze: { value: o.haze ?? 0.015 },
    uAppear: { value: 1 },
    uScatter: { value: 0 },
    uFade: { value: 1 },
    uFlat: { value: o.flat ?? 0 },
    uAccent: { value: o.accent ?? (o.matcha ? 1 : 0) },
    ...(o.matcha ? { uAccentD: COLORS.matcha.d, uAccentL: COLORS.matcha.l } : {}),
    uColor: { value: new THREE.Color(o.color ?? '#ffffff') },
    uUseColor: { value: o.color ? 1 : 0 },
  };
  const defines: Record<string, string> = {};
  if (o.map) {
    uniforms.uMap = { value: o.map };
    uniforms.uMapLod = { value: 0 };
    uniforms.uMapWarp = { value: 0 };
    uniforms.uMapAccent = { value: 0 };
    defines.USE_MAP = '';
    if (o.mapColor) defines.USE_MAP_COLOR = '';
    if (o.tide) {
      uniforms.uTide = { value: new THREE.Vector2(9, 0) };
      defines.TIDE = '';
    }
  }
  if (o.tone) defines.USE_TONE = '';
  if (o.grooves) defines.GROOVES = '';
  const m = new THREE.ShaderMaterial({
    name: 'stage:stipple',
    uniforms,
    defines,
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
  });
  return m as StippleMaterial;
}

// ---------------------------------------------------------------------------
// Paper: the object's body in the page colour
// ---------------------------------------------------------------------------

const PAPER_VERT = /* glsl */ `
${POKE_GLSL}
varying vec3 vNv;
void main() {
  vNv = normalize(normalMatrix * normal);
  vec3 wp = poked((modelMatrix * vec4(position, 1.0)).xyz, normalize(mat3(modelMatrix) * normal));
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const PAPER_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uPaperD;
uniform vec3 uPaperL;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uKeyV;
uniform float uShade;
uniform float uOpacity;
varying vec3 vNv;
void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 paper = mix(uPaperD, uPaperL, th);
  vec3 ink = mix(uInkD, uInkL, th);
  // a whisper of form under the dots, so a sparse area still reads as a surface
  float k = 0.5 + 0.5 * dot(normalize(vNv), uKeyV);
  // blended in linear light: on a dark page a few percent of white already reads as grey, so it stays tiny there
  float shade = mix(k, 1.0 - k, th) * uShade * mix(0.04, 1.0, th);
  gl_FragColor = vec4(mix(paper, ink, shade), uOpacity);
  #include <colorspace_fragment>
}
`;

export function createPaperMaterial(opts: { shade?: number; side?: THREE.Side } = {}) {
  return new THREE.ShaderMaterial({
    name: 'stage:paper',
    uniforms: {
      ...envUniforms(),
      uPaperD: COLORS.paper.d,
      uPaperL: COLORS.paper.l,
      uInkD: COLORS.ink.d,
      uInkL: COLORS.ink.l,
      uKeyV: SHARED.uKeyV,
      uPoke: SHARED.uPoke,
      uPokeK: SHARED.uPokeK,
      uShade: { value: opts.shade ?? 0.035 },
      uOpacity: { value: 1 },
    },
    vertexShader: PAPER_VERT,
    fragmentShader: PAPER_FRAG,
    side: opts.side ?? THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 2,
  });
}

// ---------------------------------------------------------------------------
// Ink hull: outline of constant pixel width
// ---------------------------------------------------------------------------

const HULL_VERT = /* glsl */ `
${POKE_GLSL}
${PLACE_GLSL}
${RIDE_GLSL}
attribute vec3 outlineNormal;
uniform float uPx;
uniform vec2 uRes;
uniform float uWidth;
void main() {
  mat4 m = placeOf();
  vec3 wp = ride(m, position, normal);
  vec4 clip = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  vec3 nv = viewNormal(outlineNormal);
  vec4 cn = projectionMatrix * vec4(nv, 0.0);
  vec2 d = cn.xy;
  float l = length(d);
  if (l > 1e-5) clip.xy += d / l * (uWidth * uPx * 2.0 / uRes) * clip.w;
  gl_Position = clip;
}
`;

const HULL_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform float uAccent;
uniform float uOpacity;
void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 c = mix(mix(uInkD, uInkL, th), mix(uAccentD, uAccentL, th), uAccent);
  gl_FragColor = vec4(c, uOpacity);
  #include <colorspace_fragment>
}
`;

export function createHullMaterial(width = 1.2, accent = 0) {
  const c = COLORS;
  return new THREE.ShaderMaterial({
    name: 'stage:hull',
    uniforms: {
      ...envUniforms(),
      uInkD: c.ink.d,
      uInkL: c.ink.l,
      uAccentD: c.accent.d,
      uAccentL: c.accent.l,
      uAccent: { value: accent },
      uPx: SHARED.uPx,
      uRes: SHARED.uRes,
      uPoke: SHARED.uPoke,
      uPokeK: SHARED.uPokeK,
      uWidth: { value: width },
      uOpacity: { value: 1 },
    },
    vertexShader: HULL_VERT,
    fragmentShader: HULL_FRAG,
    side: THREE.BackSide,
  });
}

/**
 * Let a material follow the pieces of a moving floor (see TILE_GLSL). `tint`:
 * it is such a piece, and takes their colours (uTileColor, uLitColor); `grows`:
 * it stands on one, and changes its size with it.
 */
export function onTiles<T extends THREE.ShaderMaterial>(m: T, tiles: THREE.Texture, o: { tint?: boolean; grows?: boolean } = {}) {
  m.uniforms.uTiles = { value: tiles };
  m.defines.TILED = '';
  if (o.grows) m.defines.TILE_GROWS = '';
  if (o.tint) {
    m.defines.TILE_TINT = '';
    m.uniforms.uTileColor = { value: new THREE.Color('#7DB356') };
    m.uniforms.uLitColor = { value: new THREE.Color('#26D980') };
  }
  return m;
}

/**
 * Average the normals of coincident vertices (to 0.1 mm) so a hull doesn't
 * split at hard edges. Positions are welded through a numeric hash.
 */
export function addOutlineNormals(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  if (!pos || !nrm || geo.getAttribute('outlineNormal')) return;
  const n = pos.count;
  const q = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    q[i * 3] = Math.round(pos.getX(i) * 1e4);
    q[i * 3 + 1] = Math.round(pos.getY(i) * 1e4);
    q[i * 3 + 2] = Math.round(pos.getZ(i) * 1e4);
  }
  const group = new Int32Array(n);
  const slots = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    for (;;) {
      const j = slots.get(h);
      if (j === undefined) {
        slots.set(h, i);
        group[i] = i;
        break;
      }
      if (q[j * 3] === x && q[j * 3 + 1] === y && q[j * 3 + 2] === z) {
        group[i] = j;
        break;
      }
      h = (h + 1) >>> 0;
    }
  }
  const acc = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const g = group[i] * 3;
    acc[g] += nrm.getX(i);
    acc[g + 1] += nrm.getY(i);
    acc[g + 2] += nrm.getZ(i);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const g = group[i] * 3;
    const l = Math.hypot(acc[g], acc[g + 1], acc[g + 2]) || 1;
    out[i * 3] = acc[g] / l;
    out[i * 3 + 1] = acc[g + 1] / l;
    out[i * 3 + 2] = acc[g + 2] / l;
  }
  geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
}

// ---------------------------------------------------------------------------
// Solid: lettering, plinth, tokens, solid accents
// ---------------------------------------------------------------------------

const SOLID_VERT = /* glsl */ `
#ifdef POKED
${POKE_GLSL}
#endif
${PLACE_GLSL}
#ifdef POKED
${RIDE_GLSL}
#endif
#ifdef USE_BAKED
attribute vec4 color;
varying vec2 vBaked;
#endif
#ifdef PAINTED
flat varying int vPaint;
#endif
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPv;
#ifdef USE_UV
varying vec2 vUv;
#endif
#ifdef FLOOR
varying float vHeight;
#endif
#ifdef TILE_TINT
varying vec2 vTile;
#endif
void main() {
  mat4 m = placeOf();
  vec4 at = m * vec4(position, 1.0);
  #ifdef TILE_TINT
  vTile = tileOf().yz;
  #endif
  #ifdef FLOOR
  vHeight = at.y;
  #endif
  #ifdef USE_BAKED
  vBaked = color.rg;
  #endif
  #ifdef PAINTED
  // which paint a detail has (kit.py): 0 is the mesh's own colour
  vPaint = int((1.0 - color.a) * 8.0 + 0.5);
  #endif
  vNv = viewNormal(normal);
  vNo = normal;
  #ifdef POKED
  at.xyz = ride(m, position, normal);
  #endif
  vec4 mv = viewMatrix * at;
  vPv = mv.xyz;
  #ifdef USE_UV
  vUv = uv;
  #endif
  gl_Position = projectionMatrix * mv;
}
`;

const SOLID_FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform vec3 uFaceD;
uniform vec3 uFaceL;
uniform vec3 uSideD;
uniform vec3 uSideL;
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform float uOpacity;
uniform float uSpec;
uniform vec3 uFaceAxis;
uniform float uTint;
uniform vec3 uTintColor;
uniform float uDepth;
#ifdef TILE_TINT
uniform vec3 uTileColor;
uniform vec3 uLitColor;
varying vec2 vTile;
#endif
#ifdef USE_MAP
uniform sampler2D uMap;
varying vec2 vUv;
#endif
#ifdef USE_BAKED
varying vec2 vBaked;
#endif
#ifdef PAINTED
uniform vec3 uPaintD[PAINTED];
uniform vec3 uPaintL[PAINTED];
flat varying int vPaint;
#endif
#ifdef FLOOR
varying float vHeight;
#endif
varying vec3 vNv;
varying vec3 vNo;
varying vec3 vPv;
void main() {
  #ifdef FLOOR
  if (vHeight < FLOOR) discard;
  #endif
  gather(gl_FragCoord.xy);
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  #ifdef TWO_SIDED
  if (!gl_FrontFacing) n = -n;
  #endif
  vec3 v = normalize(-vPv);
  // faces pointing along the face axis (object space) take the face colour, the rest the side colour
  float along = dot(normalize(vNo), uFaceAxis);
  #ifdef BOTH_FACES
  along = abs(along);
  #endif
  float facing = smoothstep(0.55, 0.92, along);
  vec3 face = mix(uFaceD, uFaceL, th);
  vec3 side = mix(uSideD, uSideL, th);
  vec3 base = mix(side, face, facing);
  float tint = uTint;
  #ifdef PAINTED
  if (vPaint > 0) {
    base = mix(uPaintD[vPaint - 1], uPaintL[vPaint - 1], th);
    tint = 0.0;
  }
  #endif
  #ifdef USE_BAKED
  // the painted tone darkens a detail, as strongly as the eye would expect rather than linearly
  base *= vBaked.g * vBaked.g;
  #endif
  base = mix(base, uTintColor, tint);
  #ifdef TILE_TINT
  base = mix(mix(base, uTileColor, vTile.x), uLitColor, vTile.y);
  #endif
  float k = max(dot(n, uKeyV), 0.0);
  float f = max(dot(n, uFillV), 0.0);
  float light = 0.62 + 0.42 * k + 0.12 * f;
  #ifdef USE_BAKED
  light = mix(light, 0.36 + 0.66 * k + 0.2 * f, uDepth) * mix(1.0, vBaked.r, 0.85);
  #endif
  vec3 h = normalize(uKeyV + v);
  float spec = pow(max(dot(n, h), 0.0), 40.0) * uSpec;
  vec3 col = base * light + spec;
  #ifdef USE_MAP
  vec4 tex = texture2D(uMap, vUv);
  col = mix(col, tex.rgb, tex.a * facing);
  #endif
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}
`;

export interface SolidOpts {
  face: [THREE.ColorRepresentation, THREE.ColorRepresentation];
  side: [THREE.ColorRepresentation, THREE.ColorRepresentation];
  faceAxis?: [number, number, number];
  /** the back takes the face colour too (things that turn round) */
  bothFaces?: boolean;
  spec?: number;
  map?: THREE.Texture | null;
  transparent?: boolean;
  /** nothing below this world height is drawn (what sinks into the plinth must not come out under it) */
  floor?: number;
  /** the mesh carries baked occlusion and tone in its vertex colours (assets-src/blender/stage/kit.py) */
  baked?: boolean;
  /** the colours of details that have a paint of their own, on a dark page and on a light one */
  paints?: [THREE.ColorRepresentation, THREE.ColorRepresentation][];
  /** 0..1: how deep the shading goes on a baked mesh */
  depth?: number;
  twoSided?: boolean;
  /** a click's ripple runs through it, as it does through the dotted parts beside it */
  poked?: boolean;
}

export function createSolidMaterial(o: SolidOpts) {
  const uniforms: Record<string, THREE.IUniform> = {
    ...envUniforms(),
    uFaceD: { value: new THREE.Color(o.face[0]) },
    uFaceL: { value: new THREE.Color(o.face[1]) },
    uSideD: { value: new THREE.Color(o.side[0]) },
    uSideL: { value: new THREE.Color(o.side[1]) },
    uKeyV: SHARED.uKeyV,
    uFillV: SHARED.uFillV,
    uOpacity: { value: 1 },
    uSpec: { value: o.spec ?? 0.06 },
    uFaceAxis: { value: new THREE.Vector3(...(o.faceAxis ?? [0, 0, 1])) },
    uTint: { value: 0 },
    uTintColor: { value: new THREE.Color('#1FA866') },
    uAppear: { value: 1 },
    uDepth: { value: o.depth ?? 0.6 },
  };
  const defines: Record<string, string> = {};
  if (o.map) {
    uniforms.uMap = { value: o.map };
    defines.USE_MAP = '';
    defines.USE_UV = '';
  }
  if (o.bothFaces) defines.BOTH_FACES = '';
  if (o.baked) defines.USE_BAKED = '';
  if (o.paints) {
    uniforms.uPaintD = { value: o.paints.map((p) => new THREE.Color(p[0])) };
    uniforms.uPaintL = { value: o.paints.map((p) => new THREE.Color(p[1])) };
    defines.PAINTED = String(o.paints.length);
  }
  if (o.twoSided) defines.TWO_SIDED = '';
  if (o.poked) {
    uniforms.uPoke = SHARED.uPoke;
    uniforms.uPokeK = SHARED.uPokeK;
    defines.POKED = '';
  }
  if (o.floor !== undefined) defines.FLOOR = o.floor.toFixed(4);
  return new THREE.ShaderMaterial({
    name: 'stage:solid',
    uniforms,
    defines,
    vertexShader: SOLID_VERT,
    fragmentShader: SOLID_FRAG,
    transparent: !!o.transparent,
    side: o.twoSided ? THREE.DoubleSide : THREE.FrontSide,
  });
}
