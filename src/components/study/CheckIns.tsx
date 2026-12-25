'use client';

import { useState } from 'react';
import { scatter } from './hooks';

/** two hours of studying, and where the questions land in it: 15 minutes apart, give or take 40% */
const SESSION = 120;
const BASE = 15;
const SPREAD = 0.4;

const roll = (seed: number) => {
  const at: number[] = [];
  let t = 0;
  for (let i = 0; ; i++) {
    t += BASE * (1 - SPREAD + 2 * SPREAD * scatter(seed * 40 + i));
    if (t > SESSION - 2) return at;
    at.push(t);
  }
};

export function CheckIns() {
  const [seed, setSeed] = useState(3);
  const at = roll(seed);
  return (
    <figure className="fig checkins">
      <div className="ci-line" role="img" aria-label={`In this session the questions come after ${at.map((t) => Math.round(t)).join(', ')} minutes.`}>
        {Array.from({ length: SESSION / BASE + 1 }, (_, i) => (
          <i key={i} style={{ left: `${(i * BASE * 100) / SESSION}%` }} data-long={i % 2 ? undefined : ''}>
            {i % 2 ? null : <span>{i * BASE || '0 min'}</span>}
          </i>
        ))}
        {at.map((t, i) => (
          <b key={`${seed}-${i}`} style={{ left: `${(t / SESSION) * 100}%`, animationDelay: `${i * 55}ms` }}>
            ?
          </b>
        ))}
      </div>
      <figcaption>
        Two hours of studying. Each mark is a question.{' '}
        <button type="button" className="fig-link" onClick={() => setSeed(seed + 1)}>
          Study another two hours
        </button>
      </figcaption>
    </figure>
  );
}
