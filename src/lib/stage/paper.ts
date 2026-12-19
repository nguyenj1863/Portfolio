import * as THREE from 'three';
import { fontFamilies } from './label';

/**
 * Scanned pages for the scenes that read documents (Karbon, Aasha). Each page
 * is drawn on a canvas and dotted: the red channel is the page's albedo (ink
 * is dark), the blue channel marks what may light up in emerald (a table's
 * rules, say). Everything on them is invented: no real company, person or
 * figure appears.
 *
 * Field rectangles come back in uv (v up), for annotations that point at the
 * place a value was read from.
 */

export type Rect = [u0: number, v0: number, u1: number, v1: number];

export interface PageArt {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  fields: Record<string, Rect>;
  /** width / height */
  aspect: number;
}

const W = 800;
const H = 1024;

/** a seeded random sequence, so a page is the same on every visit */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function fonts() {
  const fam = fontFamilies();
  try {
    await Promise.all([
      document.fonts.load(`800 66px ${fam.sans}`),
      document.fonts.load(`700 30px ${fam.sans}`),
      document.fonts.load(`500 22px ${fam.mono}`),
    ]);
  } catch {
    // fallback fonts still make a page
  }
  return fam;
}

interface Pen {
  g: CanvasRenderingContext2D;
  a: CanvasRenderingContext2D;
  fields: Record<string, Rect>;
  sans: string;
  mono: string;
  r: () => number;
}

function pen(seed: number, fam: { sans: string; mono: string }): { pen: Pen; alb: HTMLCanvasElement; acc: HTMLCanvasElement } {
  const alb = document.createElement('canvas');
  const acc = document.createElement('canvas');
  alb.width = acc.width = W;
  alb.height = acc.height = H;
  const g = alb.getContext('2d', { willReadFrequently: true })!;
  const a = acc.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  a.fillStyle = '#000';
  a.fillRect(0, 0, W, H);
  a.fillStyle = '#fff';
  a.strokeStyle = '#fff';
  return { pen: { g, a, fields: {}, sans: fam.sans, mono: fam.mono, r: rng(seed) }, alb, acc };
}

const shade = (k: number) => {
  const v = Math.round(255 * (1 - k));
  return `rgb(${v},${v},${v})`;
};

function bar(p: Pen, x: number, y: number, w: number, h: number, k = 0.55) {
  p.g.fillStyle = shade(k);
  p.g.fillRect(x, y, w, h);
}

function text(p: Pen, s: string, x: number, y: number, font: string, k = 0.92, align: CanvasTextAlign = 'left', field?: string) {
  p.g.font = font;
  p.g.textAlign = align;
  p.g.textBaseline = 'alphabetic';
  p.g.fillStyle = shade(k);
  p.g.fillText(s, x, y);
  if (field) {
    const m = p.g.measureText(s);
    const w = m.width;
    const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    const asc = m.actualBoundingBoxAscent || 20;
    const desc = m.actualBoundingBoxDescent || 4;
    p.fields[field] = [(x0 - 8) / W, 1 - (y + desc + 7) / H, (x0 + w + 8) / W, 1 - (y - asc - 7) / H];
  }
}

/** rules that may light up: drawn dark on the page and white in the accent mask */
function rule(p: Pen, x: number, y: number, w: number, h: number, k = 0.85) {
  bar(p, x, y, w, h, k);
  p.a.fillRect(x - 1, y - 1, w + 2, h + 2);
}

function paragraph(p: Pen, x: number, y: number, w: number, lines: number, gap = 22, h = 9, k = 0.5) {
  for (let i = 0; i < lines; i++) {
    const last = i === lines - 1;
    const lw = last ? w * (0.35 + p.r() * 0.35) : w * (0.88 + p.r() * 0.12);
    // words: a line broken into a few runs
    let cx = x;
    while (cx < x + lw - 12) {
      const ww = Math.min(x + lw - cx, 24 + p.r() * 70);
      bar(p, cx, y + i * gap, ww, h, k);
      cx += ww + 7 + p.r() * 4;
    }
  }
}

/** a scanner's marks: specks, a toner streak, the shadow of the binding edge, punched holes */
function scanned(p: Pen, holes = true) {
  const g = p.g;
  for (let i = 0; i < 320; i++) {
    g.fillStyle = shade(0.35 + p.r() * 0.5);
    const rr = 0.6 + p.r() * 1.5;
    g.beginPath();
    g.arc(p.r() * W, p.r() * H, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.07)';
  g.fillRect(W * 0.77, 0, 3, H);
  const edge = g.createLinearGradient(0, 0, 26, 0);
  edge.addColorStop(0, 'rgba(0,0,0,0.32)');
  edge.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = edge;
  g.fillRect(0, 0, 26, H);
  if (holes) {
    g.fillStyle = shade(0.9);
    for (const y of [H * 0.29, H * 0.71]) {
      g.beginPath();
      g.arc(30, y, 12, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function finish(p: Pen, alb: HTMLCanvasElement): PageArt {
  const g = p.g;
  const img = g.getImageData(0, 0, W, H);
  const mask = p.a.getImageData(0, 0, W, H).data;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 1] = d[i];
    d[i + 2] = mask[i];
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(alb);
  texture.colorSpace = THREE.NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return { canvas: alb, texture, fields: p.fields, aspect: W / H };
}

/** page one: an invoice with a table of line items, a total and a small figure */
export async function drawInvoice(seed = 7): Promise<PageArt> {
  const fam = await fonts();
  const { pen: p, alb } = pen(seed, fam);
  const g = p.g;
  const sans = fam.sans;
  const mono = fam.mono;
  // the sheet went through the scanner a little crooked
  g.save();
  p.a.save();
  for (const c of [g, p.a]) {
    c.translate(W / 2, H / 2);
    c.rotate(-0.007);
    c.translate(-W / 2, -H / 2);
  }
  // letterhead: an invented mark and the sender as bars
  g.strokeStyle = shade(0.92);
  g.lineWidth = 9;
  g.beginPath();
  g.arc(96, 98, 26, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = shade(0.92);
  g.beginPath();
  g.arc(96, 98, 9, 0, Math.PI * 2);
  g.fill();
  bar(p, 140, 80, 186, 18, 0.9);
  bar(p, 140, 108, 144, 10, 0.45);
  bar(p, 64, 150, 210, 9, 0.4);
  bar(p, 64, 168, 170, 9, 0.4);
  text(p, 'INVOICE', 736, 120, `800 66px ${sans}`, 0.95, 'right');
  text(p, 'No. 4471', 736, 166, `500 22px ${mono}`, 0.9, 'right', 'invoice');
  text(p, 'Issued 14 Feb 2026', 736, 198, `500 22px ${mono}`, 0.8, 'right');
  text(p, 'Due 28 Feb 2026', 736, 230, `500 22px ${mono}`, 0.9, 'right', 'due');
  text(p, 'BILL TO', 64, 214, `500 15px ${mono}`, 0.6);
  bar(p, 64, 228, 214, 13, 0.85);
  bar(p, 64, 250, 168, 10, 0.45);
  bar(p, 64, 270, 190, 10, 0.45);

  // the table: a dark header, five rows, ruled
  const cols = [64, 404, 500, 612, 736];
  const top = 316;
  const head = 42;
  const row = 46;
  const rows = 5;
  rule(p, cols[0], top, cols[4] - cols[0], head, 0.9);
  g.fillStyle = '#fff';
  g.font = `500 17px ${mono}`;
  g.textAlign = 'left';
  ['ITEM', 'QTY', 'RATE', 'AMOUNT'].forEach((h, i) => g.fillText(h, cols[i] + 14, top + 27));
  const qty = ['12', '4', '30', '1', '8'];
  const rate = ['96.00', '450.00', '120.00', '2,400.00', '380.00'];
  const amt = ['1,152.00', '1,800.00', '3,600.00', '2,400.00', '3,040.00'];
  for (let i = 0; i < rows; i++) {
    const y = top + head + i * row;
    bar(p, cols[0] + 16, y + 17, 150 + p.r() * 150, 12, 0.7);
    text(p, qty[i], cols[1] + 14, y + 30, `500 20px ${mono}`, 0.85);
    text(p, rate[i], cols[3] - 12, y + 30, `500 20px ${mono}`, 0.85, 'right');
    text(p, amt[i], cols[4] - 12, y + 30, `500 20px ${mono}`, 0.9, 'right');
    rule(p, cols[0], y + row - 2, cols[4] - cols[0], 4, 0.75);
  }
  const bottom = top + head + rows * row;
  for (const x of cols) rule(p, x - 2, top, 5, bottom - top, 0.85);
  rule(p, cols[0], top, cols[4] - cols[0], 5, 0.92);
  rule(p, cols[0], bottom - 3, cols[4] - cols[0], 6, 0.92);
  p.fields.table = [cols[0] / W, 1 - bottom / H, cols[4] / W, 1 - top / H];

  // the total
  bar(p, 500, bottom + 24, 236, 3, 0.9);
  text(p, 'TOTAL', 512, bottom + 66, `700 30px ${sans}`, 0.95);
  text(p, '$12,480.00', 736, bottom + 66, `500 28px ${mono}`, 0.95, 'right', 'total');

  // a small figure: pages read per week
  const fx = 64;
  const fy = 700;
  const fw = 330;
  const fh = 190;
  bar(p, fx, fy + fh, fw, 3, 0.85);
  bar(p, fx, fy, 3, fh, 0.85);
  const hs = [0.32, 0.45, 0.41, 0.58, 0.66, 0.62, 0.81, 0.92];
  hs.forEach((h, i) => bar(p, fx + 18 + i * 38, fy + fh - h * (fh - 12), 24, h * (fh - 12), i === hs.length - 1 ? 0.9 : 0.6));
  text(p, 'Fig. 1  pages read per week', fx, fy + fh + 30, `500 14px ${mono}`, 0.6);

  // notes
  text(p, 'NOTES', 446, 718, `500 15px ${mono}`, 0.6);
  paragraph(p, 446, 736, 290, 6, 22, 9, 0.45);
  bar(p, 64, 958, 672, 1.5, 0.5);
  text(p, 'Page 1 of 2', 736, 990, `500 14px ${mono}`, 0.55, 'right');
  g.restore();
  p.a.restore();

  // a ring left by a cold glass
  g.strokeStyle = 'rgba(0,0,0,0.16)';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(668, 872, 62, 0.4, 5.7);
  g.stroke();
  scanned(p);
  return finish(p, alb);
}

/** page two: a report page with a chart and a short table */
export async function drawReport(seed = 11): Promise<PageArt> {
  const fam = await fonts();
  const { pen: p, alb } = pen(seed, fam);
  const g = p.g;
  const mono = fam.mono;
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(0.006);
  g.translate(-W / 2, -H / 2);
  bar(p, 64, 72, 360, 26, 0.9);
  bar(p, 64, 112, 220, 11, 0.45);
  paragraph(p, 64, 160, 672, 6);
  // a line chart with two series
  const cx = 64;
  const cy = 320;
  const cw = 672;
  const ch = 280;
  bar(p, cx, cy + ch, cw, 3, 0.85);
  bar(p, cx, cy, 3, ch, 0.85);
  for (let i = 1; i < 5; i++) bar(p, cx, cy + (ch * i) / 5, cw, 1, 0.2);
  const series = (vals: number[], k: number, w: number, dash: number[]) => {
    g.strokeStyle = shade(k);
    g.lineWidth = w;
    g.setLineDash(dash);
    g.beginPath();
    vals.forEach((v, i) => {
      const x = cx + 20 + (i * (cw - 40)) / (vals.length - 1);
      const y = cy + ch - v * (ch - 20);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
    g.setLineDash([]);
  };
  series([0.42, 0.45, 0.43, 0.5, 0.54, 0.52, 0.6, 0.66, 0.7, 0.74, 0.8, 0.85], 0.92, 5, []);
  series([0.3, 0.33, 0.35, 0.34, 0.38, 0.4, 0.41, 0.45, 0.44, 0.47, 0.5, 0.52], 0.5, 3, [10, 8]);
  text(p, 'Fig. 2', cx, cy + ch + 30, `500 14px ${mono}`, 0.6);
  // a short table
  const tx = 64;
  const ty = 680;
  const tw = 672;
  const th = 46;
  bar(p, tx, ty, tw, th, 0.25);
  for (let r = 0; r <= 4; r++) bar(p, tx, ty + r * th, tw, 2, 0.7);
  for (const x of [tx, tx + 260, tx + 400, tx + 540, tx + tw]) bar(p, x - 1, ty, 2, th * 4, 0.6);
  for (let r = 1; r < 4; r++) {
    bar(p, tx + 14, ty + r * th + 17, 120 + p.r() * 100, 11, 0.6);
    for (const x of [tx + 274, tx + 414, tx + 554]) bar(p, x, ty + r * th + 17, 60 + p.r() * 40, 11, 0.7);
  }
  paragraph(p, 64, 900, 672, 3);
  text(p, '2', 400, 1000, `500 14px ${mono}`, 0.55, 'center');
  g.restore();
  scanned(p, false);
  return finish(p, alb);
}

/**
 * A sheet of paper as a grid, bowed a little toward the viewer, with one
 * corner lifting. Returns the geometry and the function that bends it (so
 * annotations can sit on the surface).
 */
export function sheet(width: number, height: number, bow = 0.03, curl = 0.35) {
  const geo = new THREE.PlaneGeometry(width, height, 36, 46);
  const z = (u: number, v: number) => {
    const c = Math.max(0, u - v - 0.6);
    return bow * (1 - (2 * u - 1) ** 2) + curl * c * c;
  };
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / width + 0.5;
    const v = pos.getY(i) / height + 0.5;
    pos.setZ(i, z(u, v));
  }
  geo.computeVertexNormals();
  /** a point on the sheet (local) for uv, lifted off it by `lift` */
  const at = (u: number, v: number, lift = 0.004, out = new THREE.Vector3()) => out.set((u - 0.5) * width, (v - 0.5) * height, z(u, v) + lift);
  return { geo, at };
}
