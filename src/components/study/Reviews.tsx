'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { onTick } from '@/lib/motion/ticker';
import { FRESH, RATINGS, STEP, gap, rate, type Card, type Rating } from '@/lib/study/reviews';
import { still, useNarrow } from './hooks';

/**
 * One question and when it comes back. Every answer makes the next hop, and
 * the hops get longer the better it is known; the dotted ones are where each
 * answer would take it. Time is drawn on a square root scale so that the first
 * days are still there after a year.
 */
const LABEL: Record<Rating, string> = { again: 'Missed it', hard: 'Hard', good: 'Good', easy: 'Easy' };
const MOST = 12;
const H = 190;
const FLOOR = 148;
const LEFT = 26;
const MIN = STEP / 1440;

interface Hop {
  to: number;
  /** 0: after ten minutes */
  days: number;
}

export function Reviews() {
  const [box, narrow] = useNarrow<HTMLDivElement>(560);
  const [card, setCard] = useState<Card>(FRESH);
  const [hops, setHops] = useState<Hop[]>([]);
  const [aim, setAim] = useState<Rating | null>(null);
  const [t, setT] = useState(1);
  const moving = useRef(1);
  const width = narrow ? 350 : 780;
  const day = hops.length ? hops[hops.length - 1].to : 0;
  const full = hops.length >= MOST;

  useEffect(() => {
    if (!hops.length || still()) {
      moving.current = 1;
      setT(1);
      return;
    }
    moving.current = 0;
    return onTick((dt) => {
      if (moving.current >= 1) return;
      moving.current = Math.min(1, moving.current + dt / 0.62);
      setT(moving.current);
    });
  }, [hops]);

  const answer = (r: Rating) => {
    if (full || moving.current < 0.55) return;
    const next = rate(card, r);
    setCard(next.card);
    setHops([...hops, { to: day + (next.days || MIN), days: next.days }]);
  };

  // where everything is on the scale: a wait of ten minutes gets a hop that can be seen too
  const { marks, next } = useMemo(() => {
    let short = 0;
    const place = (h: Hop, extra: number) => Math.sqrt(h.to) + extra * 0.42;
    const marks = [0];
    for (const h of hops) marks.push(place(h, h.days ? short : ++short));
    const next = RATINGS.map((r) => {
      const { days } = rate(card, r);
      return { r, at: place({ to: day + (days || MIN), days }, days ? short : short + 1) };
    });
    return { marks, next };
  }, [hops, card, day]);
  const last = marks[marks.length - 1];
  const before = marks[Math.max(0, marks.length - 2)];
  // the picture draws back while the hop is under way, far enough to show the next ones
  const room = (width - LEFT * 2) / Math.max(...next.map((n) => n.at), last);
  const was = useRef(room);
  const from = useRef(room);
  if (was.current !== room) {
    from.current = was.current;
    was.current = room;
  }
  const k = from.current + (room - from.current) * t * t * (3 - 2 * t);
  const x = (v: number) => LEFT + v * k;
  const high = (a: number, b: number) => Math.min(104, 20 + (x(b) - x(a)) * 0.4);
  /** a hop from a to b, or the first part of it, and where that part ends */
  const hop = (a: number, b: number, u = 1) => {
    const [p, q, up] = [x(a), x(b), high(a, b) * 1.333];
    const lean = (q - p) * 0.18;
    const mix = (m: number, n: number) => m + (n - m) * u;
    const split = (c0: number, c1: number, c2: number, c3: number) => {
      const [d0, d1, d2] = [mix(c0, c1), mix(c1, c2), mix(c2, c3)];
      const [e0, e1] = [mix(d0, d1), mix(d1, d2)];
      return [c0, d0, e0, mix(e0, e1)];
    };
    const X = split(p, p + lean, q - lean, q);
    const Y = split(FLOOR, FLOOR - up, FLOOR - up, FLOOR);
    const at = (i: number) => `${X[i].toFixed(1)} ${Y[i].toFixed(1)}`;
    return { d: `M${at(0)}C${at(1)} ${at(2)} ${at(3)}`, x: X[3], y: Y[3] };
  };
  const done = t >= 1;
  const now = hop(before, last, t);
  const latest = hops[hops.length - 1];

  return (
    <figure className="fig wide reviews" data-theme="light">
      <p className="rv-q">Two threads each wait for a lock the other holds. What is this called?</p>
      <div className="rv-rate" role="group" aria-label="How well did you know it?">
        {RATINGS.map((r) => (
          <button key={r} type="button" disabled={full} onClick={() => answer(r)} onPointerEnter={() => setAim(r)} onPointerLeave={() => setAim(null)} onFocus={() => setAim(r)} onBlur={() => setAim(null)}>
            <b>{LABEL[r]}</b>
            <span>{gap(rate(card, r).days)}</span>
          </button>
        ))}
      </div>
      <div ref={box}>
        <svg viewBox={`0 0 ${width} ${H}`} aria-hidden="true">
          <path className="rv-floor" d={`M0 ${FLOOR}H${width}`} />
          {done && !full && (
            <g key={hops.length} className="rv-next">
              {next.map((n) => (
                <g key={n.r} data-aim={aim === n.r ? '' : undefined}>
                  <path d={hop(last, n.at).d} />
                  <circle cx={x(n.at)} cy={FLOOR} r={3.4} />
                </g>
              ))}
            </g>
          )}
          {hops.map((h, i) => {
            const [a, b] = [marks[i], marks[i + 1]];
            if (i === hops.length - 1 && !done) return null;
            return (
              <g key={i}>
                <path className="rv-hop" data-missed={h.days ? undefined : ''} d={hop(a, b).d} />
                {x(b) - x(a) > 44 && (
                  <text x={(x(a) + x(b)) / 2} y={FLOOR - high(a, b) - 8} textAnchor="middle">
                    {gap(h.days)}
                  </text>
                )}
              </g>
            );
          })}
          {!done && <path className="rv-hop" d={now.d} data-missed={latest?.days ? undefined : ''} />}
          {marks.slice(0, -1).map((m, i) => (
            <circle key={i} className="rv-mark" cx={x(m)} cy={FLOOR} r={4.2} />
          ))}
          <circle className="rv-ball" cx={now.x} cy={now.y - 9} r={9} />
          <text x={LEFT} y={FLOOR + 27} textAnchor="middle">
            Today
          </text>
          {day >= 1 && x(last) > 100 && (
            <text className="rv-day" x={now.x} y={FLOOR + 27} textAnchor={x(last) > width - 40 ? 'end' : 'middle'}>
              Day {Math.round(day)}
            </text>
          )}
        </svg>
      </div>
      <div className="rv-foot">
        <p aria-live="polite">
          {full
            ? 'That is enough studying for one question.'
            : !latest
              ? 'How well did you know it? The dotted hops show when each answer would bring it back.'
              : latest.days
                ? `Asked again after ${gap(latest.days)}. How did it go this time?`
                : `Asked again ${STEP} minutes later. How did it go this time?`}
        </p>
        {hops.length > 0 && (
          <button
            type="button"
            className="fig-quiet"
            onClick={() => {
              setHops([]);
              setCard(FRESH);
            }}
          >
            Start over
          </button>
        )}
      </div>
      <figcaption>The same scheduling rules as the app.</figcaption>
    </figure>
  );
}
