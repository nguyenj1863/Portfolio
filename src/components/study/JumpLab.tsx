'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { onTick } from '@/lib/motion/ticker';
import { LASTS, RISE, body, judge, type Body, type Move, type Span } from '@/lib/study/jump';
import { still, useNarrow, useSeen } from './hooks';

/**
 * A drawn player whose hips write a line, and under it when two versions of
 * the game's rule see a jump. Time runs to the right; now is at the player.
 */
const MOVES: { id: Move; name: string; says: string }[] = [
  { id: 'jump', name: 'Jump', says: 'One jump. The first version sees two, because the hips also come up after landing.' },
  { id: 'squat', name: 'Squat', says: 'Nobody jumped. But standing up moves the hips up fast, and that fools the first version for good.' },
  { id: 'toes', name: 'Stand on tiptoe', says: 'High enough, but far too slow. Neither version falls for it.' },
];

const WIDE = { w: 780, s: 150, paper: 548, x: 664, top: 2.16, row: 46 };
const TALL = { w: 350, s: 100, paper: 228, x: 288, top: 2.16, row: 46 };
type Geo = typeof WIDE;

export default function JumpLab() {
  const [box, narrow] = useNarrow<HTMLDivElement>(560);
  const [seen, inView] = useSeen<HTMLElement>(0.5);
  const [move, setMove] = useState<Move>('jump');
  const [t, setT] = useState(LASTS);
  const clock = useRef(LASTS);
  const g: Geo = narrow ? TALL : WIDE;

  const play = (m: Move) => {
    setMove(m);
    clock.current = still() ? LASTS : 0;
    setT(clock.current);
  };
  useEffect(
    () =>
      onTick((dt) => {
        if (clock.current >= LASTS) return;
        clock.current = Math.min(LASTS, clock.current + dt);
        setT(clock.current);
      }),
    [],
  );
  useEffect(() => {
    if (inView) play('jump');
  }, [inView]);

  const verdict = useMemo(() => judge(move), [move]);
  const floor = g.top * g.s + 6;
  const y = (m: number) => floor - m * g.s;
  const HIPS = 0.9;
  /** where a moment is on the paper */
  const at = (time: number) => g.paper - ((t - time) * g.paper) / LASTS;
  const line = useMemo(() => {
    const all: [number, number][] = [];
    for (let i = 0; i <= LASTS * 60; i++) all.push([i / 60, body(move, i / 60).hips]);
    return all;
  }, [move]);
  const drawn = line.filter(([time]) => time <= t);
  const now = body(move, t);
  const trace = `${drawn.map(([time, h], i) => `${i ? 'L' : 'M'}${at(time).toFixed(1)} ${y(HIPS + h).toFixed(1)}`).join('')}L${g.paper} ${y(HIPS + now.hips).toFixed(1)}`;
  const h = floor + 16 + g.row * 2;
  const count = (all: Span[]) => all.filter(([from]) => from <= t).length;
  const says = MOVES.find((m) => m.id === move)!.says;

  return (
    <figure ref={seen} className="fig jump" data-theme="light">
      <div className="jl-top">
        <div className="jl-moves" role="group" aria-label="What the player does">
          {MOVES.map((m) => (
            <button key={m.id} type="button" className="fig-btn" onClick={() => play(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
        <p aria-live="polite">{t >= LASTS ? says : ''}</p>
      </div>
      <div ref={box}>
        <svg viewBox={`0 0 ${g.w} ${h}`} aria-hidden="true">
          {/* the paper the hips write on */}
          <path className="jl-stand" d={`M0 ${y(HIPS)}H${g.paper}`} />
          <path className="jl-bar" d={`M0 ${y(HIPS + RISE)}H${g.paper}`} />
          <path className="jl-trace" d={trace} />
          <text className="jl-mark" x="0" y={y(HIPS + RISE) - 7}>
            6% higher
          </text>
          <text className="jl-mark" x="0" y={y(HIPS) + 17}>
            Standing
          </text>
          <path className="jl-pen" d={`M${g.paper} ${y(HIPS + now.hips)}H${g.x}`} />
          <path className="jl-floor" d={`M0 ${floor}H${g.w}`} />
          <Player b={now} g={g} floor={floor} />
          {(['first', 'final'] as const).map((k, i) => {
            const top = floor + 12 + i * g.row;
            const n = count(verdict[k]);
            return (
              <g key={k} data-rule={k}>
                <text className="jl-rule" x="0" y={top + 14}>
                  {k === 'first' ? 'First version' : 'Final version'}
                </text>
                <rect className="jl-lane" x="0" y={top + 21} width={g.paper} height="13" rx="2" />
                {verdict[k].map(([from, to]) => {
                  if (from >= t) return null;
                  const x = Math.max(0, at(from));
                  return <rect key={from} className="jl-saw" x={x} y={top + 21} width={Math.max(1.5, at(Math.min(to, t)) - x)} height="13" rx="2" />;
                })}
                <text className="jl-count" x={g.w} y={top + 33} textAnchor="end">
                  {n} {n === 1 ? 'jump' : 'jumps'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption>A drawn player, and both rules in a simplified form. The bars show when each one says “that’s a jump”.</figcaption>
    </figure>
  );
}

/** the seventeen points the model finds, the lines between them, and somebody around them */
function Player({ b, g, floor }: { b: Body; g: Geo; floor: number }) {
  const X = (m: number) => g.x + m * g.s;
  const Y = (m: number) => floor - m * g.s;
  const hip = 0.9 + b.hips;
  const foot = 0.08 + b.feet;
  const d = Math.min(0.82, hip - foot);
  const splay = 0.5 * Math.sqrt(Math.max(0, 0.41 ** 2 - (d / 2) ** 2));
  const upper = ((-78 + 118 * b.arms) * Math.PI) / 180;
  const lower = ((-86 + 160 * b.arms) * Math.PI) / 180;
  type P = [x: number, y: number];
  const side = (s: 1 | -1) => {
    const shoulder: P = [s * 0.18, hip + 0.48];
    const elbow: P = [shoulder[0] + s * Math.cos(upper) * 0.27, shoulder[1] + Math.sin(upper) * 0.27];
    const wrist: P = [elbow[0] + s * Math.cos(lower) * 0.25, elbow[1] + Math.sin(lower) * 0.25];
    const hips: P = [s * 0.105, hip];
    const knee: P = [s * (0.125 + splay), (hip + foot) / 2 + 0.01];
    const ankle: P = [s * 0.135, foot];
    return { shoulder, elbow, wrist, hips, knee, ankle, eye: [s * 0.035, hip + 0.71] as P, ear: [s * 0.085, hip + 0.68] as P };
  };
  const [l, r] = [side(-1), side(1)];
  const nose: P = [0, hip + 0.67];
  const path = (...p: P[]) => `M${p.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('L')}`;
  const points = [nose, ...[l, r].flatMap((q) => [q.eye, q.ear, q.shoulder, q.elbow, q.wrist, q.knee, q.ankle])];
  return (
    <g className="jl-player">
      <g className="jl-body">
        {[l, r].map((q, i) => (
          <g key={i}>
            <path style={{ strokeWidth: 0.125 * g.s }} d={path(q.hips, q.knee, q.ankle)} />
            <path style={{ strokeWidth: 0.1 * g.s }} d={path(q.shoulder, q.elbow, q.wrist)} />
          </g>
        ))}
        <path className="jl-torso" style={{ strokeWidth: 0.13 * g.s }} d={`${path(l.shoulder, r.shoulder, r.hips, l.hips)}Z`} />
        <circle cx={X(0)} cy={Y(hip + 0.69)} r={0.135 * g.s} />
      </g>
      <path className="jl-bones" d={[l, r].map((q) => path(q.shoulder, q.elbow, q.wrist) + path(q.shoulder, q.hips, q.knee, q.ankle)).join('') + path(l.shoulder, r.shoulder) + path(l.hips, r.hips)} />
      {points.map(([x, y], i) => (
        <circle key={i} className="jl-dot" cx={X(x)} cy={Y(y)} r={0.017 * g.s + 0.6} />
      ))}
      {[l, r].map((q, i) => (
        <circle key={i} className="jl-hip" cx={X(q.hips[0])} cy={Y(q.hips[1])} r={0.034 * g.s + 0.6} />
      ))}
    </g>
  );
}
