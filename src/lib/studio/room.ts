import * as THREE from 'three';
import { SHARED } from './materials';

/**
 * The perspective grid room: floor, back wall and side walls drawn as one
 * shader with anti-aliased minor/major lines. It receives the key light's
 * shadows (printed as halftone where effects are on), carries soft contact
 * blobs under the props, and has two uniforms the intro drives: uReveal draws
 * the grid outward from the centre, uWarp straightens it from a flat
 * screen-space grid into the room (the "grid becomes the room" beat).
 */

const VERT = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vWorld;
varying vec3 vN;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * objectNormal);
  #include <shadowmap_vertex>
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
uniform float uTheme;
uniform float uReveal;
uniform float uDpr;
uniform float uCell;
uniform float uEffects;
uniform float uTime;
uniform vec3 uCenter;
uniform vec4 uBlobs[4];
uniform float uBlobK[4];
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uLineDark;
uniform vec3 uLineLight;
uniform float uFlash;
varying vec3 vWorld;
varying vec3 vN;

float gridLine(vec2 p, float spacing, float width) {
  vec2 g = p / spacing;
  vec2 d = abs(fract(g - 0.5) - 0.5) / fwidth(g);
  float l = min(d.x, d.y);
  return 1.0 - smoothstep(width - 0.5, width + 0.5, l);
}

float halftone(vec2 frag, float f) {
  float cell = uCell * uDpr;
  vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * frag / cell;
  vec2 q = fract(p) - 0.5;
  float d = length(q) * 1.4142;
  float r = sqrt(clamp(1.0 - f, 0.0, 1.0)) * 1.05;
  float aa = 1.4 / cell;
  return smoothstep(r - aa, r + aa, d);
}

void main() {
  vec3 n = normalize(vN);
  // plane coordinates: floor uses xz, walls use their in-plane axes
  vec2 uv = abs(n.y) > 0.5 ? vWorld.xz : (abs(n.z) > 0.5 ? vWorld.xy : vWorld.zy);
  float minor = gridLine(uv, 0.25, 0.55 * uDpr);
  float major = gridLine(uv, 1.0, 0.9 * uDpr);

  vec3 base = mix(uDark, uLight, uTheme);
  vec3 lineCol = mix(uLineDark, uLineLight, uTheme);

  // light pool around the subject, falloff into the corners
  float dist = length((vWorld - uCenter) * vec3(0.55, 0.9, 0.75));
  float pool = exp(-dist * dist * 0.9);
  base = mix(base * mix(0.6, 0.86, uTheme), base, 0.35 + 0.65 * pool);
  base += mix(vec3(0.05), vec3(0.0), uTheme) * pool;

  // reveal: grid draws outward from the centre
  float rd = length(vWorld.xz - uCenter.xz) + max(vWorld.y, 0.0) * 0.6;
  float rev = smoothstep(uReveal * 7.0, uReveal * 7.0 - 0.8, rd);
  float lines = max(minor * 0.55, major) * rev;
  // grid recedes: lines fade with distance from the subject
  lines *= mix(1.0, 0.35, smoothstep(2.0, 6.0, dist));
  vec3 col = mix(base, lineCol, lines * mix(0.9, 0.75, uTheme));

  // key-light shadow, printed as halftone dots
  float shadow = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow dls = directionalLightShadows[0];
    shadow = getShadow(directionalShadowMap[0], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  // contact blobs (soft occlusion under feet and plinths)
  float occ = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 b = uBlobs[i];
    if (b.z <= 0.0) continue;
    vec2 d = (vWorld.xz - b.xy) / b.zw;
    float e = exp(-dot(d, d) * 2.2) * step(0.5, n.y);
    occ = max(occ, e * uBlobK[i]);
  }
  float dark = (1.0 - shadow) * 0.85 + occ;
  dark = clamp(dark, 0.0, 1.0);
  float dots = 1.0 - halftone(gl_FragCoord.xy, dark);
  float amount = mix(dark, mix(dark * 0.55, dots, 0.75), uEffects);
  vec3 shadowCol = mix(vec3(0.0), base * 0.72, uTheme);
  col = mix(col, shadowCol, amount * mix(0.85, 0.42, uTheme) * rev);
  col = mix(uDark * 0.45, col, clamp(uReveal * 1.6, 0.0, 1.0));
  col += uFlash;
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime * 7.3) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * 0.03 * uEffects;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface Blob {
  x: number;
  z: number;
  rx: number;
  rz: number;
  k: number;
}

export class Room {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  private blobs: THREE.Vector4[];
  private blobK: number[];

  constructor(opts: { width?: number; depth?: number; height?: number; back?: number } = {}) {
    const W = opts.width ?? 9;
    const D = opts.depth ?? 8;
    const H = opts.height ?? 4.5;
    const back = opts.back ?? -2.2;
    this.blobs = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0));
    this.blobK = [0, 0, 0, 0];
    this.material = new THREE.ShaderMaterial({
      name: 'studio:room',
      lights: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        uTheme: SHARED.uTheme,
        uDpr: SHARED.uDpr,
        uCell: SHARED.uCell,
        uEffects: SHARED.uEffects,
        uTime: SHARED.uTime,
        uReveal: { value: 1 },
        uCenter: { value: new THREE.Vector3(0, 0.6, -0.3) },
        uBlobs: { value: this.blobs },
        uBlobK: { value: this.blobK },
        uDark: { value: new THREE.Color('#0d0d0d') },
        uLight: { value: new THREE.Color('#f3f2ee') },
        uLineDark: { value: new THREE.Color('#3a3a3a') },
        uLineLight: { value: new THREE.Color('#cfceca') },
        uFlash: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.FrontSide,
    });
    const front = back + D;
    const add = (geo: THREE.PlaneGeometry, pos: [number, number, number], rot: [number, number, number]) => {
      const m = new THREE.Mesh(geo, this.material);
      m.position.set(...pos);
      m.rotation.set(...rot);
      m.receiveShadow = true;
      m.castShadow = false;
      this.group.add(m);
      return m;
    };
    // floor
    add(new THREE.PlaneGeometry(W, D), [0, 0, back + D / 2], [-Math.PI / 2, 0, 0]);
    // back wall
    add(new THREE.PlaneGeometry(W, H), [0, H / 2, back], [0, 0, 0]);
    // side walls
    add(new THREE.PlaneGeometry(D, H), [-W / 2, H / 2, back + D / 2], [0, Math.PI / 2, 0]);
    add(new THREE.PlaneGeometry(D, H), [W / 2, H / 2, back + D / 2], [0, -Math.PI / 2, 0]);
    void front;
  }

  setBlob(i: number, b: Blob | null) {
    if (!b) {
      this.blobs[i].set(0, 0, 0, 0);
      this.blobK[i] = 0;
      return;
    }
    this.blobs[i].set(b.x, b.z, b.rx, b.rz);
    this.blobK[i] = b.k;
  }

  get uniforms() {
    return this.material.uniforms;
  }
}
