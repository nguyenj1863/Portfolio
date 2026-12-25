import * as THREE from 'three';
import type { Album } from '@/content/albums';
import { GATHER_GLSL, SHARED } from '../shared';
import { addOutlineNormals, createHullMaterial } from '../stipple/materials';
import { createPicture, createPrint, type Fonts, type Print } from '../stipple/picture';
import { drawLabel } from './music.prints';

/**
 * A record, engraved: its grooves are fine rings, drawn the thicker the more
 * light they catch. Light comes back from grooves in two wedges, which stay
 * where they are while the record turns under them.
 */

const THIN = 0.0034;

const VERT = /* glsl */ `
varying vec2 vAt;
varying vec3 vOut;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  vAt = position.xy;
  vOut = normalMatrix * vec3(position.xy, 0.0);
  vNv = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${GATHER_GLSL}
uniform vec3 uKeyV;
uniform vec2 uSpan;
varying vec2 vAt;
varying vec3 vOut;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  gather(gl_FragCoord.xy);
  float r = length(vAt);
  // rings, with a quiet band after every song
  float f = (uSpan.y - r) / 0.0082;
  float w = fwidth(f);
  float ring = floor(f);
  float quiet = step(8.0, mod(ring, 9.0));
  float inside = step(uSpan.x + 0.014, r) * step(r, uSpan.y - 0.007);
  // how the light comes back: strongest where the groove runs across it
  vec3 n = normalize(vNv);
  vec3 along = normalize(cross(n, vOut + 1e-5));
  float across = dot(along, normalize(uKeyV + normalize(-vPv)));
  float wedge = pow(max(0.0, 1.0 - across * across), 26.0);
  float light = (0.13 + 0.8 * wedge) * (1.0 - 0.85 * quiet) * inside;
  float line = 1.0 - smoothstep(light - w, light + w, abs(fract(f) - 0.5) * 2.0);
  line = mix(line, light, smoothstep(0.35, 0.75, w));
  vec3 col = mix(vec3(0.0075, 0.0085, 0.008), vec3(0.72, 0.73, 0.7), line * (0.45 + 0.55 * wedge));
  // its edge catches the light all the way round
  col = mix(col, vec3(0.2), smoothstep(uSpan.y - 0.0055, uSpan.y - 0.0035, r));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export interface Disc {
  group: THREE.Group;
  /** turns: the vinyl and its label */
  turning: THREE.Group;
  label(a: Album): void;
  materials: THREE.ShaderMaterial[];
  dispose(): void;
}

export function createDisc(R: number, middle: number, fonts: Fonts): Disc {
  const group = new THREE.Group();
  const turning = new THREE.Group();
  group.add(turning);
  const flat = new THREE.CylinderGeometry(R, R, THIN, 128, 1).rotateX(Math.PI / 2);
  const vinyl = new THREE.ShaderMaterial({
    name: 'stage:vinyl',
    uniforms: { uKeyV: SHARED.uKeyV, uSpan: { value: new THREE.Vector2(middle, R) }, uAppear: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  addOutlineNormals(flat);
  const line = createHullMaterial(1);
  turning.add(new THREE.Mesh(flat, vinyl), new THREE.Mesh(flat, line));
  const prints: Print[] = [];
  const pictures: THREE.ShaderMaterial[] = [];
  const round = new THREE.CircleGeometry(middle, 56);
  for (const side of [1, -1]) {
    const print = createPrint(512, 512, 0.75);
    const m = createPicture(print.texture, { lit: 0.3 });
    const mesh = new THREE.Mesh(round, m);
    mesh.position.z = side * (THIN / 2 + 0.0009);
    if (side < 0) mesh.rotation.y = Math.PI;
    turning.add(mesh);
    prints.push(print);
    pictures.push(m);
  }
  return {
    group,
    turning,
    label(a) {
      prints.forEach((p, i) => p.draw((g) => drawLabel(g, a, i ? 'B' : 'A', fonts)));
    },
    materials: [vinyl, ...pictures],
    dispose() {
      flat.dispose();
      round.dispose();
      vinyl.dispose();
      line.dispose();
      for (const m of pictures) m.dispose();
      for (const p of prints) p.texture.dispose();
    },
  };
}
