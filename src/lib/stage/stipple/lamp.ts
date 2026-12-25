import * as THREE from 'three';
import { GRAIN_GLSL, grainUniforms } from './ink';

/** a small indicator lamp: dark glass that lights up (`uOn`: 0..1) */
export function createLamp(lit: string, dark: string) {
  return new THREE.ShaderMaterial({
    name: 'stage:lamp',
    uniforms: { ...grainUniforms(), uLit: { value: new THREE.Color(lit) }, uDark: { value: new THREE.Color(dark) }, uOn: { value: 0 }, uAppear: { value: 1 } },
    vertexShader: /* glsl */ `
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNv = normalMatrix * normal;
  vPv = mv.xyz;
  vRest = position;
  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: /* glsl */ `
${GRAIN_GLSL}
uniform vec3 uLit;
uniform vec3 uDark;
uniform float uOn;
uniform float uAppear;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vRest;
void main() {
  if (uAppear < 1.0 && grainOf(vRest) > uAppear * 1.02 - 0.01) discard;
  float f = clamp(dot(normalize(vNv), normalize(-vPv)), 0.0, 1.0);
  vec3 col = mix(uDark * (0.5 + 0.8 * f), uLit * (0.8 + 0.4 * f) + vec3(0.75) * pow(f, 6.0), uOn);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
  });
}
