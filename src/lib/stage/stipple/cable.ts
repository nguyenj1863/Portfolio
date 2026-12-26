import * as THREE from 'three';
import { ENV_GLSL, SHARED, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from './ink';

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

/**
 * A flexible black cable between two things that move: one curve with four
 * points, laid out by the graphics card.
 */

const LONG = 72;
const ROUND = 9;

const VERT = /* glsl */ `
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uD;
uniform float uThick;
uniform float uFloor;
varying vec3 vNv;
varying vec3 vPv;
varying vec2 vAt;
vec3 along(float t) {
  float s = 1.0 - t;
  vec3 p = s * s * s * uA + 3.0 * s * s * t * uB + 3.0 * s * t * t * uC + t * t * t * uD;
  // it lies on the floor where it would hang lower
  p.y = uFloor + max(0.0, p.y - uFloor);
  return p;
}
void main() {
  float t = position.x;
  vec3 p = along(t);
  vec3 d = normalize(along(min(1.0, t + 0.012)) - along(max(0.0, t - 0.012)));
  vec3 s = normalize(cross(d, vec3(0.13, 0.31, 0.94)));
  vec3 u = cross(s, d);
  vec3 n = s * position.y + u * position.z;
  vAt = vec2(t, atan(position.y, position.z));
  vec4 mv = modelViewMatrix * vec4(p + n * uThick, 1.0);
  vNv = normalMatrix * n;
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
uniform vec3 uHiD;
uniform vec3 uHiL;
uniform vec3 uLoD;
uniform vec3 uLoL;
uniform vec3 uSunV;
uniform vec3 uRimV;
uniform float uLength;
uniform float uAppear;
varying vec3 vNv;
varying vec3 vPv;
varying vec2 vAt;
void main() {
  if (uAppear < 1.0 && grainOf(vec3(vAt.x * uLength, vAt.y * 0.01, 0.3)) > uAppear * 1.02 - 0.01) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  // smooth rubber: dark, with one soft line of light along it, and on a dark page a little at its edge
  float key = max(dot(n, uSunV), 0.0);
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0) * (0.4 + 0.6 * max(dot(n, uRimV), 0.0));
  float line = pow(max(dot(n, normalize(uSunV + v)), 0.0), 24.0);
  vec3 col = mix(mix(uLoD, uLoL, th), mix(uHiD, uHiL, th), clamp(0.32 * key + 0.8 * line + edge * 0.55 * (1.0 - th), 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export class Cable {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  /** its four points: where it begins, how it leaves, how it arrives, where it ends */
  readonly a: THREE.Vector3;
  readonly b: THREE.Vector3;
  readonly c: THREE.Vector3;
  readonly d: THREE.Vector3;

  constructor(o: { thick: number; length: number; light: Pair; dark: Pair; floor?: number }) {
    const at: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= LONG; i++)
      for (let j = 0; j < ROUND; j++) {
        const q = (j / ROUND) * Math.PI * 2;
        at.push(i / LONG, Math.sin(q), Math.cos(q));
        if (i < LONG) {
          const [p, r] = [i * ROUND + j, i * ROUND + ((j + 1) % ROUND)];
          index.push(p, p + ROUND, r, r, p + ROUND, r + ROUND);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
    g.setIndex(index);
    const color = (c: THREE.ColorRepresentation) => ({ value: new THREE.Color(c) });
    const u = {
      uA: { value: new THREE.Vector3() },
      uB: { value: new THREE.Vector3() },
      uC: { value: new THREE.Vector3() },
      uD: { value: new THREE.Vector3() },
      uThick: { value: o.thick },
      uFloor: { value: o.floor ?? -10 },
      uLength: { value: o.length },
      uHiD: color(o.light[0]),
      uHiL: color(o.light[1]),
      uLoD: color(o.dark[0]),
      uLoL: color(o.dark[1]),
      uAppear: { value: 1 },
    };
    this.a = u.uA.value;
    this.b = u.uB.value;
    this.c = u.uC.value;
    this.d = u.uD.value;
    this.material = new THREE.ShaderMaterial({
      name: 'stage:cable',
      uniforms: { ...envUniforms(), ...grainUniforms(), uSunV: SHARED.uSunV, uRimV: SHARED.uRimV, ...u },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'cable';
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
