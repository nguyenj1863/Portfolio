import * as THREE from 'three';
import { GATHER_GLSL, PLACE_GLSL, POKE_GLSL, RIDE_GLSL, SHARED } from '../shared';

/**
 * Record sleeves: thin boards with a cover in its own colours on the front, a
 * back, and edges that show which one it is when it stands among others. The
 * cover is never dotted, tinted or filtered; the ones deep in the crate only
 * get less light.
 *
 * `many`: a crate full of them in one draw call (THREE.InstancedMesh). Each
 * finds its cover on a shared sheet (aCell: x, y, width, height), and one of
 * them can show a sharper picture instead (uSharp, uSharpId, uSharpK). Their
 * backs have one plain colour until there is a sheet of those too (uBacks,
 * laid out like the other, uBacksK).
 */

const VERT = /* glsl */ `
${POKE_GLSL}
${PLACE_GLSL}
${RIDE_GLSL}
attribute float aFace;
#ifdef MANY
attribute vec4 aCell;
attribute vec3 aEdge;
attribute vec3 aBack;
attribute float aId;
varying vec4 vCell;
varying float vId;
varying float vHigh;
#endif
varying vec2 vUv;
varying float vFace;
varying vec3 vEdge;
varying vec3 vBack;
varying vec3 vNv;
varying vec3 vPv;
#ifndef MANY
uniform vec3 uEdge;
#endif
void main() {
  vUv = uv;
  vFace = aFace;
  #ifdef MANY
  vCell = aCell;
  vEdge = aEdge;
  vBack = aBack;
  vId = aId;
  // how high this corner is in the crate
  vHigh = (instanceMatrix * vec4(position, 1.0)).y;
  #else
  vEdge = uEdge;
  vBack = uEdge;
  #endif
  vNv = viewNormal(normal);
  mat4 m = placeOf();
  vec4 mv = viewMatrix * vec4(ride(m, position, normal), 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${GATHER_GLSL}
uniform sampler2D uMap;
uniform vec4 uCrop;
uniform vec3 uKeyV;
uniform float uSheen;
#ifdef MANY
uniform sampler2D uSharp;
uniform float uSharpId;
uniform float uSharpK;
uniform sampler2D uBacks;
uniform float uBacksK;
/** below the first height it is dark in the crate, above the second light */
uniform vec2 uDeep;
varying vec4 vCell;
varying float vId;
varying float vHigh;
#else
uniform sampler2D uBackMap;
#endif
varying vec2 vUv;
varying float vFace;
varying vec3 vEdge;
varying vec3 vBack;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  gather(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  float k = 0.5 + 0.5 * dot(n, uKeyV);
  #ifdef MANY
  // half a pixel in, so a cover never shows its neighbours on the sheet
  vec2 at = clamp(vUv, 0.004, 0.996);
  vec3 cover = texture2D(uMap, vCell.xy + at * vCell.zw).rgb;
  vec3 sharp = texture2D(uSharp, vUv).rgb;
  cover = mix(cover, sharp, step(abs(vId - uSharpId), 0.5) * uSharpK);
  vec3 back = mix(vBack, texture2D(uBacks, vCell.xy + at * vCell.zw).rgb, uBacksK);
  float deep = smoothstep(uDeep.x, uDeep.y, vHigh);
  float dark = mix(0.012, 1.0, deep);
  cover *= dark;
  back *= dark * (0.7 + 0.4 * k);
  float edge = (0.5 + 0.6 * k) * dark;
  #else
  vec3 cover = texture2D(uMap, uCrop.xy + vUv * uCrop.zw).rgb;
  vec3 back = texture2D(uBackMap, vUv).rgb;
  float edge = 0.55 + 0.55 * k;
  #endif
  vec3 col = vFace < 0.5 ? cover : vFace < 1.5 ? back : vEdge * edge;
  vec3 v = normalize(-vPv);
  // a thin sheen runs over the varnish while it is being turned
  col += pow(max(dot(n, normalize(uKeyV + v)), 0.0), 60.0) * uSheen * step(vFace, 1.5);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const blank = () => {
  const t = new THREE.DataTexture(new Uint8Array([30, 32, 31, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

export function createSleeve(map: THREE.Texture, o: { many?: boolean; back?: THREE.Texture; edge?: THREE.ColorRepresentation } = {}) {
  return new THREE.ShaderMaterial({
    name: 'stage:sleeve',
    uniforms: {
      uMap: { value: map },
      uCrop: { value: new THREE.Vector4(0, 0, 1, 1) },
      uKeyV: SHARED.uKeyV,
      uSheen: { value: o.many ? 0 : 0.1 },
      uAppear: { value: 1 },
      uPoke: SHARED.uPoke,
      uPokeK: SHARED.uPokeK,
      ...(o.many
        ? { uSharp: { value: blank() }, uSharpId: { value: -1 }, uSharpK: { value: 0 }, uBacks: { value: blank() }, uBacksK: { value: 0 }, uDeep: { value: new THREE.Vector2(0.3, 0.8) } }
        : { uBackMap: { value: o.back ?? blank() }, uEdge: { value: new THREE.Color(o.edge ?? '#888888') } }),
    },
    defines: o.many ? { MANY: '' } : {},
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}

/** a square board `s` wide and `t` thick, its middle at the origin, its cover toward +z */
export function sleeveGeometry(s: number, t: number) {
  const h = s / 2;
  const d = t / 2;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const face: number[] = [];
  const idx: number[] = [];
  const quad = (corners: number[][], n: number[], uvs: number[][], f: number) => {
    const i = pos.length / 3;
    corners.forEach((c, k) => {
      pos.push(...c);
      nrm.push(...n);
      uv.push(...uvs[k]);
      face.push(f);
    });
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const full = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  quad([[-h, -h, d], [h, -h, d], [h, h, d], [-h, h, d]], [0, 0, 1], full, 0);
  quad([[h, -h, -d], [-h, -h, -d], [-h, h, -d], [h, h, -d]], [0, 0, -1], full, 1);
  quad([[-h, h, d], [h, h, d], [h, h, -d], [-h, h, -d]], [0, 1, 0], full, 2);
  quad([[-h, -h, -d], [h, -h, -d], [h, -h, d], [-h, -h, d]], [0, -1, 0], full, 2);
  quad([[h, -h, d], [h, -h, -d], [h, h, -d], [h, h, d]], [1, 0, 0], full, 2);
  quad([[-h, -h, -d], [-h, -h, d], [-h, h, d], [-h, h, -d]], [-1, 0, 0], full, 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1));
  g.setIndex(idx);
  return g;
}
