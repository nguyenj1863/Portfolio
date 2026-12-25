import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';
import { FLOOR } from './letters';

/**
 * What everything stands on: one round plate in the middle of the room, in the
 * middle of the window, for as long as the visitor stays. It is thrown like a
 * dish: a flat face with a fine bead round it, a belly that curves in under
 * the edge, and a foot that lifts it off the floor. Its glaze is satin, dark
 * or white with the room.
 *
 * The titles stand on it in a circle, and when the visitor travels it is this
 * plate that turns them (`turned`): a scale engraved near its edge goes round
 * with them.
 *
 * Whatever stands on it or hangs over it leaves a contact shadow: a soft blob
 * drawn as a halftone in the plate's own space, so it stays put while the
 * camera moves.
 */

/** the plate, the part of it a sculpture has to itself, its height, and the circle the letters stand on (m) */
export const PLATE = { radius: 1.8, table: 1.18, height: 0.125, ring: 1.55 };

const VERT = /* glsl */ `
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vNv;
varying vec3 vPv;
void main() {
  vNo = normal;
  vPo = position;
  vNv = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uPlinthD;
uniform vec3 uPlinthL;
uniform vec3 uPlinthEdgeD;
uniform vec3 uPlinthEdgeL;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform vec3 uRimV;
uniform float uTurned;
uniform float uPx;
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vNv;
varying vec3 vPv;
const float R = ${PLATE.radius.toFixed(3)};
/** 1 on a line this many CSS pixels wide, d device pixels from its middle */
float hair(float d, float w) { return 1.0 - smoothstep(0.5 * w * uPx, 0.5 * w * uPx + 1.0, d); }
void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vNv);
  vec3 v = normalize(-vPv);
  vec3 ink = mix(uInkD, uInkL, th);
  float r = length(vPo.xz);
  float up = smoothstep(0.55, 0.97, vNo.y);
  float key = clamp((dot(n, uKeyV) + 0.4) / 1.4, 0.0, 1.0);
  float fill = max(dot(n, uFillV), 0.0);
  // the face: lit from above, brightest where the sculpture stands, a little darker toward the edge
  float pool = 1.0 - smoothstep(0.2, 1.9, length(vPo.xz * vec2(0.82, 1.0) - vec2(-0.12, 0.1)));
  vec3 face = mix(uPlinthD, uPlinthL, th) * mix(mix(0.8, 0.95, th), mix(1.42, 1.035, th), pool);
  // the belly: bright under the edge on the left, falling off round the side and toward the floor
  float round = smoothstep(-0.125, -0.012, vPo.y);
  vec3 side = mix(uPlinthEdgeD, uPlinthEdgeL, th) * (mix(0.2, 0.52, th) + mix(1.15, 0.52, th) * key * key + 0.16 * fill) * mix(mix(0.22, 0.6, th), 1.0, round);
  vec3 col = mix(side, face, up);
  // satin: a wide sheen, and the light of the room along the turning of the edge
  vec3 h = normalize(uKeyV + v);
  float sheen = pow(max(dot(n, h), 0.0), 16.0);
  float graze = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  col += sheen * mix(0.07, 0.1, th) * (1.0 - 0.7 * up);
  col += graze * (0.35 + 0.65 * max(dot(n, uRimV), 0.0)) * mix(0.05, 0.03, th) * (1.0 - up);
  if (vNo.y > 0.98) {
    float px = max(fwidth(r), 1e-5);
    // where the turntable ends: a fine seam
    float seam = hair(abs(r - ${PLATE.table.toFixed(3)}) / px, 1.1);
    col = mix(col, mix(vec3(0.0), ink, th), seam * mix(0.55, 0.13, th));
    // the scale: a mark every three degrees, a longer one every fifteen
    float a = atan(vPo.x, vPo.z) - uTurned;
    float every = a / radians(3.0);
    float n5 = abs(fract(every / 5.0 + 0.5) - 0.5) * 5.0;
    float off = abs(fract(every + 0.5) - 0.5) * radians(3.0) * r;
    float along = max(length(fwidth(vPo.xz)) * 0.5, 1e-5);
    float mark = hair(off / along, 1.0) * step(r, 1.722) * step(n5 < 0.5 ? 1.668 : 1.697, r);
    mark *= 1.0 - smoothstep(0.012, 0.03, along);
    col = mix(col, ink, mark * mix(0.3, 0.26, th));
  }
  // the bead round the edge catches the light
  float bead = smoothstep(0.0015, 0.0075, vPo.y) * (0.45 + 0.55 * key);
  col = mix(col, mix(vec3(0.5), vec3(1.0), th), bead * mix(0.5, 0.75, th));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const SHADOW_VERT = /* glsl */ `
attribute vec4 aBlob;
attribute vec4 aForm;
varying vec2 vUv;
varying vec2 vAt;
varying float vK;
varying float vBox;
uniform float uLevel;
void main() {
  // aBlob: x, z, half width, half depth; aForm: angle, strength, boxiness
  float c = cos(aForm.x), s = sin(aForm.x);
  vec2 q = position.xy * aBlob.zw;
  vec2 at = aBlob.xy + vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  vUv = position.xy;
  vAt = at;
  vK = aForm.y;
  vBox = aForm.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at.x, uLevel, at.y, 1.0);
}
`;

const SHADOW_FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uInkL;
uniform float uRadius;
varying vec2 vUv;
varying vec2 vAt;
varying float vK;
varying float vBox;
void main() {
  if (length(vAt) > uRadius - 0.035) discard;
  float th = envAt(gl_FragCoord.xy);
  vec2 q = abs(vUv);
  float d = mix(length(q), pow(pow(q.x, 4.0) + pow(q.y, 4.0), 0.25), vBox);
  float sh = vK * (1.0 - smoothstep(0.35, 1.0, d));
  if (sh < 0.004) discard;
  const float c = 0.70710678;
  vec2 g = vec2(c * vAt.x - c * vAt.y, c * vAt.x + c * vAt.y) / 0.021;
  float dist = length(fract(g) - 0.5);
  float rr = sqrt(sh) * 0.62;
  float aa = fwidth(dist);
  float dotK = 1.0 - smoothstep(rr - aa, rr + aa, dist);
  // far away the dots are finer than a pixel: they become the tone they stand for
  float a = mix(dotK, sh * 1.1, smoothstep(0.35, 0.8, aa));
  gl_FragColor = vec4(mix(vec3(0.0), uInkL, th), clamp(a, 0.0, 1.0) * mix(0.78, 0.5, th));
  #include <colorspace_fragment>
}
`;

const MAX = 48;

/** the contact shadows on the plate, or on the floor beside it: written afresh each frame */
class Shadows {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly blob: THREE.InstancedBufferAttribute;
  private readonly form: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(radius: { value: number }, level = 0) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setIndex(quad.getIndex());
    this.blob = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.form = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.blob.setUsage(THREE.DynamicDrawUsage);
    this.form.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aBlob', this.blob);
    this.geo.setAttribute('aForm', this.form);
    this.geo.instanceCount = 0;
    const cu = colorUniforms('ink');
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        name: 'stage:shadow',
        uniforms: { ...envUniforms(), uInkL: cu.uniforms.uInkL as THREE.IUniform, uRadius: radius, uLevel: { value: level + 0.0015 } },
        vertexShader: SHADOW_VERT,
        fragmentShader: SHADOW_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'shadows';
  }

  begin() {
    this.n = 0;
  }

  /**
   * A shadow at (x, z), `rx` by `rz` (half sizes), turned by `angle`, with a
   * strength of 0..1. `box` 1 is squarish, 0 round.
   */
  add(x: number, z: number, rx: number, rz: number, angle = 0, k = 0.6, box = 0) {
    if (this.n >= MAX || k <= 0.004) return;
    const i = this.n++ * 4;
    const b = this.blob.array as Float32Array;
    const f = this.form.array as Float32Array;
    b[i] = x;
    b[i + 1] = z;
    b[i + 2] = rx;
    b[i + 3] = rz;
    f[i] = angle;
    f[i + 1] = Math.min(1, k);
    f[i + 2] = box;
  }

  end() {
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.geo.instanceCount = this.n;
    this.blob.needsUpdate = true;
    this.form.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** the profile turned round: a flat face, a fine bead, a belly that curves in, and a foot under it */
function dish() {
  const { radius: R, height: H } = PLATE;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -H), new THREE.Vector2(R - 0.33, -H), new THREE.Vector2(R - 0.3, -H + 0.022), new THREE.Vector2(R - 0.22, -H + 0.026)];
  const curve = new THREE.CubicBezierCurve(new THREE.Vector2(R - 0.2, -H + 0.028), new THREE.Vector2(R - 0.07, -H + 0.032), new THREE.Vector2(R, -0.07), new THREE.Vector2(R, -0.012));
  pts.push(...curve.getPoints(14));
  // the bead
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    pts.push(new THREE.Vector2(R - 0.013 + Math.cos(a) * 0.013, -0.002 + Math.sin(a) * 0.0095));
  }
  pts.push(new THREE.Vector2(R - 0.034, 0), new THREE.Vector2(0, 0));
  return new THREE.LatheGeometry(pts, 220);
}

export class Platform {
  readonly group = new THREE.Group();
  /** on the plate, and on the floor of the room */
  readonly shadows: Shadows;
  readonly under: Shadows;
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor() {
    const cu = colorUniforms('plinth', 'plinthEdge', 'ink');
    this.mat = new THREE.ShaderMaterial({
      name: 'stage:platform',
      uniforms: {
        ...envUniforms(),
        ...(cu.uniforms as Record<string, THREE.IUniform>),
        uKeyV: SHARED.uKeyV,
        uFillV: SHARED.uFillV,
        uRimV: SHARED.uRimV,
        uTurned: { value: 0 },
        uPx: SHARED.uPx,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(dish(), this.mat);
    this.mesh.name = 'platform';
    this.shadows = new Shadows({ value: PLATE.radius });
    this.under = new Shadows({ value: 99 }, FLOOR);
    this.group.name = 'plate';
    this.group.add(this.mesh, this.shadows.mesh, this.under.mesh);
  }

  /** how far it has turned with the titles (rad) */
  set turned(a: number) {
    this.mat.uniforms.uTurned.value = a % (Math.PI * 2);
  }

  dispose() {
    this.shadows.dispose();
    this.under.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
