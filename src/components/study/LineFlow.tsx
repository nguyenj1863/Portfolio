'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { onTick } from '@/lib/motion/ticker';
import { still, useInView, useNarrow } from './hooks';

/**
 * Readings on their way from nine production lines to twenty screens. Every
 * one passes the checks first; one that can't be right falls into the tray and
 * never reaches a screen. The visitor can send some of those. The numbers are
 * samples, which the caption says.
 */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Geo {
  w: number;
  h: number;
  lines: (Box & { path: string })[];
  gate: Box;
  /** from the checks through the database and the server to the screens */
  main: string;
  /** how far along that the database is */
  at: number;
  drop: { x: number; y: number };
  tray: Box;
  store: Box;
  api: Box;
  wall: { x: number; y: number; k: number };
  side: { box: Box; path: string; label: string }[];
  tall: boolean;
}

const LINES = 9;
const SCREEN = { w: 40, h: 30, gx: 5, gy: 6 };
/** where the twenty screens hang: one big one and nineteen of its size and a bit */
const WALL: Box[] = [];
for (let r = 0; r < 5; r++)
  for (let c = 0; c < 5; c++) {
    if (r < 2 && c < 3) continue;
    WALL.push({ x: c * (SCREEN.w + SCREEN.gx), y: r * (SCREEN.h + SCREEN.gy), w: SCREEN.w, h: SCREEN.h });
  }
const BIG: Box = { x: 0, y: 0, w: SCREEN.w * 3 + SCREEN.gx * 2, h: SCREEN.h * 2 + SCREEN.gy };

const WIDE: Geo = {
  w: 860,
  h: 420,
  lines: Array.from({ length: LINES }, (_, i) => {
    const y = 40 + i * 41;
    return { x: 22, y: y - 14, w: 92, h: 28, path: `M114 ${y}C206 ${y} 200 204 288 204` };
  }),
  gate: { x: 288, y: 134, w: 40, h: 140 },
  main: 'M328 204H602C632 204 616 118 640 118',
  at: 0.32,
  drop: { x: 308, y: 372 },
  tray: { x: 250, y: 350, w: 116, h: 34 },
  store: { x: 414, y: 170, w: 62, h: 70 },
  api: { x: 528, y: 184, w: 66, h: 40 },
  wall: { x: 640, y: 26, k: 1 },
  side: [
    { box: { x: 640, y: 262, w: 220, h: 48 }, path: 'M445 240V286H640', label: '12+ production reports' },
    { box: { x: 640, y: 330, w: 220, h: 48 }, path: 'M445 240V354H640', label: 'Finance, in real time' },
  ],
  tall: false,
};
const TALL: Geo = {
  w: 360,
  h: 648,
  lines: Array.from({ length: LINES }, (_, i) => {
    const x = 26 + i * 38.5;
    return { x: x - 16, y: 20, w: 32, h: 46, path: `M${x} 66C${x} 122 180 96 180 146` };
  }),
  gate: { x: 104, y: 146, w: 152, h: 36 },
  main: 'M180 182V404',
  at: 0.32,
  drop: { x: 314, y: 208 },
  tray: { x: 272, y: 188, w: 84, h: 30 },
  store: { x: 149, y: 220, w: 62, h: 66 },
  api: { x: 147, y: 324, w: 66, h: 38 },
  wall: { x: 26, y: 404, k: 1.4 },
  side: [
    { box: { x: 0, y: 212, w: 104, h: 40 }, path: 'M149 240H104', label: '12+ reports' },
    { box: { x: 0, y: 262, w: 104, h: 40 }, path: 'M149 270H104', label: 'Finance' },
  ],
  tall: true,
};

/** what a line usually makes in an hour (kg), and how much it wanders */
const USUAL = [418, 512, 386, 455, 538, 402, 476, 431, 495];
const MOST = 640;

type Bad = { line: number | null; value: number; why: string };
const BAD: Bad[] = [
  { line: 6, value: -80, why: 'Line 7 says it made −80 kg in an hour. Nothing makes less than nothing.' },
  { line: null, value: 512, why: '512 kg in an hour, but the reading doesn’t say which line it came from.' },
  { line: 2, value: 38600, why: 'Line 3 says 38,600 kg in an hour. A moment ago it was 386.' },
];

interface Dot {
  line: number;
  value: number;
  bad: Bad | null;
  leg: 'in' | 'main' | 'side' | 'drop' | 'done';
  s: number;
  side: number;
  split: boolean;
  vy: number;
}
const POOL = 18;
const SPEED = 250;

export function LineFlow() {
  const [box, narrow] = useNarrow<HTMLDivElement>(620);
  const [fig, inView] = useInView<HTMLElement>();
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState<Bad | null>(null);
  const geo = narrow ? TALL : WIDE;
  const svg = useRef<SVGSVGElement>(null);
  const send = useRef<(b: Bad) => void>(() => {});
  const sent = useRef(0);
  const running = useRef(true);
  running.current = !stopped;

  useEffect(() => {
    const root = svg.current!;
    const all = <T extends SVGElement>(q: string) => [...root.querySelectorAll<T>(q)];
    const tokens = all<SVGGElement>('.lf-dot');
    const paths = all<SVGPathElement>('.lf-in');
    const main = root.querySelector<SVGPathElement>('.lf-main')!;
    const sides = all<SVGPathElement>('.lf-side');
    const values = all<SVGTextElement>('.lf-value');
    const small = all<SVGRectElement>('.lf-bar');
    const big = all<SVGRectElement>('.lf-big');
    const gate = root.querySelector<SVGRectElement>('.lf-gate')!;
    const length = { in: paths.map((p) => p.getTotalLength()), main: main.getTotalLength(), side: sides.map((p) => p.getTotalLength()) };
    const dots: (Dot | null)[] = tokens.map(() => null);
    const level = USUAL.map((v) => v / MOST);
    const shown = level.slice();
    let next = 0.2;
    let last = -1;
    let turn = 0;

    const bars = () => {
      shown.forEach((v, i) => {
        small[i].setAttribute('height', (v * 22).toFixed(2));
        small[i].setAttribute('y', (26 - v * 22).toFixed(2));
        big[i].setAttribute('height', (v * 40).toFixed(2));
        big[i].setAttribute('y', (50 - v * 40).toFixed(2));
      });
    };
    const flash = (el: SVGElement, on: string) => {
      el.removeAttribute('data-is');
      void el.getBoundingClientRect();
      el.setAttribute('data-is', on);
    };
    const emit = (line: number, value: number, bad: Bad | null, s = 0): Dot | null => {
      const k = dots.indexOf(null);
      if (k < 0) return null;
      const d: Dot = { line, value, bad, leg: 'in', s, side: 0, split: false, vy: 0 };
      dots[k] = d;
      tokens[k].toggleAttribute('data-bad', !!bad);
      if (values[line] && bad?.line !== null) values[line].textContent = value.toLocaleString('en-CA').replace('-', '−');
      return d;
    };
    const regular = () => {
      let i = Math.floor(Math.random() * LINES);
      if (i === last) i = (i + 4) % LINES;
      last = i;
      emit(i, Math.round(USUAL[i] * (0.8 + Math.random() * 0.4)), null);
    };
    send.current = (b) => {
      setHeld(null);
      if (still()) {
        setHeld(b);
        return;
      }
      if (!emit(b.line ?? 4, b.value, b)) setHeld(b);
    };

    // a still picture has readings on their way too
    if (still()) {
      [0.55, 0.3, 0.75].forEach((s, i) => emit([1, 5, 7][i], USUAL[[1, 5, 7][i]], null, s * length.in[[1, 5, 7][i]]));
      const m = emit(3, USUAL[3], null);
      if (m) Object.assign(m, { leg: 'main', s: length.main * 0.62 });
    }

    const place = (k: number, x: number, y: number) => tokens[k].setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const step = (dt: number) => {
      if (dt > 0) {
        next -= dt;
        if (next <= 0) {
          next = 0.42 + Math.random() * 0.5;
          regular();
        }
      }
      dots.forEach((d, k) => {
        if (!d) return;
        if (d.leg === 'drop') {
          // it falls out of the checks into the tray, and hops once
          d.s += dt;
          const { x, y } = geo.drop;
          const from = geo.tall ? { x: geo.gate.x + geo.gate.w, y: geo.gate.y + geo.gate.h / 2 } : { x: geo.gate.x + geo.gate.w / 2, y: geo.gate.y + geo.gate.h };
          const T = 0.5;
          if (d.s < T) {
            const u = d.s / T;
            place(k, from.x + (x - from.x) * u, from.y + (y - from.y) * u * u);
          } else {
            const u = Math.min(1, (d.s - T) / 0.34);
            place(k, x + 9 * u, y - 16 * 4 * u * (1 - u));
            if (d.s >= T && !d.split) {
              d.split = true;
              setHeld(d.bad);
            }
          }
          if (d.s > 5) dots[k] = null;
          return;
        }
        d.s += dt * SPEED;
        if (d.leg === 'in') {
          const L = length.in[d.line];
          const p = paths[d.line].getPointAtLength(Math.min(d.s, L));
          place(k, p.x, p.y);
          if (d.s < L) return;
          flash(gate, d.bad ? 'no' : 'ok');
          d.leg = d.bad ? 'drop' : 'main';
          d.s = 0;
        } else if (d.leg === 'main') {
          const L = length.main;
          const p = main.getPointAtLength(Math.min(d.s, L));
          place(k, p.x, p.y);
          if (!d.split && d.s > L * geo.at) {
            d.split = true;
            // the reports get their numbers from the same place
            if (turn++ % 2 === 0) {
              const c = emit(d.line, d.value, null);
              if (c) Object.assign(c, { leg: 'side', side: (turn >> 1) % 2 });
            }
          }
          if (d.s < L) return;
          level[d.line] = d.value / MOST;
          flash(small[d.line], 'new');
          flash(big[d.line], 'new');
          dots[k] = null;
        } else {
          const L = length.side[d.side];
          const p = sides[d.side].getPointAtLength(Math.min(d.s, L));
          place(k, p.x, p.y);
          if (d.s >= L) dots[k] = null;
        }
      });
      let moved = false;
      shown.forEach((v, i) => {
        const to = v + (level[i] - v) * (1 - Math.exp(-dt * 11));
        if (Math.abs(to - v) < 1e-4) return;
        shown[i] = to;
        moved = true;
      });
      if (moved) bars();
      tokens.forEach((t, k) => t.toggleAttribute('data-on', !!dots[k]));
    };
    bars();
    step(0);
    if (!inView) return;
    return onTick((dt) => {
      if (still()) return;
      // stopped by the visitor: only a reading they send still moves
      if (!running.current && !dots.some((d) => d?.bad)) return;
      step(dt);
    }, 10);
  }, [geo, inView]);

  const screens = useMemo(
    () => (
      <g transform={`translate(${geo.wall.x} ${geo.wall.y}) scale(${geo.wall.k})`}>
        <g className="lf-wall">
          <rect className="lf-screen" {...plain(BIG)} rx={3} />
          {USUAL.map((_, i) => (
            <g key={i}>
              <rect className="lf-big" x={8 + i * 13.2} width={8.6} />
              <text className="lf-tick" x={12.3 + i * 13.2} y={60}>
                {i + 1}
              </text>
            </g>
          ))}
          {WALL.map((b, i) => (
            <g key={i} transform={`translate(${b.x} ${b.y})`}>
              <rect className="lf-screen" width={b.w} height={b.h} rx={2} />
              <use href="#lf-bars" />
            </g>
          ))}
        </g>
      </g>
    ),
    [geo],
  );

  return (
    <figure ref={fig} className="fig wide flow" data-theme="light">
      <div ref={box}>
        <svg ref={svg} viewBox={`0 0 ${geo.w} ${geo.h}`} data-tall={geo.tall ? '' : undefined} aria-hidden="true">
          <defs>
            <g id="lf-bars">
              {USUAL.map((_, i) => (
                <rect key={i} className="lf-bar" x={4 + i * 3.6} width={2.4} />
              ))}
            </g>
          </defs>
          {geo.lines.map((l, i) => (
            <path key={i} className="lf-in lf-path" d={l.path} />
          ))}
          <path className="lf-main lf-path" d={geo.main} />
          {geo.side.map((s) => (
            <path key={s.label} className="lf-side lf-path" d={s.path} />
          ))}
          {/* the readings go behind what they pass through */}
          {Array.from({ length: POOL }, (_, i) => (
            <g key={i} className="lf-dot">
              <circle r={5.5} />
              <path d="M0-8.5L8.5 0 0 8.5-8.5 0zM-2.8-2.8l5.6 5.6M2.8-2.8l-5.6 5.6" />
            </g>
          ))}
          {geo.lines.map((l, i) => (
            <g key={i} transform={`translate(${l.x} ${l.y})`}>
              <rect className="lf-box" width={l.w} height={l.h} rx={3} />
              {geo.tall ? (
                <text className="lf-n" x={l.w / 2} y={29} textAnchor="middle">
                  {i + 1}
                </text>
              ) : (
                <>
                  <text className="lf-n" x={-8} y={19} textAnchor="end">
                    {i + 1}
                  </text>
                  <text className="lf-value" x={52} y={19} textAnchor="end">
                    {USUAL[i]}
                  </text>
                  <text className="lf-unit" x={57} y={19}>
                    kg/h
                  </text>
                </>
              )}
            </g>
          ))}
          <text className="lf-name" x={geo.tall ? 0 : 22} y={10}>
            9 production lines
          </text>
          <rect className="lf-gate" {...plain(geo.gate)} rx={4} />
          {geo.tall ? (
            <text className="lf-in-gate" x={180} y={169} textAnchor="middle">
              Checked in Python
            </text>
          ) : (
            <text className="lf-name" x={308} y={108} textAnchor="middle">
              Checked
              <tspan x={308} dy={16}>
                in Python
              </tspan>
            </text>
          )}
          <path className="lf-box lf-tray" d={`M${geo.tray.x} ${geo.tray.y}v${geo.tray.h}h${geo.tray.w}v${-geo.tray.h}`} />
          <text className="lf-name" x={geo.tray.x + geo.tray.w / 2} y={geo.tray.y + geo.tray.h + 18} textAnchor="middle">
            Held back
          </text>
          <g transform={`translate(${geo.store.x} ${geo.store.y})`}>
            <path className="lf-box" d={`M0 9v${geo.store.h - 18}a${geo.store.w / 2} 9 0 00${geo.store.w} 0V9`} />
            <ellipse className="lf-box" cx={geo.store.w / 2} cy={9} rx={geo.store.w / 2} ry={9} />
          </g>
          <text className="lf-name" x={geo.tall ? 220 : geo.store.x + geo.store.w / 2} y={geo.tall ? 270 : geo.store.y - 10} textAnchor={geo.tall ? 'start' : 'middle'}>
            PostgreSQL
          </text>
          <rect className="lf-box" {...plain(geo.api)} rx={3} />
          <text className="lf-name" x={geo.api.x + geo.api.w / 2} y={geo.api.y + geo.api.h / 2 + 5} textAnchor="middle">
            Flask
          </text>
          {geo.side.map((s) => (
            <g key={s.label}>
              <rect className="lf-box" {...plain(s.box)} rx={3} />
              <text className="lf-name" x={s.box.x + s.box.w / 2} y={s.box.y + s.box.h / 2 + 5} textAnchor="middle">
                {s.label}
              </text>
            </g>
          ))}
          {screens}
          <text className="lf-name" x={geo.tall ? 26 : 640} y={geo.tall ? 394 : 12}>
            20 displays
          </text>
        </svg>
      </div>
      <div className="flow-foot">
        <div>
          <button
            type="button"
            className="fig-btn"
            onClick={() => {
              send.current(BAD[sent.current++ % BAD.length]);
            }}
          >
            Send a bad reading
          </button>
          <button type="button" className="fig-quiet" aria-pressed={stopped} onClick={() => setStopped(!stopped)}>
            {stopped ? 'Resume' : 'Pause'}
          </button>
        </div>
        <p aria-live="polite">{held ? held.why : 'Every good reading ends up on all 20 displays. See what happens to a bad one.'}</p>
      </div>
      <figcaption>Sample readings.</figcaption>
    </figure>
  );
}

const plain = (b: Box) => ({ x: b.x, y: b.y, width: b.w, height: b.h });
