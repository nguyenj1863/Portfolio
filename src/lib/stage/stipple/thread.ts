import * as THREE from 'three';
import { createInkMaterial } from './ink';

/**
 * A stitch: a short thread laid along a line that can change from frame to
 * frame. The seal's mouth and brows are made of these.
 */

/** corners of its cross-section */
const ROUND = 6;
const P = new THREE.Vector3();
const T = new THREE.Vector3();
const S = new THREE.Vector3();
const N = new THREE.Vector3();
const OUT = new THREE.Vector3(0, 0, 1);

type Pair = [THREE.ColorRepresentation, THREE.ColorRepresentation];

export class Thread {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private readonly line: THREE.Vector3[];
  private readonly at: THREE.BufferAttribute;
  private readonly out: THREE.BufferAttribute;

  /** `n` points along it, `r` how thick it is (m) */
  constructor(
    private readonly n: number,
    private readonly r: number,
    c: { light: Pair; dark: Pair },
  ) {
    this.line = Array.from({ length: n }, () => new THREE.Vector3());
    const g = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(n * ROUND * 3), 3);
    this.out = new THREE.BufferAttribute(new Float32Array(n * ROUND * 3), 3);
    this.at.usage = this.out.usage = THREE.DynamicDrawUsage;
    g.setAttribute('position', this.at);
    g.setAttribute('normal', this.out);
    const index: number[] = [];
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < ROUND; j++) {
        const a = i * ROUND + j;
        const b = i * ROUND + ((j + 1) % ROUND);
        index.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
      }
    g.setIndex(index);
    this.material = createInkMaterial({ ...c, from: 0.5, to: 0, soft: 0.7, edge: 0 });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
  }

  /** lay it along a line: s runs from -1 to 1 */
  set(where: (s: number, out: THREE.Vector3) => void) {
    const { line, n, r } = this;
    for (let i = 0; i < n; i++) where((i / (n - 1)) * 2 - 1, line[i]);
    for (let i = 0; i < n; i++) {
      T.copy(line[Math.min(n - 1, i + 1)]).sub(line[Math.max(0, i - 1)]).normalize();
      S.crossVectors(OUT, T).normalize();
      N.crossVectors(T, S);
      const s = (i / (n - 1)) * 2 - 1;
      // round ends
      const w = r * Math.sqrt(Math.max(0.02, 1 - Math.abs(s) ** (n * 0.9)));
      for (let j = 0; j < ROUND; j++) {
        const a = (j / ROUND) * Math.PI * 2;
        P.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(N, Math.sin(a) * 0.62);
        this.at.setXYZ(i * ROUND + j, line[i].x + P.x * w, line[i].y + P.y * w, line[i].z + P.z * w + r * 0.25);
        P.normalize();
        this.out.setXYZ(i * ROUND + j, P.x, P.y, P.z);
      }
    }
    this.at.needsUpdate = this.out.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
