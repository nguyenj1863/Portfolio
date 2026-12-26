import * as THREE from 'three';
import type { Kit } from './kit';

/**
 * The strawberry (build_dessert.py): whole, or with a bite out of it. On the
 * homepage the arm feeds it to the seal; on the last page the rest of it lies
 * where it was put down there.
 */

/** what is left of a strawberry where somebody has bitten into it */
const FLESH = /* glsl */ `
void paint(vec3 at, float th, inout vec3 hi, inout vec3 lo, inout float soft, inout float gloss) {
  float r = length(at.xz) / 0.098;
  float a = atan(at.z, at.x);
  // pale in the middle, with fine pale threads out to the red under the skin
  float thread = 0.5 + 0.5 * sin(a * 23.0 + 2.0 * sin(a * 5.0));
  vec3 pale = vec3(0.93, 0.62, 0.47);
  vec3 pink = vec3(0.80, 0.2, 0.13);
  vec3 col = mix(pale, pink, smoothstep(0.25, 0.92, r + 0.16 * (thread - 0.5) * smoothstep(0.15, 0.5, r)));
  col = mix(col, vec3(0.96, 0.78, 0.64), (1.0 - smoothstep(0.1, 0.2, r)) * 0.7);
  hi = col;
  lo = col * vec3(0.42, 0.24, 0.2);
}
`;

/** everything of it that catches the pointer */
export const BERRY = ['berry', 'bitten', 'flesh', 'leaves'];

export class Berry {
  /** its tip is where this is; it stands along y */
  readonly root: THREE.Object3D;
  /** it has been bitten into */
  bitten = false;
  private readonly bites = { value: 0 };

  /** (while the kit is loading: it gives two of its parts their own look) */
  constructor(private readonly kit: Kit) {
    this.root = kit.get('berry');
    kit.dress(kit.get('flesh'), { as: 'ink', light: ['#F0A58A', '#F0A58A'], dark: ['#7A2A1C', '#7A2A1C'], from: 0.5, to: -0.3, soft: 0.8, pale: 0.8, edge: 0, ao: 0.5, gloss: 0.12, paint: FLESH });
    // the seeds that were on what is gone went with it
    const seeds = kit.get('seeds');
    const at = seeds.userData.bites as number[];
    const balls = Array.from({ length: at.length / 4 }, (_, i) => new THREE.Vector4(...(at.slice(i * 4, i * 4 + 4) as [number, number, number, number])));
    kit.dress(seeds, {
      as: 'ink',
      light: ['#E2BE6B', '#E2BE6B'],
      dark: ['#7A5520', '#7A5520'],
      edge: 0,
      deform: /* glsl */ `
uniform vec4 uBalls[${balls.length}];
uniform float uBitten;
void deform(inout vec3 p, inout vec3 n) {
  for (int i = 0; i < ${balls.length}; i++) if (uBitten > 0.5 && length(p - uBalls[i].xyz) < uBalls[i].w + 0.004) p = vec3(0.0, 0.2, 0.0);
}
`,
      uniforms: { uBalls: { value: balls }, uBitten: this.bites },
    });
  }

  whole(yes: boolean) {
    this.bitten = !yes;
    (this.kit.get('berry').material as THREE.Material).visible = yes;
    for (const n of ['bitten', 'flesh']) this.kit.get(n).visible = !yes;
    this.bites.value = yes ? 0 : 1;
  }

  /** it is there (1), or gone to dots (0) */
  appear(k: number) {
    for (const n of ['berry', 'bitten', 'flesh', 'seeds', 'leaves']) this.kit.uniforms(n).uAppear.value = k;
    this.root.visible = k > 0;
  }
}
