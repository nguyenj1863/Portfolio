import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';

/**
 * The room the row of platforms stands in: a floor, a back wall and a
 * ceiling that go on to either side for as long as anyone travels. Thin
 * anti-aliased lines divide them into squares, and `slide` moves the lines
 * with the platforms, so it is the visitor who seems to move along the room.
 *
 * The colours come from the shared theme and its halftone front. The opening
 * drives `reveal`: the lines are drawn outward from the middle.
 */

/** the ceiling is `high` where the camera stands further back and higher (a portrait screen) */
export const ROOM = { floor: -0.24, ceil: 3.3, high: 7, back: -3.5, front: 14, half: 34 };

/** how much of a colour the room takes on */
const TINT = 0.013;

const VERT = /* glsl */ `
varying vec3 vWorld;
varying float vFace;
void main() {
  vWorld = position;
  vFace = abs(normal.y) > 0.5 ? 1.0 : 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
${ENV_GLSL}
uniform vec3 uBgD;
uniform vec3 uBgL;
uniform vec3 uGridD;
uniform vec3 uGridL;
uniform float uPx;
uniform float uReveal;
uniform float uCell;
uniform float uSlide;
uniform vec3 uTint;
uniform vec4 uCalm;
varying vec3 vWorld;
varying float vFace;

float lines(vec2 p) {
  vec2 g = p / uCell;
  vec2 w = max(fwidth(g), vec2(1e-5));
  vec2 d = abs(fract(g - 0.5) - 0.5) / w;
  vec2 l = 1.0 - smoothstep(vec2(0.5 * uPx - 0.5), vec2(0.5 * uPx + 0.5), d);
  // where squares get smaller than a few pixels the lines give way to plain ground
  l *= 1.0 - smoothstep(vec2(0.06), vec2(0.22), w);
  return max(l.x, l.y);
}

void main() {
  float th = envAt(gl_FragCoord.xy);
  vec2 uv = vFace > 0.5 ? vWorld.xz : vWorld.xy;
  uv.x -= uSlide;
  float line = lines(uv);
  vec3 bg = mix(uBgD, uBgL, th);
  vec3 grid = mix(uGridD, uGridL, th);
  // a pool of light round whatever stands in the middle; the room falls off toward its ends
  float r = length(vec2(vWorld.x * 0.42, (vWorld.y - 0.9) * 0.8));
  float pool = 1.0 - smoothstep(0.3, 3.4, r);
  bg *= mix(mix(0.72, 0.965, th), 1.0, pool) * mix(1.0 + 0.5 * pool * pool, 1.0, th);
  // something colourful stands in the light, and the dark around it takes a little of that
  bg += uTint * pool * pool * pool * (1.0 - th);
  // the wall meets the floor in a soft shade
  float corner = vFace > 0.5 ? smoothstep(2.6, 0.0, vWorld.z + 3.5) : smoothstep(0.9, 0.0, vWorld.y + 0.24) * 0.6;
  bg *= 1.0 - corner * mix(0.24, 0.035, th);
  float drawn = 1.0 - smoothstep(uReveal * 9.0 - 1.6, uReveal * 9.0, length(vWorld - vec3(0.0, 0.0, -0.5)));
  // the lines hold back where the words are
  vec2 at = gl_FragCoord.xy / uPx;
  float calm = smoothstep(0.0, 110.0, length(max(max(uCalm.xy - at, at - uCalm.zw), 0.0)));
  gl_FragColor = vec4(mix(bg, grid, line * drawn * mix(0.35, 1.0, pool) * mix(0.38, 1.0, calm)), 1.0);
  #include <colorspace_fragment>
}
`;

export class Room {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly reveal = { value: 1 };
  readonly slide = { value: 0 };
  /** what the dark takes on now, and what it is on its way to (linear light, already as faint as it is drawn) */
  private readonly glow = new THREE.Color(0, 0, 0);
  private readonly calm = new THREE.Vector4(0, 0, 0, 0);
  private readonly toGlow = new THREE.Color(0, 0, 0);

  constructor() {
    const cu = colorUniforms('bg', 'grid');
    this.material = new THREE.ShaderMaterial({
      name: 'stage:room',
      uniforms: {
        ...envUniforms(),
        ...(cu.uniforms as Record<string, THREE.IUniform>),
        uPx: SHARED.uPx,
        uReveal: this.reveal,
        uSlide: this.slide,
        uTint: { value: this.glow },
        uCalm: { value: this.calm },
        uCell: { value: 0.7 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    const { floor: f, ceil: c, back: b, front: d, half: w } = ROOM;
    // three rectangles: floor, back wall, ceiling
    const quads: [number[], number[]][] = [
      [[-w, f, d, w, f, d, w, f, b, -w, f, b], [0, 1, 0]],
      [[-w, f, b, w, f, b, w, c, b, -w, c, b], [0, 0, 1]],
      [[-w, c, b, w, c, b, w, c, d, -w, c, d], [0, -1, 0]],
    ];
    const pos: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    quads.forEach(([p, n], i) => {
      pos.push(...p);
      for (let k = 0; k < 4; k++) nrm.push(...n);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'room';
  }

  /** where the back wall ends and the ceiling begins */
  set ceiling(y: number) {
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    if (pos.getY(6) === y) return;
    for (let i = 6; i < 12; i++) pos.setY(i, y);
    pos.needsUpdate = true;
  }

  /** the words are here: CSS pixels, from the lower left corner of the window */
  words(left: number, bottom: number, right: number, top: number) {
    this.calm.set(left, bottom, right, top);
  }

  /** the dark of the room takes on a little of this colour (null: none) */
  tint(color: string | null) {
    if (color) this.toGlow.set(color).multiplyScalar(TINT);
    else this.toGlow.setRGB(0, 0, 0);
  }

  update(dt: number) {
    this.glow.lerp(this.toGlow, 1 - Math.exp(-dt * 3.2));
  }

  /** the row has moved this far (m) */
  move(x: number) {
    const cell = this.material.uniforms.uCell.value as number;
    this.slide.value = x % cell;
  }

  dispose() {
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
