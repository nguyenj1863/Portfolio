/**
 * The tangle of loose wool that felt is made of: a square tile of a few
 * thousand fine curved fibres lying over and under one another. It repeats
 * without a seam, and a surface looks it up from three sides at once
 * (felt.ts), so a thing needs no texture coordinates to be made of wool.
 *
 * Four numbers to a texel: how high the topmost fibre lies, how that height
 * falls away to the right and downward (so light can catch it), and how light
 * that one fibre is.
 *
 * A pure function, seeded: the same wool on every visit.
 */

export const TILE = 512;

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fibreTile(size = TILE, seed = 5) {
  const rnd = random(seed);
  const mask = size - 1;
  if (size & mask) throw new Error('a tile is a power of two');
  const high = new Float32Array(size * size);
  const tone = new Float32Array(size * size).fill(0.5);
  const k = size / 512;
  const count = Math.round(4400 * k * k);
  for (let i = 0; i < count; i++) {
    let x = rnd() * size;
    let y = rnd() * size;
    let a = rnd() * Math.PI * 2;
    // most of them bend a little one way all along; a few curl up
    const curl = (rnd() - 0.5) * (rnd() < 0.16 ? 0.09 : 0.026);
    let sway = 0;
    const long = 46 + 130 * rnd() * rnd();
    const wide = 1.05 + 0.75 * rnd();
    const z = 0.22 + 0.62 * rnd();
    const light = rnd();
    const over = rnd() * 6.283;
    const weave = 0.05 + 0.05 * rnd();
    for (let s = 0; s < long; ) {
      const c = Math.cos(a);
      const d = Math.sin(a);
      const flat = Math.abs(c) > Math.abs(d);
      const run = 1 / (flat ? Math.abs(c) : Math.abs(d));
      const across = 1 / run;
      // it dips under its neighbours and comes up again, and is thin at both ends
      const tip = Math.min(1, s / 12, (long - s) / 12);
      const h = (z + 0.16 * Math.sin(over + s * weave)) * (0.45 + 0.55 * tip);
      const w = wide * (0.5 + 0.5 * tip);
      const mid = flat ? y : x;
      const from = Math.floor(mid - w * run);
      const to = Math.ceil(mid + w * run);
      for (let j = from; j <= to; j++) {
        const q = ((j - mid) * across) / w;
        const up = 1 - q * q;
        if (up <= 0) continue;
        const at = flat ? ((j & mask) * size + (Math.floor(x) & mask)) : ((Math.floor(y) & mask) * size + (j & mask));
        const v = h * (0.55 + 0.45 * up);
        if (v > high[at]) {
          high[at] = v;
          tone[at] = light;
        }
      }
      sway += (rnd() - 0.5) * 0.004;
      a += (curl + sway) * run;
      x += c * run;
      y += d * run;
      s += run;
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
      out[i * 4 + 1] = b(0.5 + 0.5 * (high[y * size + ((x + 1) & mask)] - high[y * size + ((x - 1) & mask)]));
      out[i * 4 + 2] = b(0.5 + 0.5 * (high[down + x] - high[up + x]));
      out[i * 4 + 3] = b(tone[i]);
    }
  }
  return out;
}
