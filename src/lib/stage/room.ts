import * as THREE from 'three';
import { SHARED, ENV_GLSL, envUniforms, colorUniforms } from './shared';

/**
 * The perspective grid room: floor, ceiling, back and side walls as one
 * inward-facing box with thin anti-aliased lines. Its colours come from the
 * shared theme (and its halftone wave). The intro drives `reveal`: the lines
 * draw outward from the centre and the box grows into place.
 */

/**
 * On tall screens the camera stands far back and high up, and it must never
 * see past the room: `front` lies behind it, and the walls go on to `top`,
 * above the ceiling, which can only be seen from below.
 */
export const ROOM = { floor: -0.24, ceil: 3.1, top: 12, back: -2.6, side: 3.6, front: 24 };

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vN;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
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
uniform float uLineK;
varying vec3 vWorld;
varying vec3 vN;

float gridLine(vec2 p, float spacing, float width) {
  vec2 g = p / spacing;
  vec2 d = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-5));
  float l = min(d.x, d.y);
  return 1.0 - smoothstep(width - 0.5, width + 0.5, l);
}

void main() {
  float th = envAt(gl_FragCoord.xy);
  vec3 n = normalize(vN);
  vec2 uv = abs(n.y) > 0.5 ? vWorld.xz : (abs(n.z) > 0.5 ? vWorld.xy : vWorld.zy);
  float line = gridLine(uv, uCell, 0.5 * uPx);
  vec3 bg = mix(uBgD, uBgL, th);
  vec3 grid = mix(uGridD, uGridL, th);
  // a soft pool of light behind the subject, darker toward the corners
  float r = length(vec2(vWorld.x * 0.55, vWorld.y - 0.9));
  float pool = 1.0 - smoothstep(0.4, 4.0, r);
  bg *= mix(0.86, 1.0, pool) * mix(1.0, 1.06, pool * (1.0 - th));
  // the intro draws the grid outward from the centre
  float reveal = smoothstep(uReveal * 7.0 - 1.2, uReveal * 7.0, length(vWorld - vec3(0.0, 0.8, 0.0)));
  float k = line * uLineK * (1.0 - reveal) * mix(0.6, 1.0, pool);
  gl_FragColor = vec4(mix(bg, grid, k), 1.0);
  #include <colorspace_fragment>
}
`;

export class Room {
  readonly group = new THREE.Group();
  readonly material: THREE.ShaderMaterial;
  readonly reveal = { value: 1 };

  constructor() {
    const cu = colorUniforms('bg', 'grid');
    this.material = new THREE.ShaderMaterial({
      name: 'stage:room',
      uniforms: {
        ...envUniforms(),
        ...cu.uniforms,
        uPx: SHARED.uPx,
        uReveal: this.reveal,
        uCell: { value: 0.62 },
        uLineK: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: true,
    });
    const { floor, ceil, top, back, side, front } = ROOM;
    const w = side * 2;
    const h = top - floor;
    const d = front - back;
    const box = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
    // the third face is the ceiling (each face has its own four corners): it hangs lower than the walls reach
    const at = box.getAttribute('position');
    for (let i = 8; i < 12; i++) at.setY(i, ceil - floor - h / 2);
    // no front wall: the camera looks in through the open side
    const idx = box.getIndex()!;
    const groups = box.groups.filter((_, i) => i !== 4);
    const keep: number[] = [];
    for (const g of groups) for (let i = g.start; i < g.start + g.count; i++) keep.push(idx.getX(i));
    box.setIndex(keep);
    box.clearGroups();
    const mesh = new THREE.Mesh(box, this.material);
    mesh.position.set(0, floor + h / 2, back + d / 2);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.group.name = 'room';
  }

  dispose() {
    this.material.dispose();
    (this.group.children[0] as THREE.Mesh).geometry.dispose();
  }
}
