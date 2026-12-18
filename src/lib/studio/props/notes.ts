import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createMaterial, createOutline, addOutlineNormals, type StudioMaterial } from '../materials';

/**
 * Music notes that float off the record: chunky, extruded, a few of them
 * orange. They are physical props, not particles: each one pops in with
 * overshoot, drifts on a wobbling arc and shrinks away. One can be taken
 * over by a clip (the escaping note he catches).
 */

function noteGeometry(double: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const head = new THREE.SphereGeometry(0.03, 20, 14);
  head.scale(1.3, 0.95, 0.75);
  head.rotateZ(0.45);
  head.translate(0, 0, 0);
  parts.push(head);
  const stem = new THREE.CylinderGeometry(0.0055, 0.0055, 0.11, 10);
  stem.translate(0.034, 0.055, 0);
  parts.push(stem);
  if (double) {
    const head2 = head.clone().translate(0.075, 0.018, 0);
    const stem2 = stem.clone().translate(0.075, 0.018, 0);
    const beam = new THREE.BoxGeometry(0.086, 0.018, 0.014);
    beam.rotateZ(0.22);
    beam.translate(0.072, 0.112, 0);
    parts.push(head2, stem2, beam);
  } else {
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.bezierCurveTo(0.03, -0.01, 0.045, -0.03, 0.03, -0.065);
    flagShape.bezierCurveTo(0.04, -0.04, 0.02, -0.02, 0, -0.022);
    const flag = new THREE.ExtrudeGeometry(flagShape, { depth: 0.01, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 10 });
    flag.translate(0.034, 0.11, -0.005);
    parts.push(flag);
  }
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)).map((p) => {
    p.deleteAttribute('uv');
    return p;
  }));
  g.computeVertexNormals();
  addOutlineNormals(g);
  return g;
}

interface Note {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  age: number;
  spin: number;
  seed: number;
  active: boolean;
  held: boolean;
}

export class Notes {
  /** set while a set that is leaving ticks */
  hushed = false;
  readonly group = new THREE.Group();
  private pool: Note[] = [];
  private mats: { white: StudioMaterial; orange: StudioMaterial };

  constructor(count = 14) {
    const geos = [noteGeometry(false), noteGeometry(true)];
    this.mats = { white: createMaterial('Letter'), orange: createMaterial('Accent') };
    const ol = createOutline({ smoothNormals: true, width: 1.4 });
    for (let i = 0; i < count; i++) {
      const orange = i % 4 === 0;
      const mesh = new THREE.Mesh(geos[i % 3 === 0 ? 1 : 0], orange ? this.mats.orange : this.mats.white);
      mesh.add(new THREE.Mesh(mesh.geometry, ol));
      mesh.castShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({ mesh, vel: new THREE.Vector3(), life: 2.6, age: 0, spin: 0, seed: Math.random() * 10, active: false, held: false });
    }
  }

  /** release a note at `from` (world) drifting with `vel`; returns it so a clip can take it over */
  spawn(from: THREE.Vector3, vel: THREE.Vector3, opts: { orange?: boolean; life?: number } = {}) {
    if (this.hushed) return null;
    let n = this.pool.find((x) => !x.active && (opts.orange === undefined || (x.mesh.material === this.mats.orange) === opts.orange));
    if (!n) n = this.pool.find((x) => !x.active);
    if (!n) return null;
    n.active = true;
    n.held = false;
    n.age = 0;
    n.life = opts.life ?? 2.4 + Math.random() * 0.8;
    n.mesh.position.copy(from);
    n.vel.copy(vel);
    n.spin = (Math.random() - 0.5) * 2.4;
    n.mesh.visible = true;
    n.mesh.scale.setScalar(0.001);
    return n;
  }

  /** a clip takes a note over: it stops drifting and goes where it's put */
  hold(n: Note, at: THREE.Vector3, scale = 1) {
    n.held = true;
    n.mesh.position.copy(at);
    n.mesh.scale.setScalar(scale);
  }

  release(n: Note, vel?: THREE.Vector3) {
    n.held = false;
    if (vel) n.vel.copy(vel);
  }

  pop(n: Note) {
    n.age = Math.max(n.age, n.life - 0.2);
    n.held = false;
  }

  update(dt: number) {
    for (const n of this.pool) {
      if (!n.active) continue;
      n.age += dt;
      if (n.age >= n.life) {
        n.active = false;
        n.mesh.visible = false;
        continue;
      }
      if (n.held) continue;
      const t = n.age;
      // drift: buoyant, slowed by air, swaying side to side
      n.vel.y += (0.05 - n.vel.y * 0.6) * dt;
      n.vel.x += Math.sin(t * 3 + n.seed) * 0.05 * dt;
      n.vel.multiplyScalar(1 - 0.4 * dt);
      n.mesh.position.addScaledVector(n.vel, dt);
      n.mesh.rotation.set(Math.sin(t * 2 + n.seed) * 0.25, Math.sin(t * 1.3 + n.seed) * 0.6, Math.sin(t * 2.6 + n.seed) * 0.35 + n.spin * t * 0.2);
      // pop in with overshoot, shrink out
      const inK = Math.min(1, t / 0.35);
      const grow = 1 + Math.sin(inK * Math.PI) * 0.35 * (1 - inK) + (inK < 1 ? inK - 1 : 0);
      const out = Math.min(1, (n.life - t) / 0.45);
      n.mesh.scale.setScalar(Math.max(0.001, grow * out));
    }
  }
}
