/**
 * Loads point-cloud targets baked by assets-src/blender/build_point_targets.py.
 * See that script for the binary layout. Every target has the same point
 * count and particle i sits in a comparable place in every target.
 */
export const SHAPE_NAMES = [
  'disc',
  'studypet',
  'aasha',
  'chromaticity',
  'greenshift',
  'character',
  'karbon',
  'kal',
  'guelph',
  'codeninjas',
  'roblox',
  'turntable',
] as const;

export type ShapeName = (typeof SHAPE_NAMES)[number];

export interface ShapeInfo {
  file: string;
  extent: [number, number, number];
  view: { pitch: number; yaw: number };
  accent: number;
  note: string;
}

export interface Manifest {
  version: number;
  count: number;
  /** points per chunk (version 2+); a prefix of chunks is an even subset */
  chunk?: number;
  targets: Record<string, ShapeInfo>;
}

export interface Shape {
  name: ShapeName;
  count: number;
  positions: Float32Array; // xyz in [-1, 1]
  normals: Float32Array;
  tone: Float32Array; // 0..1
  accent: Float32Array; // 0 or 1
  info: ShapeInfo;
}

const BASE = '/points/';
let manifestPromise: Promise<Manifest> | null = null;
const cache = new Map<ShapeName, Promise<Shape>>();

export function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(BASE + 'manifest.json').then((r) => {
      if (!r.ok) throw new Error('point manifest ' + r.status);
      return r.json() as Promise<Manifest>;
    });
    manifestPromise.catch(() => {
      manifestPromise = null;
    });
  }
  return manifestPromise;
}

const BYTES_PER_POINT = 7;

/**
 * Files are a sequence of chunks of `chunk` points; inside a chunk the data is
 * planar: u32 positions (11-11-10 bits), int8×2 octahedral normals, then u8
 * tone (7 bits) with the accent flag in the top bit.
 */
function decode(name: ShapeName, buf: ArrayBuffer, chunk: number, info: ShapeInfo, count: number): Shape {
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const tone = new Float32Array(count);
  const accent = new Float32Array(count);
  for (let start = 0; start < count; start += chunk) {
    const base = start * BYTES_PER_POINT;
    const packed = new Uint32Array(buf, base, chunk);
    const oct = new Int8Array(buf, base + chunk * 4, chunk * 2);
    const tb = new Uint8Array(buf, base + chunk * 6, chunk);
    const end = Math.min(count, start + chunk);
    for (let i = start; i < end; i++) {
      const j = i - start;
      const p = packed[j];
      positions[i * 3] = ((p & 2047) / 2047) * 2 - 1;
      positions[i * 3 + 1] = (((p >>> 11) & 2047) / 2047) * 2 - 1;
      positions[i * 3 + 2] = (((p >>> 22) & 1023) / 1023) * 2 - 1;
      let x = oct[j * 2] / 127;
      let y = oct[j * 2 + 1] / 127;
      const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) {
        const ox = x;
        x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
        y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
      }
      const l = Math.hypot(x, y, z) || 1;
      normals[i * 3] = x / l;
      normals[i * 3 + 1] = y / l;
      normals[i * 3 + 2] = z / l;
      tone[i] = (tb[j] & 127) / 127;
      accent[i] = tb[j] >> 7;
    }
  }
  return { name, count, positions, normals, tone, accent, info };
}

/** Load a target and keep the first `count` points (an evenly spread subset). */
export function loadShape(name: ShapeName, count: number): Promise<Shape> {
  const cached = cache.get(name);
  if (cached) return cached;
  const p = loadManifest().then(async (m) => {
    const info = m.targets[name];
    if (!info) throw new Error('unknown point target ' + name);
    const chunk = m.chunk ?? m.count;
    const n = Math.min(count, m.count);
    // fetch only the chunks this quality tier needs (servers without range support send it all)
    const bytes = Math.ceil(n / chunk) * chunk * BYTES_PER_POINT;
    const r = await fetch(BASE + info.file, bytes < m.count * BYTES_PER_POINT ? { headers: { Range: `bytes=0-${bytes - 1}` } } : undefined);
    if (!r.ok) throw new Error('point target ' + name + ' ' + r.status);
    const buf = await r.arrayBuffer();
    if (buf.byteLength < bytes) throw new Error('point target ' + name + ' truncated');
    return decode(name, buf, chunk, info, n);
  });
  p.catch(() => cache.delete(name));
  cache.set(name, p);
  return p;
}

export function clearShapeCache() {
  cache.clear();
}
