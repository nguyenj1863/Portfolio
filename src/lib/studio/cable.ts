import * as THREE from 'three';
import { createMaterial } from './materials';

/**
 * The headphone cable: a Verlet rope pinned to the left cup and the jack on
 * the back of the deck. It sags under gravity, swings when he moves his head,
 * slides over his shoulder and the deck instead of passing through them, and
 * is drawn as a tube rebuilt in place each frame.
 */

export interface Collider {
  /** sphere centre (world, updated by the owner) and radius */
  c: THREE.Vector3;
  r: number;
}

export class Cable {
  readonly mesh: THREE.Mesh;
  private n: number;
  private p: THREE.Vector3[];
  private q: THREE.Vector3[];
  private geo: THREE.BufferGeometry;
  private radial = 6;
  private radius: number;
  private segLen = 0.05;
  colliders: Collider[] = [];
  /** axis-aligned boxes (world) the rope can't enter */
  boxes: THREE.Box3[] = [];
  private init = false;
  enabled = true;

  constructor(points = 26, radius = 0.0042) {
    this.n = points;
    this.radius = radius;
    this.p = Array.from({ length: points }, () => new THREE.Vector3());
    this.q = Array.from({ length: points }, () => new THREE.Vector3());
    this.geo = new THREE.BufferGeometry();
    const verts = points * this.radial;
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < points - 1; i++)
      for (let j = 0; j < this.radial; j++) {
        const a = i * this.radial + j;
        const b = i * this.radial + ((j + 1) % this.radial);
        const c = a + this.radial;
        const d = b + this.radial;
        idx.push(a, c, b, b, c, d);
      }
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, createMaterial('Cable'));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** total rope length (m) */
  length = 0.78;

  update(dt: number, a: THREE.Vector3, b: THREE.Vector3) {
    const n = this.n;
    // (re)lay the rope when it starts or an end teleports (chapter jump)
    if (this.init && (this.p[0].distanceToSquared(a) > 0.04 || this.p[n - 1].distanceToSquared(b) > 0.04)) this.init = false;
    if (!this.init) {
      if (a.distanceToSquared(b) < 1e-4) return;
      const len = Math.max(this.length, a.distanceTo(b) * 1.1);
      this.segLen = len / (n - 1);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        this.p[i].lerpVectors(a, b, t);
        this.p[i].y -= Math.sin(t * Math.PI) * len * 0.25;
        this.q[i].copy(this.p[i]);
      }
      this.init = true;
    }
    if (dt > 0 && this.enabled) {
      const h = Math.min(dt, 1 / 30);
      const g = -9.8 * h * h;
      for (let i = 1; i < n - 1; i++) {
        const p = this.p[i];
        const q = this.q[i];
        const vx = (p.x - q.x) * 0.985;
        const vy = (p.y - q.y) * 0.985;
        const vz = (p.z - q.z) * 0.985;
        q.copy(p);
        p.x += vx;
        p.y += vy + g;
        p.z += vz;
      }
    }
    this.p[0].copy(a);
    this.p[n - 1].copy(b);
    for (let it = 0; it < 14; it++) {
      for (let i = 0; i < n - 1; i++) {
        const p0 = this.p[i];
        const p1 = this.p[i + 1];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const dz = p1.z - p0.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const diff = (d - this.segLen) / d;
        const w0 = i === 0 ? 0 : 0.5;
        const w1 = i + 1 === n - 1 ? 0 : 0.5;
        const s = w0 + w1 || 1;
        p0.x += dx * diff * (w0 / s);
        p0.y += dy * diff * (w0 / s);
        p0.z += dz * diff * (w0 / s);
        p1.x -= dx * diff * (w1 / s);
        p1.y -= dy * diff * (w1 / s);
        p1.z -= dz * diff * (w1 / s);
      }
      for (let i = 1; i < n - 1; i++) this.collide(this.p[i]);
    }
    this.build();
  }

  private collide(p: THREE.Vector3) {
    const r = this.radius * 1.5;
    if (p.y < r) p.y = r;
    for (const c of this.colliders) {
      const dx = p.x - c.c.x;
      const dy = p.y - c.c.y;
      const dz = p.z - c.c.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const min = c.r + r;
      if (d < min && d > 1e-6) {
        const k = min / d;
        p.set(c.c.x + dx * k, c.c.y + dy * k, c.c.z + dz * k);
      }
    }
    for (const b of this.boxes) {
      if (p.x > b.min.x - r && p.x < b.max.x + r && p.y > b.min.y - r && p.y < b.max.y + r && p.z > b.min.z - r && p.z < b.max.z + r) {
        // push out through the nearest face
        const opts = [
          [p.x - (b.min.x - r), 0],
          [b.max.x + r - p.x, 1],
          [p.y - (b.min.y - r), 2],
          [b.max.y + r - p.y, 3],
          [p.z - (b.min.z - r), 4],
          [b.max.z + r - p.z, 5],
        ].sort((u, v) => u[0] - v[0]);
        const f = opts[0][1];
        if (f === 0) p.x = b.min.x - r;
        else if (f === 1) p.x = b.max.x + r;
        else if (f === 2) p.y = b.min.y - r;
        else if (f === 3) p.y = b.max.y + r;
        else if (f === 4) p.z = b.min.z - r;
        else p.z = b.max.z + r;
      }
    }
  }

  private t = new THREE.Vector3();
  private u = new THREE.Vector3();
  private v = new THREE.Vector3();
  private build() {
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = this.n;
    let prevU = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < n; i++) {
      const a = this.p[Math.max(0, i - 1)];
      const b = this.p[Math.min(n - 1, i + 1)];
      this.t.subVectors(b, a).normalize();
      // parallel transport of the frame keeps the tube from twisting
      this.u.copy(prevU).addScaledVector(this.t, -prevU.dot(this.t));
      if (this.u.lengthSq() < 1e-6) this.u.set(0, 1, 0).addScaledVector(this.t, -this.t.y);
      this.u.normalize();
      this.v.crossVectors(this.t, this.u);
      prevU = this.u.clone();
      const c = this.p[i];
      for (let j = 0; j < this.radial; j++) {
        const ang = (j / this.radial) * Math.PI * 2;
        const cx = Math.cos(ang);
        const sx = Math.sin(ang);
        const nx = this.u.x * cx + this.v.x * sx;
        const ny = this.u.y * cx + this.v.y * sx;
        const nz = this.u.z * cx + this.v.z * sx;
        const k = i * this.radial + j;
        pos.setXYZ(k, c.x + nx * this.radius, c.y + ny * this.radius, c.z + nz * this.radius);
        nor.setXYZ(k, nx, ny, nz);
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }

  /** a tug: kick the middle of the rope (used when he yanks his head or the cable snags) */
  tug(dir: THREE.Vector3, amount: number) {
    const n = this.n;
    for (let i = 1; i < n - 1; i++) {
      const w = Math.sin((i / (n - 1)) * Math.PI);
      this.q[i].addScaledVector(dir, -amount * w);
    }
  }
}
