'use client';

import type { CSSProperties } from 'react';
import { ALBUMS, FEATURED } from '@/content/albums';
import { shelf, useShelf } from '@/lib/shelf';

/**
 * The words beside the crate: which album is out, where to hear it, the ones
 * next to it, and the way to all of them. The stage follows what is picked
 * here, and this follows what is picked there (lib/shelf.ts).
 */
export function Music({ i }: { i: number }) {
  const at = useShelf();
  const a = FEATURED[at];
  return (
    <div className="music r" style={{ '--i': i } as CSSProperties}>
      <p className="album" aria-live="polite">
        <strong>{a.title}</strong>
        <span>{a.artist}</span>
        <span>{a.year}</span>
      </p>
      <p className="album-go">
        <button type="button" className="step" onClick={() => shelf.take(at - 1)}>
          <Arrow left />
          <span className="sr-only">Previous album</span>
        </button>
        <button type="button" className="step" onClick={() => shelf.take(at + 1)}>
          <Arrow />
          <span className="sr-only">Next album</span>
        </button>
        <a className="study" href={a.href} target="_blank" rel="noopener noreferrer">
          Open on Spotify <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
      <p className="links">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/off-the-clock/albums">All {ALBUMS.length} albums</a>
      </p>
    </div>
  );
}

const Arrow = ({ left }: { left?: boolean }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={left ? 'M16 10H4m5-5-5 5 5 5' : 'M4 10h12m-5-5 5 5-5 5'} />
  </svg>
);
