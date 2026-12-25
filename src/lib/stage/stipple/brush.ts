/**
 * A canvas full of brush strokes: a square tile, repeating without a seam, of
 * strokes that all run roughly along it, laid over one another. Painted
 * surfaces (oil.ts) look it up from the side a brush would have come from.
 *
 * Four numbers to a texel: how thick the paint lies, how light the stroke is
 * (one number for all of it, so that a whole stroke can be one shade), how much
 * of a second colour it has in it, and how the paint falls away across it.
 *
 * A pure function, seeded: the same canvas on every visit.
 */

export const CANVAS = 512;

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function brushTile(size = CANVAS, seed = 8) {
  const rnd = random(seed);
  const mask = size - 1;
  if (size & mask) throw new Error('a tile is a power of two');
  const high = new Float32Array(size * size).fill(0.3);
  const tone = new Float32Array(size * size).fill(0.5);
  const second = new Float32Array(size * size);
  const k = size / 512;
  const count = Math.round(560 * k * k);
  const hair = new Float32Array(64);
  const start = new Float32Array(64);
  const end = new Float32Array(64);
  for (let i = 0; i < count; i++) {
    let x = rnd() * size;
    let y = rnd() * size;
    let a = (rnd() + rnd() + rnd() - 1.5) * 0.3;
    const bend = (rnd() - 0.5) * 0.004;
    const long = 70 + 120 * rnd();
    const wide = 7 + 9 * rnd();
    const id = rnd();
    const two = Math.max(0, Math.min(1, (rnd() - 0.68) * 5));
    // every hair of the brush leaves its own furrow, and lets go at its own place
    const n = Math.min(63, Math.ceil(wide * 2));
    for (let j = 0; j <= n; j++) {
      hair[j] = rnd();
      start[j] = rnd() * 14;
      end[j] = long - rnd() * rnd() * 46;
    }
    for (let s = 0; s < long; s += 0.72) {
      const c = Math.cos(a);
      const d = Math.sin(a);
      // it presses hardest in the middle of the stroke
      const w = wide * (0.72 + 0.28 * Math.sin((Math.PI * s) / long));
      const body = 0.55 + 0.25 * Math.min(1, s / 26);
      for (let q = -w; q <= w; q += 0.72) {
        const f = ((q / w + 1) / 2) * n;
        const j = f | 0;
        if (s < start[j] || s > end[j]) continue;
        const h = hair[j] + (hair[j + 1 > n ? n : j + 1] - hair[j]) * (f - j);
        const edge = Math.abs(q) / w;
        const at = (Math.floor(y + c * q) & mask) * size + (Math.floor(x - d * q) & mask);
        // paint is pushed to the sides, and the hairs furrow it
        high[at] = body * (0.72 + 0.28 * h) + (edge > 0.82 ? 0.13 : 0);
        tone[at] = id * 0.86 + h * 0.14;
        second[at] = two * (0.65 + 0.35 * h);
      }
      a += bend;
      x += c * 0.72;
      y += d * 0.72;
    }
  }
  const out = new Uint8Array(size * size * 4);
  const b = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    const up = ((y - 1) & mask) * size;
    const down = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      out[i * 4] = b(high[i]);
      out[i * 4 + 1] = b(tone[i]);
      out[i * 4 + 2] = b(second[i]);
      out[i * 4 + 3] = b(0.5 + (high[down + x] - high[up + x]));
    }
  }
  return out;
}
