import * as THREE from 'three';

/**
 * A sheet of paper that bends: a grid whose points a scene puts where it
 * likes, every frame if it wants to. Its uv runs 0..1 from the lower left, so
 * a picture on it stays on it however it is bent.
 */
export class Sheet {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly nor: THREE.BufferAttribute;

  constructor(
    readonly w: number,
    readonly h: number,
    material: THREE.Material,
    private readonly nx = 24,
    private readonly ny = 1,
  ) {
    const n = (nx + 1) * (ny + 1);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 2);
    const index: number[] = [];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const k = j * (nx + 1) + i;
        uv[k * 2] = i / nx;
        uv[k * 2 + 1] = j / ny;
        if (i < nx && j < ny) index.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1);
      }
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.bend((x, y, out) => out.set(x, y, 0));
  }

  /** put every point of the sheet (x, y from its centre) somewhere */
  bend(fn: (x: number, y: number, out: THREE.Vector3) => void) {
    const { nx, ny, w, h, pos, nor } = this;
    const row = nx + 1;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        fn((i / nx - 0.5) * w, (j / ny - 0.5) * h, P);
        pos.setXYZ(j * row + i, P.x, P.y, P.z);
      }
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const k = j * row + i;
        A.fromBufferAttribute(pos, j * row + Math.min(nx, i + 1)).sub(P.fromBufferAttribute(pos, j * row + Math.max(0, i - 1)));
        B.fromBufferAttribute(pos, Math.min(ny, j + 1) * row + i).sub(P.fromBufferAttribute(pos, Math.max(0, j - 1) * row + i));
        A.cross(B).normalize();
        nor.setXYZ(k, A.x, A.y, A.z);
      }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    // the pointer finds it by its bounds
    this.mesh.geometry.computeBoundingSphere();
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
const P = new THREE.Vector3();
const A = new THREE.Vector3();
const B = new THREE.Vector3();
