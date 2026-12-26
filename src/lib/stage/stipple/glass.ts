import * as THREE from 'three';
import { ENV_GLSL, GATHER_GLSL, SHARED, colorUniforms, envUniforms } from '../shared';

/**
 * Things light goes through: a pane, a hopper, a bottle.
 *
 * Glass has almost no colour of its own. What shows it is its edge, where the
 * eye looks along the wall, and the light it mirrors. Against a dark room the
 * edge is pale; against a light one it is dark, as if drawn in ink, and only
 * the reflections stay white. Both sides of a wall are drawn, the far one
 * first, so what is made of it has a front and a back.
 */

const VERT = /* glsl */ `
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vPo;
void main() {
  vNv = normalize(normalMatrix * normal);
  vPo = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
${GATHER_GLSL}
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform float uIce;
uniform vec3 uHalf;
uniform float uFar;
varying vec3 vNv;
varying vec3 vPv;
varying vec3 vPo;

float pane(vec3 r, vec2 at, vec2 size, float soft) {
  // a window in the room, seen in the reflection
  vec2 d = abs(r.xy - at) - size;
  return (1.0 - smoothstep(-soft, soft, max(d.x, d.y))) * step(0.0, r.z + 0.55);
}

void main() {
  gather(gl_FragCoord.xy);
  float th = envAt(gl_FragCoord.xy);
  // the far wall is seen from inside (its winding is turned round, so gl_FrontFacing can't tell)
  vec3 n = normalize(vNv) * (uFar > 0.5 ? -1.0 : 1.0);
  vec3 v = normalize(-vPv);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  vec3 r = reflect(-v, n);
  float edge = pow(1.0 - ndv, mix(2.6, 3.4, uIce));
  float light = pane(r, vec2(-0.62, 0.34), vec2(0.13, 0.42), 0.07) * 0.8 + pane(r, vec2(0.74, 0.26), vec2(0.04, 0.36), 0.05) * 0.5;
  #ifdef ICE
  // the worn edges of a cube catch the light; its faces hold a little cloud
  vec3 q = abs(vPo) / uHalf;
  float hi = max(q.x, max(q.y, q.z));
  float lo = min(q.x, min(q.y, q.z));
  float mid = q.x + q.y + q.z - hi - lo;
  float rim = smoothstep(0.74, 0.93, mid);
  float cloud = 0.5 + 0.5 * sin(vPo.x * 71.0 + sin(vPo.y * 53.0) * 2.0 + vPo.z * 47.0);
  // on a dark page they shine; on a light one they are drawn, with the shine just inside the line
  float line = smoothstep(0.86, 0.96, mid) * th;
  light = max(light * 0.8, rim * mix(0.75, 0.42, th) * (1.0 - line)) + pow(max(dot(n, normalize(vec3(-0.5, 0.75, 0.45))), 0.0), 3.0) * mix(0.35, 0.6, th);
  edge = max(max(edge * 0.6, rim * 0.5 * (1.0 - th)), line * 0.62) + cloud * 0.05;
  #endif
  light *= mix(1.0, 0.45, uFar);
  // on paper the light has to be put back as white over the drawn edge
  float a = clamp(0.02 + edge * mix(0.62, 0.78, th) * mix(1.0, 0.55, uFar) + light * mix(0.9, 0.85, th), 0.0, 1.0);
  vec3 col = mix(mix(uInkD, uInkL, th), vec3(1.0), clamp(light * 1.4 * th + light * (1.0 - th), 0.0, 1.0));
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

/** `half`: half the size of an ice cube (its edges are worn) */
function material(far: boolean, half?: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    name: 'stage:glass',
    uniforms: {
      ...envUniforms(),
      ...colorUniforms('ink').uniforms,
      uAppear: { value: 1 },
      uIce: { value: half ? 1 : 0 },
      uHalf: { value: half ?? new THREE.Vector3(1, 1, 1) },
      uFar: { value: far ? 1 : 0 },
    },
    defines: half ? { ICE: '' } : {},
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: far ? THREE.BackSide : THREE.FrontSide,
  });
}

/** turn a closed mesh into glass, or into a cube of ice; returns its materials */
export function glassMesh(mesh: THREE.Mesh, half?: THREE.Vector3) {
  const [near, back] = [material(false, half), material(true, half)];
  mesh.material = near;
  mesh.renderOrder = 6;
  const far = new THREE.Mesh(mesh.geometry, back);
  far.name = `${mesh.name}:far`;
  far.renderOrder = 3;
  mesh.add(far);
  return [near, back];
}
