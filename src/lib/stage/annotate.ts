import * as THREE from 'three';
import { ENV_GLSL, SHARED, colorUniforms, envUniforms } from './shared';

/**
 * Annotation in the stipple language: emerald dotted lines that draw
 * themselves along a path (a box around a value on a page, then a lead from
 * the box to where the value floats). Points are evenly spaced along the
 * paths and appear in order as `draw` goes from 0 to 1.
 */

const VERT = /* glsl */ `
attribute float aT;
uniform float uDraw;
uniform float uSize;
uniform float uPx;
varying float vOn;
void main() {
  vOn = step(aT, uDraw);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vOn > 0.5 ? uSize * uPx : 0.0;
  if (vOn < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uAccentD;
uniform vec3 uAccentL;
uniform vec3 uInkD;
uniform vec3 uInkL;
uniform vec3 uPaperD;
uniform float uInk;
uniform float uGraphite;
uniform float uFade;
varying float vOn;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float th = envAt(gl_FragCoord.xy);
  vec3 c = mix(mix(uAccentD, uAccentL, th), mix(uInkD, uInkL, th), uInk);
  // graphite is always the dark one: the page's colour on a dark page, the ink on a light one
  c = mix(c, mix(uPaperD, uInkL, th), uGraphite);
  gl_FragColor = vec4(c, uFade * (1.0 - smoothstep(0.32, 0.5, d)));
  #include <colorspace_fragment>
}
`;

const A = new THREE.Vector3();
const B = new THREE.Vector3();

export class DotTrail {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly t: Float32Array;
  private readonly geo: THREE.BufferGeometry;

  /**
   * `tone`: emerald (annotation, the default), the ink of the page (a chart's line) or graphite, a dark
   * line whichever the page (a pencil drawing on a white sheet, which is bright with dots on a dark page)
   */
  constructor(readonly capacity = 220, size = 2.4, tone: 'accent' | 'ink' | 'graphite' = 'accent') {
    this.pos = new Float32Array(capacity * 3);
    this.t = new Float32Array(capacity).fill(2);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aT', new THREE.BufferAttribute(this.t, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      name: 'stage:trail',
      uniforms: {
        ...envUniforms(),
        ...colorUniforms('accent', 'ink', 'paper').uniforms,
        uInk: { value: tone === 'ink' ? 1 : 0 },
        uGraphite: { value: tone === 'graphite' ? 1 : 0 },
        uDraw: { value: 0 },
        uFade: { value: 1 },
        uSize: { value: size },
        uPx: SHARED.uPx,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** lay points every `step` along the polylines, in order */
  set(paths: THREE.Vector3[][], step = 0.012) {
    let total = 0;
    for (const p of paths) for (let i = 1; i < p.length; i++) total += p[i].distanceTo(p[i - 1]);
    const n = Math.min(this.capacity, Math.max(2, Math.floor(total / step)));
    const gap = total / n;
    let k = 0;
    let run = 0;
    let carry = 0;
    for (const p of paths) {
      for (let i = 1; i < p.length && k < n; i++) {
        A.copy(p[i - 1]);
        const len = p[i].distanceTo(A);
        let s = carry;
        while (s <= len && k < n) {
          B.lerpVectors(A, p[i], len > 0 ? s / len : 0);
          this.pos[k * 3] = B.x;
          this.pos[k * 3 + 1] = B.y;
          this.pos[k * 3 + 2] = B.z;
          this.t[k] = (run + s) / total;
          k++;
          s += gap;
        }
        carry = s - len;
        run += len;
      }
    }
    for (let i = k; i < this.capacity; i++) this.t[i] = 2;
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aT') as THREE.BufferAttribute).needsUpdate = true;
  }

  set draw(d: number) {
    this.material.uniforms.uDraw.value = d;
  }

  set fade(f: number) {
    this.material.uniforms.uFade.value = f;
    this.points.visible = f > 0.002;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

/** a lead from a to b that rises a little on its way (a quadratic arc) */
export function lead(a: THREE.Vector3, b: THREE.Vector3, lift = 0.08, steps = 18) {
  const mid = a.clone().lerp(b, 0.5);
  mid.y += lift;
  mid.z += lift * 0.5;
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const p = a.clone().lerp(mid, u).lerp(mid.clone().lerp(b, u), u);
    out.push(p);
  }
  return out;
}
