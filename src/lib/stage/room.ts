import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';
import { FLOOR } from './letters';
import { PLATE } from './platform';

/**
 * The room the plate stands in: a floor, two side walls, a ceiling and a back
 * wall, hardly wider than the plate and open toward the visitor. It never
 * moves. Thin lines divide its walls into squares and all of them run toward
 * the middle of the window, which is what gives the picture its depth; its
 * corners are drawn a little stronger than the rest, and everything fades
 * toward the edges of the window, where the words are.
 *
 * During the opening it is a photographer's studio: no lines and no corners,
 * until the lights go down (`drawn`).
 *
 * The colours come from the shared theme and its halftone front.
 */

/** the side of a square, and the room in squares: half its width, how far back it goes; its ceiling (m) */
const CELL = 0.76;
export const ROOM = { half: CELL * 3, back: -CELL * 5, floor: FLOOR, ceil: FLOOR + CELL * 2.6, high: FLOOR + CELL * 5, front: 24 };

/** how much of a colour the room takes on */
const TINT = 0.013;

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vSide;
void main() {
  vWorld = position;
  vSide = normal;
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
uniform vec2 uRes;
uniform float uCeil;
uniform vec3 uTint;
uniform vec2 uMid;
uniform float uDrawn;
varying vec3 vWorld;
varying vec3 vSide;

// how much of a line there is where g is a whole number
float rule(float g, float wide) {
  float w = max(fwidth(g), 1e-5);
  float d = abs(fract(g - 0.5) - 0.5) / w;
  float l = 1.0 - smoothstep(0.5 * wide * uPx - 0.5, 0.5 * wide * uPx + 0.5, d);
  // where squares get smaller than a few pixels the lines give way to plain ground
  return l * (1.0 - smoothstep(0.06, 0.22, w));
}
// and at one place
float edge(float x) {
  float w = max(fwidth(x), 1e-5);
  return 1.0 - smoothstep(0.75 * uPx - 0.5, 0.75 * uPx + 0.5, abs(x) / w);
}

void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 bg = mix(uBgD, uBgL, th);
  vec3 grid = mix(uGridD, uGridL, th);
  // squares are counted from the back wall, from the floor and from the middle
  vec3 g = vec3(vWorld.x, vWorld.y - (${FLOOR.toFixed(3)}), vWorld.z - (${ROOM.back.toFixed(3)})) / ${CELL.toFixed(3)};
  bool flat_ = abs(vSide.y) > 0.5;
  bool wall = abs(vSide.x) > 0.5;
  float line = flat_ ? max(rule(g.x, 1.0), rule(g.z, 1.0)) : wall ? max(rule(g.z, 1.0), rule(g.y, 1.0)) : max(rule(g.x, 1.0), rule(g.y, 1.0));
  // the corners of the room
  float cornerX = edge(abs(vWorld.x) - ${ROOM.half.toFixed(3)});
  float cornerY = max(edge(vWorld.y - (${FLOOR.toFixed(3)})), edge(vWorld.y - uCeil));
  float cornerZ = edge(vWorld.z - (${ROOM.back.toFixed(3)}));
  float corner = flat_ ? max(cornerX, cornerZ) : wall ? max(cornerY, cornerZ) : max(cornerX, cornerY);

  // how far this is from the middle of the picture, in heights of the window
  vec2 at = (gl_FragCoord.xy - uMid) / uRes.y;
  float r = length(at * vec2(0.62, 0.9));
  float near = 1.0 - smoothstep(0.16, 0.66, r);
  // a pool of light round whatever stands in the middle; the room falls off toward its ends
  bg *= mix(mix(0.78, 0.972, th), mix(1.5, 1.0, th), near);
  // something colourful stands in the light, and the dark around it takes a little of that
  bg += uTint * near * near * (1.0 - th);
  // each wall has a light of its own, and they meet in a soft shade
  float shade = mix(1.0, flat_ ? (vSide.y > 0.0 ? 1.0 : 0.94) : wall ? 0.955 : 0.975, uDrawn);
  bg *= mix(mix(1.0, shade, 0.9), shade * 0.35 + 0.65, th);
  // under the plate
  if (vSide.y > 0.5) {
    float out_ = length(vWorld.xz) - ${(PLATE.radius - 0.24).toFixed(3)};
    bg *= 1.0 - (1.0 - smoothstep(-0.1, 0.62, out_)) * mix(0.62, 0.26, th);
  }
  // (its lines are drawn from the middle outward)
  float ink = max(line * 0.62, corner) * (uDrawn < 1.0 ? smoothstep(0.0, 0.3, uDrawn * 1.5 - r) * step(0.001, uDrawn) : 1.0);
  gl_FragColor = vec4(mix(bg, grid, ink * mix(0.12, 1.0, near)), 1.0);
  #include <colorspace_fragment>
}
`;

export class Room {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  /** what the dark takes on now, and what it is on its way to (linear light, already as faint as it is drawn) */
  private readonly glow = new THREE.Color(0, 0, 0);
  private readonly toGlow = new THREE.Color(0, 0, 0);
  private readonly mid = new THREE.Vector2();

  constructor() {
    const cu = colorUniforms('bg', 'grid');
    this.material = new THREE.ShaderMaterial({
      name: 'stage:room',
      uniforms: {
        ...envUniforms(),
        ...(cu.uniforms as Record<string, THREE.IUniform>),
        uPx: SHARED.uPx,
        uRes: SHARED.uRes,
        uTint: { value: this.glow },
        uMid: { value: this.mid },
        uDrawn: { value: 1 },
        uCeil: { value: ROOM.ceil },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      // it is behind everything, even what comes down through its ceiling
      depthWrite: false,
    });
    const { floor: f, ceil: c, back: b, front: d, half: w } = ROOM;
    // floor, back wall, ceiling, left and right
    const quads: [number[], number[]][] = [
      [[-w, f, d, w, f, d, w, f, b, -w, f, b], [0, 1, 0]],
      [[-w, f, b, w, f, b, w, c, b, -w, c, b], [0, 0, 1]],
      [[-w, c, b, w, c, b, w, c, d, -w, c, d], [0, -1, 0]],
      [[-w, f, d, -w, f, b, -w, c, b, -w, c, d], [1, 0, 0]],
      [[w, f, b, w, f, d, w, c, d, w, c, b], [-1, 0, 0]],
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

  /** how high the walls are: a portrait screen shows more of them */
  set ceiling(y: number) {
    const was = this.material.uniforms.uCeil.value as number;
    if (was === y) return;
    this.material.uniforms.uCeil.value = y;
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - was) < 1e-4) pos.setY(i, y);
    pos.needsUpdate = true;
  }

  /** how much of its lines is there: 1 all, 0 an empty studio */
  set drawn(k: number) {
    this.material.uniforms.uDrawn.value = k;
  }

  /** where on the window the picture is (NDC): the room is lightest there, and its lines are strongest */
  middle(x: number, y: number) {
    this.mid.set((x * 0.5 + 0.5) * SHARED.uRes.value.x, (y * 0.5 + 0.5) * SHARED.uRes.value.y);
  }

  /** the dark of the room takes on a little of this colour (null: none) */
  tint(color: string | null) {
    if (color) this.toGlow.set(color).multiplyScalar(TINT);
    else this.toGlow.setRGB(0, 0, 0);
  }

  update(dt: number) {
    this.glow.lerp(this.toGlow, 1 - Math.exp(-dt * 3.2));
  }

  dispose() {
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
