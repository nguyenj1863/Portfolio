'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { GRAIN, GRAIN_SPAN, grainBlock } from '@/lib/stage/stipple/grain';

/**
 * How the sculptures are shaded, on a ball: to the left how much light reaches
 * each of its points, to the right the same amount as dots. It uses the very
 * dots of the stage (stipple/grain.ts) and its sums (stipple/ink.ts), but
 * draws them here point by point, so it needs no graphics card. The light
 * goes where the pointer is, or where the slider is.
 */

/** colours of the ball in the light and in the shade (sRGB) */
const HI = [240, 240, 235];
const LO = [35, 38, 36];
/** CSS px from one dot to the next, about */
const GAP = 3.4;
const TURN = [0.548286, 0.751586, -0.366743, -0.238302, 0.560765, 0.792941, 0.80162, -0.347363, 0.486564];
/** ms: the case study has slid in by then, and how much of a frame the ball may take */
const AFTER = 650;
const SHARE = 5;

interface Ball {
  d: number;
  /** which way each point faces, and how dark it has to be before it is ink */
  n: Float32Array;
  t: Float32Array;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** the ball once and for all, row by row: all of it at once would hold up a phone */
function* ball(d: number, px: number): Generator<void, Ball> {
  const grain = grainBlock();
  yield;
  const n = new Float32Array(d * d * 3);
  const t = new Float32Array(d * d).fill(-1);
  const r = d / 2;
  const k = GRAIN / (GRAIN_SPAN * GAP * px);
  const at = (x: number, y: number, z: number) => grain[((((z % GRAIN) + GRAIN) % GRAIN) * GRAIN + (((y % GRAIN) + GRAIN) % GRAIN)) * GRAIN + (((x % GRAIN) + GRAIN) % GRAIN)] / 255;
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < d; i++) {
      const x = (i + 0.5 - r) / r;
      const y = (r - j - 0.5) / r;
      const q = 1 - x * x - y * y;
      if (q < 0) continue;
      const z = Math.sqrt(q);
      const o = j * d + i;
      n[o * 3] = x;
      n[o * 3 + 1] = y;
      n[o * 3 + 2] = z;
      const [u, v, w] = [0, 3, 6].map((c) => (TURN[c] * x + TURN[c + 1] * y + TURN[c + 2] * z) * r * k - 0.5);
      const [a, b, c] = [Math.floor(u), Math.floor(v), Math.floor(w)];
      const [f, g, h] = [u - a, v - b, w - c];
      const row = (y1: number, z1: number) => at(a, y1, z1) * (1 - f) + at(a + 1, y1, z1) * f;
      t[o] = (row(b, c) * (1 - g) + row(b + 1, c) * g) * (1 - h) + (row(b, c + 1) * (1 - g) + row(b + 1, c + 1) * g) * h;
    }
    yield;
  }
  return { d, n, t };
}

function draw(ctx: CanvasRenderingContext2D, b: Ball, sun: number[], places: [number, number][]) {
  const { d, n, t } = b;
  const r = d / 2;
  const images = places.map(() => ctx.createImageData(d, d));
  for (let j = 0; j < d; j++)
    for (let i = 0; i < d; i++) {
      const o = j * d + i;
      if (t[o] < 0) continue;
      const lit = 0.06 + 0.9 * Math.max(0, (n[o * 3] * sun[0] + n[o * 3 + 1] * sun[1] + n[o * 3 + 2] * sun[2] + 0.3) / 1.3);
      const shade = 1 - smooth(-0.02, 0.88, lit);
      const ink = smooth(t[o] - 0.13, t[o] + 0.13, shade * 1.26 - 0.13);
      // its edge ends softly
      const a = 255 * Math.min(1, Math.max(0, r - Math.hypot(i + 0.5 - r, j + 0.5 - r)));
      [shade, ink].forEach((k, which) => {
        const p = images[which].data;
        for (let c = 0; c < 3; c++) p[o * 4 + c] = HI[c] + (LO[c] - HI[c]) * k;
        p[o * 4 + 3] = a;
      });
    }
  images.forEach((im, i) => ctx.putImageData(im, places[i][0], places[i][1]));
}

export default function Stipple() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const made = useRef<{ ball: Ball; places: [number, number][] } | null>(null);
  /** where the light is: left to right (degrees), and how high (0..1) */
  const [light, setLight] = useState({ way: -46, up: 0.62 });
  const now = useRef(light);
  now.current = light;

  const paint = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !made.current) return;
    const { way, up } = now.current;
    const a = (way * Math.PI) / 180;
    const v = [Math.sin(a), up * 1.5 - 0.35, Math.cos(a) * 0.8 + 0.12];
    const l = Math.hypot(...v);
    ctx.clearRect(0, 0, el.width, el.height);
    draw(ctx, made.current.ball, v.map((c) => c / l), made.current.places);
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let frame = 0;
    const work = (rows: Generator<void, Ball>, places: [number, number][]) => {
      const until = performance.now() + SHARE;
      for (let r = rows.next(); ; r = rows.next()) {
        if (r.done) {
          made.current = { ball: r.value, places };
          return paint();
        }
        if (performance.now() > until) break;
      }
      frame = requestAnimationFrame(() => work(rows, places));
    };
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width) return;
      const px = Math.min(2, devicePixelRatio || 1);
      el.width = Math.round(width * px);
      el.height = Math.round(height * px);
      const d = Math.floor(Math.min(el.height, el.width * 0.46));
      const y = Math.floor((el.height - d) / 2);
      const gap = Math.min(el.width - 2 * d, d * 0.34);
      const x = Math.floor((el.width - 2 * d - gap) / 2);
      made.current = null;
      cancelAnimationFrame(frame);
      work(ball(d, px), [[x, y], [Math.floor(x + d + gap), y]]);
    };
    const ro = new ResizeObserver(fit);
    const begin = setTimeout(() => ro.observe(el), AFTER);
    return () => {
      clearTimeout(begin);
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [paint]);
  useEffect(paint, [light, paint]);

  const follow = (e: PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    setLight({ way: Math.round(((e.clientX - b.left) / b.width) * 180 - 90), up: 1 - (e.clientY - b.top) / b.height });
  };
  return (
    <figure className="fig stipple" data-theme="dark">
      <canvas ref={canvas} role="img" aria-label="Two balls in the same light. The first is shaded in greys, the second with dots that gather where it is dark." onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && follow(e)} onPointerDown={follow} />
      <label className="stipple-light">
        <span>Light</span>
        <input type="range" min={-90} max={90} value={light.way} aria-valuetext={`${Math.abs(light.way)} degrees to the ${light.way < 0 ? 'left' : 'right'}`} onChange={(e) => setLight({ ...light, way: +e.target.value })} />
      </label>
      <figcaption>Left: how much light reaches each point. Right: the same light as dots, which is how the sculptures are drawn.</figcaption>
    </figure>
  );
}
