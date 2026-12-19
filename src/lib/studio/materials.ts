import * as THREE from 'three';

/**
 * The studio's material system.
 *
 * Dimensional first: every surface is lit by the key light with real shadow
 * maps, baked ambient occlusion (the "AO" vertex colour from Blender) and a
 * hemisphere fill. Illustrative second: the light is stepped into three
 * tones whose terminators dissolve into a screen-space halftone, dark
 * materials get a rim light, and key silhouettes get an inked hull.
 *
 * Each material family has its own response so they read as different stuff:
 * skin and fabric are matte, hair has an anisotropic sheen ring, vinyl has
 * groove highlights that wheel around the spindle, chrome reflects a stepped
 * studio environment, cushions have a soft sheen. With `effects` off
 * (Engine.setEffects, for captures) the halftone and grain disappear and the
 * plain lit, shadowed, outlined look remains.
 */

export const PALETTE = {
  black: '#0b0b0b',
  charcoal: '#202020',
  grey: '#777777',
  light: '#d6d6d6',
  paper: '#f3f2ee',
  orange: '#ff681c',
  orange2: '#ff914d',
} as const;

/** Uniforms shared by every studio material (one object, updated once per frame). */
export const SHARED = {
  uTime: { value: 0 },
  uDpr: { value: 1 },
  uEffects: { value: 1 },
  uInk: { value: new THREE.Color(PALETTE.black) },
  uTheme: { value: 0 }, // 0 dark room, 1 light room
  uCell: { value: 4.5 }, // halftone cell in CSS px
};

export interface Style {
  color: string;
  /** colour of the shadow tone; defaults to a darker, slightly cool version of `color` */
  shade?: string;
  ao?: number;
  halftone?: number;
  rim?: number;
  spec?: number;
  specSize?: number;
  metal?: number;
  sheen?: number;
  hair?: number;
  vinyl?: number;
  emissive?: number;
  /** -1 keeps vertex AO off */
  outline?: number;
  /** stepped terminator softness */
  soft?: number;
}

/** Looks by Blender material name (M_<Name>). */
export const STYLES: Record<string, Style> = {
  Skin: { color: '#f3eee6', shade: '#c4b5a6', halftone: 0.22, rim: 0.35, ao: 0.75, outline: 1, soft: 0.3 },
  Hair: { color: '#161618', shade: '#060607', hair: 1, rim: 0.8, ao: 0.6, outline: 1, halftone: 0.4 },
  Brow: { color: '#141416', shade: '#0a0a0b', rim: 0.2, ao: 0 },
  Eye: { color: '#0d0d10', shade: '#050506', spec: 0.0, rim: 0.3, ao: 0 },
  EyeHi: { color: '#ffffff', shade: '#ffffff', emissive: 1, ao: 0 },
  Mouth: { color: '#3a2524', shade: '#251716', ao: 0 },
  Shirt: { color: '#f6f5f1', shade: '#b4b3b4', halftone: 1, sheen: 0.18, rim: 0.2, ao: 1, outline: 1 },
  Button: { color: '#d9d8d4', shade: '#8f8f8f', spec: 0.5, specSize: 0.08, ao: 0.6 },
  Strap: { color: '#2b2b2e', shade: '#121214', sheen: 0.25, rim: 0.5, ao: 0.8, outline: 1, halftone: 0.6 },
  Buckle: { color: '#c8c8cc', shade: '#5c5c62', metal: 1, spec: 0.8, specSize: 0.06, ao: 0.4 },
  Pants: { color: '#36363a', shade: '#18181b', sheen: 0.2, rim: 0.45, ao: 0.9, outline: 1, halftone: 0.7 },
  Shoe: { color: '#efeeea', shade: '#a6a6a8', halftone: 1, ao: 0.9, outline: 1 },
  Sole: { color: '#2a2a2c', shade: '#111113', ao: 0.7, outline: 1 },
  Phones: { color: '#232326', shade: '#0d0d0f', spec: 0.55, specSize: 0.05, rim: 0.7, ao: 0.7, outline: 1, halftone: 0.5 },
  Cushion: { color: '#38383c', shade: '#141416', sheen: 0.55, rim: 0.4, ao: 0.8, outline: 1 },
  Metal: { color: '#cfcfd4', shade: '#55555a', metal: 1, spec: 0.9, specSize: 0.05, ao: 0.5 },
  Rubber: { color: '#1b1b1d', shade: '#0b0b0c', sheen: 0.1, rim: 0.3, ao: 0.8 },
  Cable: { color: '#1c1c1e', shade: '#0b0b0c', spec: 0.4, specSize: 0.06, rim: 0.6 },
  // deck
  Plinth: { color: '#3b3b3f', shade: '#161618', spec: 0.35, specSize: 0.035, rim: 0.7, ao: 1, outline: 1, halftone: 0.6 },
  Plate: { color: '#b9b9bc', shade: '#5f5f64', metal: 0.55, spec: 0.6, specSize: 0.04, ao: 1, halftone: 0.8 },
  Platter: { color: '#a9a9ae', shade: '#4e4e53', metal: 0.8, spec: 0.8, specSize: 0.05, ao: 0.8 },
  Felt: { color: '#2c2c30', shade: '#141416', sheen: 0.3, ao: 0.6 },
  Vinyl: { color: '#101012', shade: '#050506', vinyl: 1, rim: 0.4, ao: 0.4 },
  Label: { color: '#ff681c', shade: '#c4420c', halftone: 0.5, ao: 0.5 },
  Accent: { color: '#ff681c', shade: '#c4420c', spec: 0.6, specSize: 0.08, ao: 0.3 },
  Chrome: { color: '#e4e4e8', shade: '#4a4a50', metal: 1, spec: 1, specSize: 0.04, ao: 0.5, outline: 1 },
  Light: { color: '#fff7ea', shade: '#fff7ea', emissive: 1, ao: 0 },
  Dark: { color: '#18181a', shade: '#09090a', spec: 0.35, specSize: 0.05, rim: 0.5, ao: 0.8 },
  Letter: { color: '#efeeea', shade: '#8e8d8b', spec: 0.35, specSize: 0.06, halftone: 1, rim: 0.25, ao: 0.6, outline: 1 },
  // props
  Paper: { color: '#f5f4f0', shade: '#b5b4b0', halftone: 1, ao: 0.8, outline: 1 },
  Ink: { color: '#141416', shade: '#09090a', ao: 0.3 },
  Plastic: { color: '#dddcd8', shade: '#8c8b88', spec: 0.4, specSize: 0.06, halftone: 1, ao: 0.9, outline: 1 },
  Screen: { color: '#121214', shade: '#0b0b0c', spec: 0.8, specSize: 0.12, rim: 0.4 },
  Glass: { color: '#cfd6da', shade: '#7a8186', spec: 1, specSize: 0.1, metal: 0.4 },
};

const NOISE = /* glsl */ `
float st_hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float st_noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(st_hash(i + vec3(0,0,0)), st_hash(i + vec3(1,0,0)), f.x),
                 mix(st_hash(i + vec3(0,1,0)), st_hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(st_hash(i + vec3(0,0,1)), st_hash(i + vec3(1,0,1)), f.x),
                 mix(st_hash(i + vec3(0,1,1)), st_hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

const VERT = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef HAS_AO
attribute vec4 aoAttr;
#endif
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObj;
varying vec3 vWorld;
varying vec3 vWorldNormal;
varying float vAO;
varying vec3 vOrigin;
#ifdef HAS_MAP
varying vec2 vUv;
#endif
void main() {
  vOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #ifdef HAS_MAP
    vUv = uv;
  #endif
  #include <morphinstance_vertex>
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  vObj = transformed;
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  #include <worldpos_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  #endif
  vWorld = wp.xyz;
  #include <shadowmap_vertex>
  vNormalV = normalize(transformedNormal);
  vWorldNormal = normalize(inverseTransformDirection(transformedNormal, viewMatrix));
  vViewPos = -mvPosition.xyz;
  #ifdef HAS_AO
    vAO = aoAttr.r;
  #else
    vAO = 1.0;
  #endif
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
uniform vec3 uShade;
uniform float uAO;
uniform float uHalftone;
uniform float uRim;
uniform float uSpec;
uniform float uSpecSize;
uniform float uMetal;
uniform float uSheen;
uniform float uHair;
uniform float uVinyl;
uniform float uEmissive;
uniform float uSoft;
uniform float uReveal;
uniform float uOpacity;
uniform vec3 uRevealColor;
uniform float uTime;
uniform float uDpr;
uniform float uEffects;
uniform float uTheme;
uniform float uCell;
uniform float uFlash;
uniform vec3 uTint;
uniform float uSat;
uniform float uDots;
#ifdef HAS_MAP
uniform sampler2D uMap;
varying vec2 vUv;
#endif
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vObj;
varying vec3 vWorld;
varying vec3 vWorldNormal;
varying float vAO;
varying vec3 vOrigin;
${NOISE}

// 1 where the cell is lit, 0 inside the dot. f: 0 = all dot, 1 = no dot.
float halftone(vec2 frag, float f) {
  float cell = uCell * uDpr;
  vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * frag / cell;
  vec2 q = fract(p) - 0.5;
  float d = length(q) * 1.4142;
  float r = sqrt(clamp(1.0 - f, 0.0, 1.0)) * 1.05;
  float aa = 1.4 / cell;
  return smoothstep(r - aa, r + aa, d);
}

float tone(float x, float t, float hw, vec2 frag) {
  float f = clamp((x - (t - hw)) / (2.0 * hw), 0.0, 1.0);
  float edge = smoothstep(0.5 - uSoft, 0.5 + uSoft, f);
  float dots = halftone(frag, f);
  return mix(edge, dots, uHalftone * uEffects);
}

vec3 studioEnv(vec3 r) {
  // a stepped studio: dark floor, mid walls, a bright softbox overhead and a strip light
  float y = r.y;
  float base = mix(0.05, 0.42, smoothstep(-0.35, 0.25, y));
  base = mix(base, 1.0, smoothstep(0.55, 0.62, y));
  float strip = smoothstep(0.035, 0.0, abs(y - 0.18)) * smoothstep(-0.6, 0.2, r.x);
  float v = clamp(base + strip * 0.8, 0.0, 1.0);
  v = floor(v * 4.0 + 0.5) / 4.0;
  return vec3(v);
}

void main() {
  #include <clipping_planes_fragment>
  if (uReveal < 0.999) {
    float n = st_noise(vObj * 34.0) * 0.65 + st_noise(vObj * 90.0) * 0.35;
    float edge = uReveal * 1.12 - 0.06;
    if (n > edge) discard;
    if (n > edge - 0.05) { gl_FragColor = vec4(uRevealColor, 1.0); return; }
  }
  vec3 N = normalize(vNormalV);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(vViewPos);
  vec3 L = vec3(0.0, 1.0, 0.0);
  vec3 lightCol = vec3(1.0);
  #if NUM_DIR_LIGHTS > 0
    L = directionalLights[0].direction;
    lightCol = directionalLights[0].color;
  #endif
  float shadow = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow dls = directionalLightShadows[0];
    shadow = receiveShadow ? getShadow(directionalShadowMap[0], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
  #endif
  float ndl = dot(N, L);
  float lit = clamp((ndl + 0.18) / 1.18, 0.0, 1.0) * shadow;
  vec2 frag = gl_FragCoord.xy;
  float t = 0.5 * tone(lit, 0.26, 0.13, frag) + 0.5 * tone(lit, 0.62, 0.11, frag);

  vec3 baseC = uColor;
  vec3 shadeC = uShade;
  #ifdef HAS_MAP
    vec3 tex = texture2D(uMap, vUv).rgb;
    baseC *= tex;
    shadeC *= tex;
  #endif
  vec3 mid = mix(shadeC, baseC, 0.62);
  vec3 col = t < 0.5 ? mix(shadeC, mid, t * 2.0) : mix(mid, baseC, (t - 0.5) * 2.0);
  // hemisphere fill keeps shadow sides readable and grounds the bottoms
  float hemi = vWorldNormal.y * 0.5 + 0.5;
  col *= 0.86 + 0.22 * hemi;
  // baked occlusion
  col *= mix(1.0, smoothstep(0.0, 1.0, vAO), uAO);

  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float nv = max(dot(N, V), 0.0);

  if (uMetal > 0.0) {
    vec3 R = reflect(-V, N);
    vec3 Rw = inverseTransformDirection(R, viewMatrix);
    vec3 env = studioEnv(Rw);
    vec3 metalCol = mix(uShade, uColor, env.r);
    col = mix(col, metalCol * mix(0.55, 1.0, shadow), uMetal);
  }
  if (uSheen > 0.0) {
    float sh = pow(1.0 - nv, 2.0) * smoothstep(0.1, 0.5, lit);
    col += uColor * sh * uSheen * 0.6;
  }
  if (uHair > 0.0) {
    // a crisp band broken into a few long strands (not mottled noise)
    float ring = smoothstep(0.62, 0.66, nh) * (1.0 - smoothstep(0.75, 0.79, nh));
    float strands = smoothstep(0.5, 0.56, st_noise(vObj * vec3(70.0, 9.0, 70.0)));
    col += vec3(0.38) * ring * strands * uHair * shadow;
  }
  if (uVinyl > 0.0) {
    // grooves: fine rings, quiet bands between tracks, wedge highlights
    vec2 pl = vObj.xz;
    float r = length(pl);
    float rn = r / 0.296;
    float band = 0.0;
    band += smoothstep(0.006, 0.0, abs(rn - 0.52));
    band += smoothstep(0.006, 0.0, abs(rn - 0.64));
    band += smoothstep(0.006, 0.0, abs(rn - 0.76));
    band += smoothstep(0.006, 0.0, abs(rn - 0.88));
    float grooves = 0.5 + 0.5 * sin(r * 2600.0);
    vec3 Tw = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(vWorld - vOrigin)));
    vec3 Lw = inverseTransformDirection(L, viewMatrix);
    vec3 Vw = normalize(cameraPosition - vWorld);
    vec3 Hw = normalize(Lw + Vw);
    float th = dot(Tw, Hw);
    float aniso = pow(sqrt(max(0.0, 1.0 - th * th)), 90.0);
    float wedge = smoothstep(0.45, 0.75, aniso);
    float onGrooves = step(0.36, rn) * step(rn, 0.985) * (1.0 - band);
    col += vec3(0.2) * wedge * onGrooves * (0.6 + 0.4 * grooves) * shadow * uVinyl;
    col += vec3(0.05) * band * uVinyl;
    col += vec3(0.035) * grooves * onGrooves * uVinyl;
  }
  if (uSpec > 0.0) {
    float s = smoothstep(1.0 - uSpecSize - 0.012, 1.0 - uSpecSize + 0.012, nh);
    col += lightCol * s * uSpec * shadow * 0.9;
  }
  if (uRim > 0.0) {
    float fres = pow(1.0 - nv, 3.0);
    float facing = clamp(dot(N, normalize(vec3(-0.35, 0.85, -0.25))) * 0.6 + 0.4, 0.0, 1.0);
    float rim = smoothstep(0.22, 0.34, fres * facing);
    vec3 rimCol = mix(vec3(0.92), vec3(0.55), uTheme);
    col = mix(col, max(col, rimCol * (0.42 + 0.3 * shadow)), rim * uRim);
  }
  col = mix(col, baseC, uEmissive);
  if (uDots > 0.001) {
    // the transition prints the surface as halftone, dots growing with uDots
    float l = dot(col, vec3(0.333));
    float dots = halftone(frag * 0.7, mix(1.0, 0.42 + l * 0.8, uDots));
    col = mix(col, mix(vec3(0.07), vec3(0.93), dots), smoothstep(0.0, 0.35, uDots));
  }
  col *= uTint;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSat);
  col += uFlash;
  // a whisper of film grain
  float g = fract(sin(dot(frag + fract(uTime * 13.7) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * 0.028 * uEffects;
  gl_FragColor = vec4(col, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const OUTLINE_VERT = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef HAS_OUTLINE_NORMAL
attribute vec3 outlineNormal;
#endif
uniform float uWidth;
uniform float uPxScale;
varying vec3 vObj;
void main() {
  #include <morphinstance_vertex>
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #ifdef HAS_OUTLINE_NORMAL
    objectNormal = outlineNormal;
  #endif
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  vObj = transformed;
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    mv = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
  #endif
  vec3 nv = normalize(normalMatrix * objectNormal);
  float w = uWidth * uPxScale * max(-mv.z, 0.1);
  mv.xyz += nv * w;
  vec4 mvPosition = mv;
  gl_Position = projectionMatrix * mv;
  #include <clipping_planes_vertex>
}
`;

const OUTLINE_FRAG = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform vec3 uInk;
uniform float uReveal;
uniform float uOpacity;
varying vec3 vObj;
${NOISE}
void main() {
  #include <clipping_planes_fragment>
  if (uReveal < 0.999) {
    float n = st_noise(vObj * 34.0) * 0.65 + st_noise(vObj * 90.0) * 0.35;
    if (n > uReveal * 1.12 - 0.06) discard;
  }
  gl_FragColor = vec4(uInk, uOpacity);
  #include <colorspace_fragment>
}
`;

export type StudioMaterial = THREE.ShaderMaterial & { isStudio: true; styleName: string };

const lightUniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.lights);

export function createMaterial(name: string, opts: { ao?: boolean; style?: Style } = {}): StudioMaterial {
  const s = { ...(STYLES[name] ?? { color: '#888888' }), ...(opts.style ?? {}) };
  const color = new THREE.Color(s.color);
  const shade = new THREE.Color(s.shade ?? s.color).multiplyScalar(s.shade ? 1 : 0.42);
  const m = new THREE.ShaderMaterial({
    name: 'studio:' + name,
    lights: true,
    uniforms: {
      ...lightUniforms(),
      uColor: { value: color },
      uShade: { value: shade },
      uAO: { value: s.ao ?? 0.8 },
      uHalftone: { value: s.halftone ?? 0.35 },
      uRim: { value: s.rim ?? 0 },
      uSpec: { value: s.spec ?? 0 },
      uSpecSize: { value: s.specSize ?? 0.05 },
      uMetal: { value: s.metal ?? 0 },
      uSheen: { value: s.sheen ?? 0 },
      uHair: { value: s.hair ?? 0 },
      uVinyl: { value: s.vinyl ?? 0 },
      uEmissive: { value: s.emissive ?? 0 },
      uSoft: { value: s.soft ?? 0.18 },
      uReveal: { value: 1 },
      uOpacity: { value: 1 },
      uRevealColor: { value: new THREE.Color('#ffffff') },
      uFlash: { value: 0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uSat: { value: 1 },
      uDots: { value: 0 },
      uTime: SHARED.uTime,
      uDpr: SHARED.uDpr,
      uEffects: SHARED.uEffects,
      uTheme: SHARED.uTheme,
      uCell: SHARED.uCell,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: opts.ao ? { HAS_AO: '' } : {},
    clipping: true,
  }) as StudioMaterial;
  m.isStudio = true;
  m.styleName = name;
  return m;
}

/**
 * Mesh <-> outline hull references live in userData, but non-enumerable:
 * Object3D.clone() deep-copies userData through JSON, and a visible cycle
 * there makes cloning any outlined prop throw.
 */
export function linkOutline(mesh: THREE.Mesh, hull: THREE.Mesh) {
  Object.defineProperty(hull.userData, 'outlineOf', { value: mesh, enumerable: false, writable: true, configurable: true });
  Object.defineProperty(mesh.userData, 'outline', { value: hull, enumerable: false, writable: true, configurable: true });
}

/** give a studio material a colour texture (canvas labels, pages, screens) */
export function withMap(m: StudioMaterial, tex: THREE.Texture) {
  m.uniforms.uMap = { value: tex };
  m.defines = { ...m.defines, HAS_MAP: '' };
  m.needsUpdate = true;
  return m;
}

/** an outlined, shadowed mesh in one call (procedural props) */
export function part(geo: THREE.BufferGeometry, style: string, opts: { outline?: number; map?: THREE.Texture; cast?: boolean } = {}) {
  const mat = createMaterial(style);
  if (opts.map) withMap(mat, opts.map);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = true;
  const w = opts.outline ?? (STYLES[style]?.outline ? 1.4 : 0);
  if (w > 0) {
    addOutlineNormals(geo);
    const hull = new THREE.Mesh(geo, createOutline({ smoothNormals: true, width: w }));
    linkOutline(mesh, hull);
    mesh.add(hull);
  }
  return mesh;
}

/**
 * Many copies of one procedural part in two draw calls: the body and its
 * outline hull share one set of instance matrices. Write the matrices with
 * setMatrixAt and set `count` on the returned mesh; the hull follows.
 */
export function instancedPart(
  geo: THREE.BufferGeometry,
  style: string,
  max: number,
  opts: { outline?: number; cast?: boolean; look?: Partial<Style> } = {},
) {
  const base = STYLES[style] ?? { color: '#888888' };
  const mat = createMaterial(style, opts.look ? { style: { ...base, ...opts.look } } : {});
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  const w = opts.outline ?? (base.outline ? 1.4 : 0);
  if (w > 0) {
    addOutlineNormals(geo);
    const hull = new THREE.InstancedMesh(geo, createOutline({ smoothNormals: true, width: w }), max);
    hull.instanceMatrix = mesh.instanceMatrix;
    hull.frustumCulled = false;
    linkOutline(mesh, hull);
    mesh.add(hull);
    // keep the hull's count in step with the body's
    let n = 0;
    Object.defineProperty(mesh, 'count', {
      get: () => n,
      set: (v: number) => {
        n = v;
        hull.count = v;
      },
    });
  }
  return mesh;
}

export function createOutline(opts: { skinned?: boolean; smoothNormals?: boolean; width?: number } = {}) {
  return new THREE.ShaderMaterial({
    name: 'studio:outline',
    side: THREE.BackSide,
    uniforms: {
      uInk: SHARED.uInk,
      uWidth: { value: opts.width ?? 1.6 },
      uPxScale: { value: 0.0012 },
      uReveal: { value: 1 },
      uOpacity: { value: 1 },
    },
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    defines: opts.smoothNormals ? { HAS_OUTLINE_NORMAL: '' } : {},
    clipping: true,
  });
}

/**
 * Average normals of coincident vertices (to 0.1 mm) so inverted hulls don't crack on hard edges.
 * Positions are welded through a numeric hash with linear probing (string keys made this the
 * slowest step of building John).
 */
export function addOutlineNormals(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  if (!pos || !nrm) return;
  const n = pos.count;
  const q = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    q[i * 3] = Math.round(pos.getX(i) * 1e4);
    q[i * 3 + 1] = Math.round(pos.getY(i) * 1e4);
    q[i * 3 + 2] = Math.round(pos.getZ(i) * 1e4);
  }
  // each vertex's group: the first vertex at its position
  const group = new Int32Array(n);
  const slots = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const x = q[i * 3];
    const y = q[i * 3 + 1];
    const z = q[i * 3 + 2];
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

/** Copy glTF's COLOR_0 (the baked AO) to the attribute the shader reads. */
export function adoptAO(geo: THREE.BufferGeometry) {
  const c = geo.getAttribute('color');
  if (!c) return false;
  geo.setAttribute('aoAttr', c);
  geo.deleteAttribute('color');
  return true;
}

export interface Styled {
  material: StudioMaterial;
  outline?: THREE.Mesh;
}

/**
 * Replace every glTF material under `root` with its studio look and add
 * inverted-hull outlines to the families that ask for them. Returns the
 * materials by mesh so callers can drive reveal, tint and flash.
 */
export function stylize(root: THREE.Object3D, opts: { outlines?: boolean; castShadow?: boolean; receiveShadow?: boolean; outlineWidth?: number } = {}) {
  const out: StudioMaterial[] = [];
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const src = mesh.material as THREE.Material;
    const name = (src?.name ?? '').replace(/^M_/, '').replace(/\.\d+$/, '') || 'Plastic';
    const hasAO = adoptAO(mesh.geometry);
    const mat = createMaterial(name, { ao: hasAO });
    mesh.material = mat;
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    out.push(mat);
    const style = STYLES[name];
    if (opts.outlines !== false && style?.outline) {
      addOutlineNormals(mesh.geometry);
      const ol = createOutline({ smoothNormals: true, width: (opts.outlineWidth ?? 1.5) * (style.outline ?? 1) });
      let hull: THREE.Mesh;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const sk = mesh as THREE.SkinnedMesh;
        const h = new THREE.SkinnedMesh(sk.geometry, ol);
        h.bind(sk.skeleton, sk.bindMatrix);
        hull = h;
      } else {
        hull = new THREE.Mesh(mesh.geometry, ol);
      }
      hull.name = mesh.name + ':outline';
      hull.castShadow = false;
      hull.receiveShadow = false;
      hull.frustumCulled = mesh.frustumCulled;
      hull.morphTargetInfluences = mesh.morphTargetInfluences;
      hull.morphTargetDictionary = mesh.morphTargetDictionary;
      linkOutline(mesh, hull);
      mesh.add(hull);
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        // a skinned hull must not inherit the mesh transform twice
        hull.matrixAutoUpdate = false;
        hull.matrix.identity();
      }
    }
  }
  return out;
}
