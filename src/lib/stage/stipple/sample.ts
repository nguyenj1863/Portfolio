/**
 * Stable stipple points on a mesh surface.
 *
 * 1. Candidates are placed in proportion to triangle area (systematic sampling
 *    along the cumulative area, a random point inside each chosen triangle), so
 *    density is even whatever the tessellation.
 * 2. They are then ranked as progressive blue noise: dart throwing at shrinking
 *    radii (4s, 2.8s, 2s, 1.4s, s) picks a well-spread subset first, then fills
 *    the gaps level by level; whatever no level accepted comes last. Any prefix
 *    of the ranking is evenly spread, so a shader can show "the first 30%" of the
 *    points (a lighter tone, a cheaper device) without clumps or holes.
 * 3. Output is sorted by rank, so a draw range is also a valid budget.
 *
 * Everything is seeded: the same mesh and seed give the same dots on every
 * visit, and nothing is resampled per frame. Pure functions (runs in a worker).
 */

export interface SampleIn {
  position: Float32Array;
  normal: Float32Array | null;
  index: Uint32Array | null;
  /** per-vertex ambient occlusion, 1 = open */
  ao: Float32Array | null;
  /** per-vertex surface tone (albedo multiplier), painted in Blender */
  tone?: Float32Array | null;
  uv: Float32Array | null;
  /** mean distance between neighbouring points, in the mesh's own units */
  spacing: number;
  seed: number;
  max: number;
}

export interface SampleOut {
  count: number;
  position: Float32Array;
  normal: Float32Array;
  ao: Float32Array;
  tone: Float32Array | null;
  rank: Float32Array;
  uv: Float32Array | null;
  ms: number;
}

export function mulberry32(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function samplePoints(inp: SampleIn): SampleOut {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const P = inp.position;
  const I = inp.index;
  const tris = I ? I.length / 3 : P.length / 9;
  const cdf = new Float64Array(tris);
  let area = 0;
  for (let t = 0; t < tris; t++) {
    const a = I ? I[t * 3] : t * 3;
    const b = I ? I[t * 3 + 1] : t * 3 + 1;
    const c = I ? I[t * 3 + 2] : t * 3 + 2;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    area += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    cdf[t] = area;
  }
  const s = inp.spacing;
  const n = Math.max(0, Math.min(inp.max, Math.round((area * 0.82) / (s * s))));
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const ao = new Float32Array(n);
  const tone = inp.tone ? new Float32Array(n) : null;
  const uv = inp.uv ? new Float32Array(n * 2) : null;
  const rnd = mulberry32(inp.seed);
  const N = inp.normal;
  const AO = inp.ao;
  const TN = inp.tone;
  const UV = inp.uv;
  const step = area / Math.max(1, n);
  let u = rnd() * step;
  let t = 0;
  for (let k = 0; k < n; k++, u += step) {
    while (t < tris - 1 && cdf[t] < u) t++;
    const a = I ? I[t * 3] : t * 3;
    const b = I ? I[t * 3 + 1] : t * 3 + 1;
    const c = I ? I[t * 3 + 2] : t * 3 + 2;
    const r1 = Math.sqrt(rnd());
    const r2 = rnd();
    const wa = 1 - r1, wb = r1 * (1 - r2), wc = r1 * r2;
    for (let j = 0; j < 3; j++) pos[k * 3 + j] = P[a * 3 + j] * wa + P[b * 3 + j] * wb + P[c * 3 + j] * wc;
    if (N) {
      let x = N[a * 3] * wa + N[b * 3] * wb + N[c * 3] * wc;
      let y = N[a * 3 + 1] * wa + N[b * 3 + 1] * wb + N[c * 3 + 1] * wc;
      let z = N[a * 3 + 2] * wa + N[b * 3 + 2] * wb + N[c * 3 + 2] * wc;
      const l = Math.hypot(x, y, z) || 1;
      x /= l; y /= l; z /= l;
      nrm[k * 3] = x; nrm[k * 3 + 1] = y; nrm[k * 3 + 2] = z;
    } else {
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      nrm[k * 3] = x / l; nrm[k * 3 + 1] = y / l; nrm[k * 3 + 2] = z / l;
    }
    ao[k] = AO ? AO[a] * wa + AO[b] * wb + AO[c] * wc : 1;
    if (tone && TN) tone[k] = TN[a] * wa + TN[b] * wb + TN[c] * wc;
    if (uv && UV) {
      uv[k * 2] = UV[a * 2] * wa + UV[b * 2] * wb + UV[c * 2] * wc;
      uv[k * 2 + 1] = UV[a * 2 + 1] * wa + UV[b * 2 + 1] * wb + UV[c * 2 + 1] * wc;
    }
  }
  const order = rankBlueNoise(pos, n, s, rnd);
  // reorder by rank
  const oPos = new Float32Array(n * 3);
  const oNrm = new Float32Array(n * 3);
  const oAo = new Float32Array(n);
  const oTone = tone ? new Float32Array(n) : null;
  const oRank = new Float32Array(n);
  const oUv = uv ? new Float32Array(n * 2) : null;
  for (let r = 0; r < n; r++) {
    const i = order[r];
    oPos[r * 3] = pos[i * 3]; oPos[r * 3 + 1] = pos[i * 3 + 1]; oPos[r * 3 + 2] = pos[i * 3 + 2];
    oNrm[r * 3] = nrm[i * 3]; oNrm[r * 3 + 1] = nrm[i * 3 + 1]; oNrm[r * 3 + 2] = nrm[i * 3 + 2];
    oAo[r] = ao[i];
    if (oTone && tone) oTone[r] = tone[i];
    oRank[r] = (r + 0.5) / n;
    if (oUv && uv) { oUv[r * 2] = uv[i * 2]; oUv[r * 2 + 1] = uv[i * 2 + 1]; }
  }
  const ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return { count: n, position: oPos, normal: oNrm, ao: oAo, tone: oTone, rank: oRank, uv: oUv, ms };
}

const HX = 73856093;
const HY = 19349663;
const HZ = 83492791;
/**
 * The 27 cells around a point, its own first and the corners last. Most points
 * are turned away by one close by, so this order finds that one soonest.
 */
const NEAR = new Int8Array(
  [-1, 0, 1]
    .flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z])))
    .sort((a, b) => a[0] ** 2 + a[1] ** 2 + a[2] ** 2 - (b[0] ** 2 + b[1] ** 2 + b[2] ** 2))
    .flat(),
);

/** progressive blue-noise order of the points (see the file comment) */
function rankBlueNoise(pos: Float32Array, n: number, s: number, rnd: () => number) {
  const order = new Uint32Array(n);
  if (n === 0) return order;
  const taken = new Uint8Array(n);
  const perm = new Uint32Array(n);
  for (let i = 0; i < n; i++) perm[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  let size = 1;
  while (size < n * 2) size <<= 1;
  const mask = size - 1;
  const head = new Int32Array(size);
  const next = new Int32Array(n);
  let m = 0;
  const radii = [4, 2.83, 2, 1.41, 1];
  for (const f of radii) {
    const r = f * s;
    const inv = 1 / r;
    const r2 = r * r;
    head.fill(-1);
    const insert = (i: number) => {
      const cx = Math.floor(pos[i * 3] * inv), cy = Math.floor(pos[i * 3 + 1] * inv), cz = Math.floor(pos[i * 3 + 2] * inv);
      const h = ((Math.imul(cx, HX) ^ Math.imul(cy, HY) ^ Math.imul(cz, HZ)) >>> 0) & mask;
      next[i] = head[h];
      head[h] = i;
    };
    for (let j = 0; j < m; j++) insert(order[j]);
    for (let k = 0; k < n; k++) {
      const i = perm[k];
      if (taken[i]) continue;
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const gx = x * inv, gy = y * inv, gz = z * inv;
      const cx = Math.floor(gx), cy = Math.floor(gy), cz = Math.floor(gz);
      // how far it is to the next cell on either side, in cells
      const lx = gx - cx, ly = gy - cy, lz = gz - cz;
      let ok = true;
      for (let c = 0; c < 81 && ok; c += 3) {
        const dx = NEAR[c], dy = NEAR[c + 1], dz = NEAR[c + 2];
        const ax = dx === 0 ? 0 : dx < 0 ? lx : 1 - lx;
        const ay = dy === 0 ? 0 : dy < 0 ? ly : 1 - ly;
        const az = dz === 0 ? 0 : dz < 0 ? lz : 1 - lz;
        // (a hair more than 1: the cell's edge is only as exact as the division was)
        if (ax * ax + ay * ay + az * az > 1.0001) continue;
        const h = ((Math.imul(cx + dx, HX) ^ Math.imul(cy + dy, HY) ^ Math.imul(cz + dz, HZ)) >>> 0) & mask;
        for (let j = head[h]; j >= 0; j = next[j]) {
          const ex = pos[j * 3] - x, ey = pos[j * 3 + 1] - y, ez = pos[j * 3 + 2] - z;
          if (ex * ex + ey * ey + ez * ez < r2) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        taken[i] = 1;
        order[m++] = i;
        insert(i);
      }
    }
  }
  for (let k = 0; k < n; k++) {
    const i = perm[k];
    if (!taken[i]) order[m++] = i;
  }
  return order;
}
