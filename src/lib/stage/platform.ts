import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';

/**
 * What everything stands on: a thick round platform with a turntable set into
 * it. The letters stand on the outer ring, which never turns; the sculpture
 * stands on the turntable, whose dial goes round with it. A green mark on the
 * dial shows how far it has been turned from the front.
 *
 * Whatever stands on it or hangs over it leaves a contact shadow: a soft
 * blob drawn as a halftone in the platform's own space, so it stays put while
 * the camera moves.
 */

export interface PlatformSize {
  /** the whole platform, and the turntable in it */
  radius: number;
  table: number;
  height: number;
  /** the letters: where they stand, how much of the arc they may use (rad), how tall they may be */
  letters: { radius: number; arc: number; cap: number };
}

export const WIDE: PlatformSize = { radius: 1.86, table: 1.24, height: 0.17, letters: { radius: 1.6, arc: 1.92, cap: 0.37 } };
export const COMPACT: PlatformSize = { radius: 1.42, table: 1.0, height: 0.15, letters: { radius: 1.23, arc: 1.86, cap: 0.33 } };

const VERT = /* glsl */ `
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vNv;
void main() {
  vNo = normal;
  vPo = position;
  vNv = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform vec3 uKeyV;
uniform vec3 uFillV;
uniform float uRadius;
uniform float uTable;
uniform float uHeight;
uniform float uYaw;
/** 0..1: the turntable is being turned */
uniform float uTurning;
uniform float uPx;
varying vec3 vNo;
varying vec3 vPo;
varying vec3 vNv;
float hair(float d, float w) { return 1.0 - smoothstep(w * uPx, w * uPx + 1.0, d); }
void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 top = mix(uPlinthD, uPlinthL, th);
  vec3 edge = mix(uPlinthEdgeD, uPlinthEdgeL, th);
  vec3 ink = mix(uInkD, uInkL, th);
  vec3 acc = mix(uAccentD, uAccentL, th);
  float up = smoothstep(0.6, 0.95, vNo.y);
  vec3 col = mix(edge, top, up);
  vec3 n = normalize(vNv);
  float k = max(dot(n, uKeyV), 0.0);
  float f = max(dot(n, uFillV), 0.0);
  col *= mix(0.62, 0.9, up) + mix(0.62, 0.16, up) * k + 0.1 * f;
  if (up > 0.5) {
    float r = length(vPo.xz);
    float a = atan(vPo.x, vPo.z);
    float fr = fwidth(r);
    // the turntable sits a hair lower: a dark seam round it
    float seam = hair(abs(r - uTable) / fr, 0.9);
    // its dial turns with the sculpture
    float d = a - uYaw;
    float t = d / radians(3.0);
    float tick = abs(fract(t + 0.5) - 0.5) / fwidth(t);
    float major = step(0.5, 1.0 - abs(fract(d / radians(15.0) + 0.5) - 0.5) * 2.0 * 10.0);
    float len = mix(0.03, 0.07, major);
    float band = step(uTable - 0.045 - len, r) * step(r, uTable - 0.045);
    float dial = hair(tick, 0.4) * band;
    float ring = max(hair(abs(r - uTable * 0.6) / fr, 0.4), hair(abs(r - (uRadius - 0.05)) / fr, 0.4));
    col = mix(col, ink, max(dial * mix(0.24, 0.42, uTurning), ring * 0.12));
    col = mix(col, vec3(0.0), seam * mix(0.65, 0.3, th));
    // the mark: green, seen once the sculpture has been turned away from the front
    float m = atan(sin(d), cos(d)) * r;
    float mark = (1.0 - smoothstep(0.011, 0.011 + fwidth(m), abs(m))) * step(uTable - 0.135, r) * step(r, uTable - 0.03);
    col = mix(col, acc, mark * smoothstep(0.03, 0.16, abs(sin(uYaw * 0.5))));
    // and the notch on the ring that it comes back to
    float o = atan(sin(a), cos(a)) * r;
    float notch = (1.0 - smoothstep(0.007, 0.007 + fwidth(o), abs(o))) * step(uTable + 0.02, r) * step(r, uTable + 0.075);
    col = mix(col, ink, notch * 0.5);
  } else {
    // a groove round the side
    float g = abs(vPo.y + uHeight * 0.52) / fwidth(vPo.y);
    col *= 1.0 - 0.35 * hair(g, 0.7);
  }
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
void main() {
  // aBlob: x, z, half width, half depth; aForm: angle, strength, boxiness
  float c = cos(aForm.x), s = sin(aForm.x);
  vec2 q = position.xy * aBlob.zw;
  vec2 at = aBlob.xy + vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  vUv = position.xy;
  vAt = at;
  vK = aForm.y;
  vBox = aForm.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at.x, 0.0015, at.y, 1.0);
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

/** the contact shadows of one platform: written afresh each frame */
export class Shadows {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly blob: THREE.InstancedBufferAttribute;
  private readonly form: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(radius: { value: number }) {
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
        uniforms: { ...envUniforms(), uInkL: cu.uniforms.uInkL as THREE.IUniform, uRadius: radius },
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
    this.geo.instanceCount = this.n;
    this.blob.needsUpdate = true;
    this.form.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const geometries = new Map<PlatformSize, THREE.BufferGeometry>();

/** the profile turned round: a flat bottom, a rounded top edge, a flat top */
function geometryOf(size: PlatformSize) {
  let geo = geometries.get(size);
  if (geo) return geo;
  const { radius: R, height: H } = size;
  const b = 0.03;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -H), new THREE.Vector2(R - 0.025, -H), new THREE.Vector2(R, -H + 0.025)];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - b + Math.cos(a) * b, -b + Math.sin(a) * b));
  }
  pts.push(new THREE.Vector2(0, 0));
  geo = new THREE.LatheGeometry(pts, 180);
  geometries.set(size, geo);
  return geo;
}

export class Platform {
  readonly group = new THREE.Group();
  readonly shadows: Shadows;
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly radius = { value: 1 };

  constructor(public size: PlatformSize) {
    const cu = colorUniforms('plinth', 'plinthEdge', 'ink', 'accent');
    this.mat = new THREE.ShaderMaterial({
      name: 'stage:platform',
      uniforms: {
        ...envUniforms(),
        ...(cu.uniforms as Record<string, THREE.IUniform>),
        uKeyV: SHARED.uKeyV,
        uFillV: SHARED.uFillV,
        uRadius: this.radius,
        uTable: { value: 1 },
        uHeight: { value: 0.17 },
        uYaw: { value: 0 },
        uTurning: { value: 0 },
        uPx: SHARED.uPx,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(geometryOf(size), this.mat);
    this.mesh.name = 'platform';
    this.shadows = new Shadows(this.radius);
    this.group.add(this.mesh, this.shadows.mesh);
    this.resize(size);
  }

  resize(size: PlatformSize) {
    this.size = size;
    this.mesh.geometry = geometryOf(size);
    this.radius.value = size.radius;
    this.mat.uniforms.uTable.value = size.table;
    this.mat.uniforms.uHeight.value = size.height;
  }

  /** how far the turntable is turned (rad), and whether a hand is on it (0..1) */
  turn(yaw: number, turning: number) {
    this.mat.uniforms.uYaw.value = yaw;
    this.mat.uniforms.uTurning.value = turning;
  }

  dispose() {
    this.shadows.dispose();
    this.mat.dispose();
  }
}

export function disposePlatforms() {
  for (const g of geometries.values()) g.dispose();
  geometries.clear();
}
