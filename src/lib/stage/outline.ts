import * as THREE from 'three';
import { solids } from './solid.ts';
import type { Box } from './sweeps.ts';

/**
 * A coarse picture of a sculpture as it is seen from the front: which places
 * are taken. The labels round it are arranged by hand for a window with room
 * at both sides; in a narrower one they have to move, and this is how they
 * know where the sculpture is (labels.ts).
 *
 * It is taken once, when the sculpture has been made, on the plane through the
 * middle of the plate and from where the camera usually stands. That is a
 * little different in every window, but not by as much as a cell. What moves
 * over other places later is added by hand (sweeps.ts).
 */
const CELL = 0.04;
const LEFT = -2;
const LOW = -0.2;
const COLS = 100;
const ROWS = 62;
const EYE = { y: 1.03, z: 5.3 };
/** triangles of one mesh that are looked at: a finer one is sampled */
const FACES = 1400;

const M = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const COPY = new THREE.Matrix4();
const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const BOX = new THREE.Box3();

export class Outline {
  private readonly cells = new Uint8Array(COLS * ROWS);

  /** `frame`: what the sculpture is turned and scaled by; how far it is turned doesn't count. `later`: where else something of it will be */
  constructor(art: THREE.Object3D, frame: THREE.Object3D, later: readonly Box[] = []) {
    frame.updateWorldMatrix(true, false);
    art.updateMatrixWorld(true);
    INV.copy(frame.matrixWorld).invert().premultiply(COPY.makeScale(frame.scale.x, frame.scale.y, frame.scale.z));
    for (const m of solids(art)) {
      M.multiplyMatrices(INV, m.matrixWorld);
      const many = m as unknown as THREE.InstancedMesh;
      if (many.isInstancedMesh) this.copies(many);
      else this.faces(m.geometry);
    }
    for (const [x0, x1, y0, y1] of later) for (let x = x0; x < x1; x += CELL / 2) for (let y = y0; y < y1; y += CELL / 2) this.mark(x, y);
  }

  private copies(mesh: THREE.InstancedMesh) {
    const { geometry: g } = mesh;
    if (!g.boundingBox) g.computeBoundingBox();
    const to = M.clone();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, COPY);
      BOX.copy(g.boundingBox!).applyMatrix4(COPY.premultiply(to));
      if (BOX.isEmpty()) continue;
      const [a, b] = [P[0].copy(BOX.min), P[1].copy(BOX.max)].map(seen);
      for (let x = a.x; x <= b.x + CELL / 2; x += CELL / 2) for (let y = a.y; y <= b.y + CELL / 2; y += CELL / 2) this.mark(Math.min(x, b.x), Math.min(y, b.y));
    }
  }

  private faces(g: THREE.BufferGeometry) {
    const pos = g.getAttribute('position');
    const { index } = g;
    const total = Math.floor((index ? index.count : pos.count) / 3);
    const every = Math.max(1, Math.ceil(total / FACES));
    for (let t = 0; t < total; t += every) {
      const [a, b, c] = P.map((p, k) => seen(p.fromBufferAttribute(pos, index ? index.getX(t * 3 + k) : t * 3 + k).applyMatrix4(M)));
      const long = Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(b.x - c.x, b.y - c.y), Math.hypot(c.x - a.x, c.y - a.y));
      // points all over it, close enough to leave no cell out
      const n = Math.min(120, Math.ceil((long / CELL) * 1.4));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = n ? i / n : 0;
          const v = n ? j / n : 0;
          this.mark(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.y + (b.y - a.y) * u + (c.y - a.y) * v);
        }
    }
  }

  private mark(x: number, y: number) {
    const i = Math.floor((x - LEFT) / CELL);
    const j = Math.floor((y - LOW) / CELL);
    if (i >= 0 && i < COLS && j >= 0 && j < ROWS) this.cells[j * COLS + i] = 1;
  }

  /** how many of the cells within this much of a point are taken (m) */
  taken(x: number, y: number, hw: number, hh: number) {
    const i1 = Math.min(COLS - 1, Math.floor((x + hw - LEFT) / CELL));
    const j1 = Math.min(ROWS - 1, Math.floor((y + hh - LOW) / CELL));
    let n = 0;
    for (let j = Math.max(0, Math.floor((y - hh - LOW) / CELL)); j <= j1; j++) for (let i = Math.max(0, Math.floor((x - hw - LEFT) / CELL)); i <= i1; i++) n += this.cells[j * COLS + i];
    return n;
  }
}

/** where a point is on the plane through the middle of the plate, seen from in front of it */
function seen(p: THREE.Vector3) {
  const k = EYE.z / Math.max(0.5, EYE.z - p.z);
  p.x *= k;
  p.y = EYE.y + (p.y - EYE.y) * k;
  return p;
}
