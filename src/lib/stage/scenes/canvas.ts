import * as THREE from 'three';

/** Small helpers the scenes share: canvases drawn white on transparent (the label shader colours them), and paths. */

export const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function quadratic(a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, u: number, out: THREE.Vector3) {
  const k = 1 - u;
  return out.set(
    k * k * a.x + 2 * k * u * c.x + u * u * b.x,
    k * k * a.y + 2 * k * u * c.y + u * u * b.y,
    k * k * a.z + 2 * k * u * c.z + u * u * b.z,
  );
}

export function circlePath(n = 48) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push(vec(Math.cos(a), 0, Math.sin(a)));
  }
  return out;
}

export function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function textureOf(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

export type Fam = { sans: string; mono: string };

export interface Pen {
  g: CanvasRenderingContext2D;
  font: (weight: number, px: number, mono?: boolean) => string;
  txt: (s: string, x: number, y: number, font: string, a?: number, align?: CanvasTextAlign) => void;
  box: (x: number, y: number, w: number, h: number, r: number, fill: number, stroke: number, lw?: number) => void;
  tick: (x: number, y: number, s?: number, lw?: number) => void;
}

export function penOf(c: HTMLCanvasElement, fam: Fam): Pen {
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.textBaseline = 'alphabetic';
  return {
    g,
    font: (weight, px, mono = false) => `${weight} ${px}px ${mono ? fam.mono : fam.sans}`,
    txt: (s, x, y, font, a = 1, align = 'left') => {
      g.globalAlpha = a;
      g.font = font;
      g.textAlign = align;
      g.fillText(s, x, y);
      g.globalAlpha = 1;
    },
    box: (x, y, w, h, r, fill, stroke, lw = 3) => {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      if (fill > 0) {
        g.globalAlpha = fill;
        g.fill();
      }
      if (stroke > 0) {
        g.globalAlpha = stroke;
        g.lineWidth = lw;
        g.stroke();
      }
      g.globalAlpha = 1;
    },
    tick: (x, y, s = 24, lw = 4) => {
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x + s * 0.12, y + s * 0.55);
      g.lineTo(x + s * 0.4, y + s * 0.82);
      g.lineTo(x + s * 0.92, y + s * 0.18);
      g.stroke();
    },
  };
}
