/**
 * The dots every drawn surface shares: a small block of space, filled with
 * points that keep their distance from one another. A surface cuts through the
 * block wherever it is, so its dots belong to the object: they turn with it,
 * never flicker, and need neither texture coordinates nor points of their own.
 *
 * Each voxel holds how dark a place has to be before it is ink. In a light
 * shade only a few dots are over that threshold, far apart; the darker it gets,
 * the more there are, then they grow, and in full shadow they close up. The
 * thresholds are evened out, so a shade of 30% is 30% ink.
 *
 * The block repeats. Surfaces look it up along axes that are turned at an odd
 * angle (GRAIN_TURN), so even a flat one never cuts it the same way twice.
 *
 * Pure functions, seeded: the same block on every visit.
 */

/** voxels along an edge of the block, and between two dots */
export const GRAIN = 80;
export const GRAIN_STEP = 5;
/** so the block is this many dots wide */
export const GRAIN_SPAN = GRAIN / GRAIN_STEP;

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** points in a cube of `span` units that wraps round, in an order of which every beginning is evenly spread */
export function grainPoints(span = GRAIN_SPAN, seed = 11) {
  const rnd = random(seed);
  const pts: number[] = [];
  for (const r of [3.2, 2.5, 2, 1.6, 1.28, 1.05, 0.9]) {
    // a grid of cells no smaller than the radius
    const m = Math.max(3, Math.floor(span / r));
    const cell = span / m;
    const grid: number[][] = Array.from({ length: m * m * m }, () => []);
    const at = (v: number) => Math.min(m - 1, Math.floor(v / cell));
    const put = (i: number) => grid[(at(pts[i + 2]) * m + at(pts[i + 1])) * m + at(pts[i])].push(i);
    for (let i = 0; i < pts.length; i += 3) put(i);
    const tries = Math.round((9 * span * span * span) / (r * r * r));
    for (let n = 0; n < tries; n++) {
      const x = rnd() * span;
      const y = rnd() * span;
      const z = rnd() * span;
      const cx = at(x);
      const cy = at(y);
      const cz = at(z);
      let free = true;
      for (let c = 0; c < 27 && free; c++) {
        const gx = (cx + (c % 3) - 1 + m) % m;
        const gy = (cy + (Math.floor(c / 3) % 3) - 1 + m) % m;
        const gz = (cz + Math.floor(c / 9) - 1 + m) % m;
        for (const i of grid[(gz * m + gy) * m + gx]) {
          let dx = Math.abs(pts[i] - x);
          let dy = Math.abs(pts[i + 1] - y);
          let dz = Math.abs(pts[i + 2] - z);
          if (dx > span / 2) dx = span - dx;
          if (dy > span / 2) dy = span - dy;
          if (dz > span / 2) dz = span - dz;
          if (dx * dx + dy * dy + dz * dz < r * r) {
            free = false;
            break;
          }
        }
      }
      if (!free) continue;
      pts.push(x, y, z);
      put(pts.length - 3);
    }
  }
  return pts;
}

/** a dot's radius when it appears, in steps */
const DOT = 0.4;
/** how much darker it has to be for a dot of rank 0 to reach this far (in steps) */
const reach = (x: number) => (x < DOT * 0.7 ? (x / (DOT * 0.7)) * 0.08 : x < DOT * 1.4 ? 0.08 + ((x - DOT * 0.7) / (DOT * 0.7)) * 0.92 : 1 + (x - DOT * 1.4) * 2.4);

/** the block: GRAIN³ thresholds, 0 (ink almost everywhere) to 255 (ink only in the deepest shade) */
export function grainVolume(n = GRAIN, step = GRAIN_STEP, seed = 11): Uint8Array<ArrayBuffer> {
  const span = n / step;
  const pts = grainPoints(span, seed);
  const count = pts.length / 3;
  const field = new Float32Array(n * n * n).fill(1e3);
  const far = Math.ceil(step * 1.12);
  // the same for every point: how far each voxel round it is
  const wrap = (v: number) => ((v % n) + n) % n;
  for (let i = 0; i < count; i++) {
    const rank = i / count;
    const x = pts[i * 3] * step;
    const y = pts[i * 3 + 1] * step;
    const z = pts[i * 3 + 2] * step;
    const X = Math.round(x);
    const Y = Math.round(y);
    const Z = Math.round(z);
    for (let k = Z - far; k <= Z + far; k++) {
      const dz = (k + 0.5 - z) ** 2;
      const pz = wrap(k) * n;
      for (let j = Y - far; j <= Y + far; j++) {
        const dy = dz + (j + 0.5 - y) ** 2;
        if (dy > far * far) continue;
        const py = (pz + wrap(j)) * n;
        for (let h = X - far; h <= X + far; h++) {
          const d = dy + (h + 0.5 - x) ** 2;
          if (d > far * far) continue;
          const t = rank + reach(Math.sqrt(d) / step);
          const at = py + wrap(h);
          if (t < field[at]) field[at] = t;
        }
      }
    }
  }
  // evened out: as many voxels under a threshold as the threshold says
  const BINS = 4096;
  const top = 4;
  const hist = new Uint32Array(BINS + 1);
  const bin = (v: number) => Math.min(BINS, Math.floor((v / top) * BINS));
  for (const v of field) hist[bin(v)]++;
  const cdf = new Float32Array(BINS + 1);
  let sum = 0;
  for (let b = 0; b <= BINS; b++) {
    sum += hist[b];
    cdf[b] = sum / field.length;
  }
  const out = new Uint8Array(n * n * n);
  for (let i = 0; i < field.length; i++) out[i] = Math.round(cdf[bin(field[i])] * 255);
  return out;
}
