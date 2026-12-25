'use client';

import { scatter, useSeen } from './hooks';

/** a hundred pieces of plastic: how many of them the classifier called right */
const flake = (n: number) => {
  // a small irregular chip, always the same one in the same place
  const r = (k: number) => scatter(n * 64 + k);
  const sides = 5 + Math.floor(r(9) * 3);
  return `M${Array.from({ length: sides }, (_, i) => {
    const a = ((i + (r(i) - 0.5) * 0.55) / sides) * Math.PI * 2;
    const d = 6.6 + r(i + 20) * 3.6;
    return `${(12 + Math.cos(a) * d).toFixed(1)} ${(12 + Math.sin(a) * d).toFixed(1)}`;
  }).join('L')}Z`;
};
/** which ones it got wrong: spread over the lot */
const wrongs = (count: number) => new Set(Array.from({ length: count }, (_, i) => Math.floor(((i * 0.6180339 + 0.37) % 1) * 100)));

export function Flakes({ right }: { right: number }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.5);
  const missed = wrongs(100 - right);
  // two of the scattered places can fall on the same piece
  for (let i = 0; missed.size < 100 - right; i += 7) missed.add(i);
  return (
    <div ref={ref} className="flakes" data-seen={seen ? '' : undefined} role="img" aria-label={`${right} of 100 pieces called right`}>
      {Array.from({ length: 100 }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" data-wrong={missed.has(i) ? '' : undefined} style={{ transitionDelay: `${(i % 20) * 16 + Math.floor(i / 20) * 40}ms` }}>
          <path d={flake(i)} />
        </svg>
      ))}
    </div>
  );
}
