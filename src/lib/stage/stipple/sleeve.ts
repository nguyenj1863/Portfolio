import * as THREE from 'three';
import { GATHER_GLSL, SHARED } from '../shared';

/**
 * Record sleeves: thin boards with a cover in its own colours on the front, a
 * back, and edges. The cover is never dotted, tinted or filtered. The only
 * thing that falls on it is the shadow of whatever stands right in front.
 *
 * Covers and backs are on one sheet each, laid out the same way; `cell` is a
 * sleeve's place on both (x, y, width, height).
 */

const VERT = /* glsl */ `
attribute float aFace;
varying vec2 vUv;
varying float vFace;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  vUv = uv;
  vFace = aFace;
  vNv = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${GATHER_GLSL}
uniform sampler2D uCovers;
uniform sampler2D uBacks;
uniform vec4 uCell;
uniform vec3 uEdge;
uniform vec3 uKeyV;
// how far up the thing in front of it reaches (0..1 of its height), and how dark the shadow above that is
uniform vec2 uFront;
varying vec2 vUv;
varying float vFace;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  gather(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  float k = 0.5 + 0.5 * dot(n, uKeyV);
  // a hair in, so that a cover never shows its neighbours on the sheet
  vec2 at = uCell.xy + clamp(vUv, 0.003, 0.997) * uCell.zw;
  vec3 cover = texture2D(uCovers, at).rgb * (1.0 - uFront.y * smoothstep(0.085, 0.0, vUv.y - uFront.x));
  vec3 back = texture2D(uBacks, at).rgb * (0.72 + 0.4 * k);
  vec3 col = vFace < 0.5 ? cover : vFace < 1.5 ? back : uEdge * (0.5 + 0.55 * k);
  // the varnish: a thin sheen runs over it while it turns
  col += pow(max(dot(n, normalize(uKeyV + normalize(-vPv))), 0.0), 60.0) * 0.1 * step(vFace, 1.5);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createSleeve(covers: THREE.Texture, backs: THREE.Texture, cell: THREE.Vector4, edge: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    name: 'stage:sleeve',
    uniforms: {
      uCovers: { value: covers },
      uBacks: { value: backs },
      uCell: { value: cell },
      uEdge: { value: new THREE.Color(edge) },
      uFront: { value: new THREE.Vector2(0, 0) },
      uKeyV: SHARED.uKeyV,
      uAppear: { value: 1 },
    },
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
  const quad = (corners: number[][], n: number[], f: number) => {
    const i = pos.length / 3;
    corners.forEach((c, k) => {
      pos.push(...c);
      nrm.push(...n);
      uv.push(k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0);
      face.push(f);
    });
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  quad([[-h, -h, d], [h, -h, d], [h, h, d], [-h, h, d]], [0, 0, 1], 0);
  quad([[h, -h, -d], [-h, -h, -d], [-h, h, -d], [h, h, -d]], [0, 0, -1], 1);
  quad([[-h, h, d], [h, h, d], [h, h, -d], [-h, h, -d]], [0, 1, 0], 2);
  quad([[-h, -h, -d], [h, -h, -d], [h, -h, d], [-h, -h, d]], [0, -1, 0], 2);
  quad([[h, -h, d], [h, -h, -d], [h, h, -d], [h, h, d]], [1, 0, 0], 2);
  quad([[-h, -h, -d], [-h, -h, d], [-h, h, d], [-h, h, -d]], [-1, 0, 0], 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1));
  g.setIndex(idx);
  return g;
}
