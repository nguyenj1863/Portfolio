'use client';

import type { CSSProperties } from 'react';
import type { Interest } from '@/content/stops';
import { ALBUMS, FEATURED } from '@/content/albums';
import { shelf, useShelf } from '@/lib/shelf';

/**
 * Off the Clock: which of the three things is in the middle of the stage, and
 * its caption. The stage follows what is picked here, and this follows what is
 * picked there (lib/shelf.ts). Without the stage all three captions are shown.
 */

const at = (i: number) => ({ '--i': i }) as CSSProperties;

export function Interests({ of, i }: { of: Interest[]; i: number }) {
  const { kind } = useShelf();
  return (
    <div className="choices r" role="group" aria-label="Interests" style={at(i)}>
      {of.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === kind} onClick={() => shelf.show(x.id)}>
          {x.name}
        </button>
      ))}
    </div>
  );
}

export function Captions({ of, i }: { of: Interest[]; i: number }) {
  const { kind } = useShelf();
  return (
    <div className="captions" aria-live="polite">
      {of.map((x) => (
        <section key={x.id} className="caption" data-on={x.id === kind ? '' : undefined} aria-label={x.name}>
          <h2 className="head r" style={at(i)}>
            {x.head}
          </h2>
          {x.id === 'music' ? (
            <Album i={i + 1} />
          ) : (
            <>
              <p className="caption-title r" style={at(i + 1)}>
                {x.title}
              </p>
              <p className="caption-text r" style={at(i + 2)}>
                {x.text}
              </p>
              {x.link && (
                <p className="links r" style={at(i + 3)}>
                  <a href={x.link.href}>{x.link.label}</a>
                </p>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

/** the album that is out of the rack, where to hear it, the ones next to it, and the way to all of them */
function Album({ i }: { i: number }) {
  const { album } = useShelf();
  const a = FEATURED[album];
  return (
    <>
      <p className="caption-title r" style={at(i)}>
        {a.title}
      </p>
      <p className="caption-text r" style={at(i + 1)}>
        {a.artist}, {a.year}
      </p>
      <p className="album-go r" style={at(i + 2)}>
        <button type="button" className="step" onClick={() => shelf.take(album - 1)}>
          <Arrow left />
          <span className="sr-only">Previous album</span>
        </button>
        <button type="button" className="step" onClick={() => shelf.take(album + 1)}>
          <Arrow />
          <span className="sr-only">Next album</span>
        </button>
        <a className="study" href={a.href} target="_blank" rel="noopener noreferrer">
          Open on Spotify <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
      <p className="links r" style={at(i + 3)}>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/off-the-clock/albums">All {ALBUMS.length} albums</a>
      </p>
    </>
  );
}

const Arrow = ({ left }: { left?: boolean }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={left ? 'M16 10H4m5-5-5 5 5 5' : 'M4 10h12m-5-5 5 5-5 5'} />
  </svg>
);
