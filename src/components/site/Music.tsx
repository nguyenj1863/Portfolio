'use client';

import type { CSSProperties } from 'react';
import { ALBUMS } from '@/content/albums';
import { shelf, useShelf } from '@/lib/shelf';

/**
 * The words beside the crate: which album is out, where to hear it, the ones
 * next to it, and a list of all of them. The stage follows what is picked
 * here, and this follows what is picked there (lib/shelf.ts).
 */
export function Music({ i }: { i: number }) {
  const { at } = useShelf();
  const a = ALBUMS[at];
  const listed = [...ALBUMS].sort((p, q) => p.cell - q.cell);
  return (
    <div className="music r" style={{ '--i': i } as CSSProperties}>
      <p className="album" aria-live="polite">
        <strong>{a.title}</strong>
        <span>
          {a.artist}, {a.year}
        </span>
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
        <a className="study" href={a.href} target="_blank" rel="noopener noreferrer" data-preview={a.cover} data-beside="">
          Open on Spotify <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
      <details className="fold all-albums">
        <summary>All {ALBUMS.length} albums</summary>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <ul data-scroll data-beside="" tabIndex={0} aria-label="All albums">
          {listed.map((b) => (
            <li key={b.slug}>
              <a href={b.href} target="_blank" rel="noopener noreferrer" data-preview={b.cover}>
                {b.title} <span>{b.artist}</span>
                <span className="sr-only"> (opens Spotify in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

const Arrow = ({ left }: { left?: boolean }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={left ? 'M16 10H4m5-5-5 5 5 5' : 'M4 10h12m-5-5 5 5-5 5'} />
  </svg>
);
