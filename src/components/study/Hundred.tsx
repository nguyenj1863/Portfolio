'use client';

import type { CSSProperties } from 'react';
import { useSeen } from './hooks';

/** a hundred questions as dots: how many got the right answer before, and how many do now */
export function Hundred({ before, after, what }: { before: number; after: number; what: string }) {
  const [ref, seen] = useSeen<HTMLElement>(0.5);
  return (
    <figure ref={ref} className="fig hundred" data-seen={seen ? '' : undefined}>
      <p className="hundred-nums">
        <b>{before}%</b>
        <svg viewBox="0 0 64 24" aria-hidden="true">
          <path d="M2 12h58M49 2.5L60 12 49 21.5" />
        </svg>
        <span className="sr-only">to</span>
        <b>{after}%</b>
        <span className="hundred-what">{what}</span>
      </p>
      <div className="hundred-dots" aria-hidden="true">
        {Array.from({ length: 100 }, (_, i) => (
          <i key={i} data-is={i < before ? 'had' : i < after ? 'won' : undefined} style={{ '--n': i < before ? i * 0.25 : i - before } as CSSProperties} />
        ))}
      </div>
    </figure>
  );
}
