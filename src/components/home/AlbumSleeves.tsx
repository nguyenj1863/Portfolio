'use client';

import { useRef, useState, type KeyboardEvent } from 'react';

/**
 * Favourite records as sleeves on a shelf. The covers are the only place on
 * the site where full colour is allowed: everything else stays monochrome.
 *
 * The shelf is a single stop for the Tab key. The arrow keys, Home and End
 * move along it, so a keyboard doesn't have to pass forty sleeves to go on.
 */
export interface Album {
  title: string;
  artist: string;
  image: string;
}

export function AlbumSleeves({ albums }: { albums: Album[] }) {
  const [active, setActive] = useState(0);
  const shelf = useRef<HTMLUListElement>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = shelf.current ? [...shelf.current.querySelectorAll<HTMLElement>('figure')] : [];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    // Up and Down move a whole row: as many sleeves as share the first one's line (measured on the
    // shelf's slots, which the lift of a focused sleeve doesn't move)
    const slots = items.map((el) => (el.parentElement as HTMLElement).offsetTop);
    const first = slots.findIndex((y) => y !== slots[0]);
    const cols = first > 0 ? first : items.length;
    const moves: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      ArrowDown: at + cols,
      ArrowUp: at - cols,
      Home: 0,
      End: items.length - 1,
    };
    const to = moves[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(items.length - 1, to));
    setActive(next);
    items[next].focus();
  };

  return (
    <ul ref={shelf} className="sleeves" aria-label="Favourite albums" onKeyDown={onKeyDown}>
      {albums.map((a, i) => (
        <li key={`${a.artist}-${a.title}`} className="sleeve">
          <figure tabIndex={i === active ? 0 : -1} onFocus={() => setActive(i)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.image} alt="" width={160} height={160} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            <figcaption>
              <span className="sleeve-title">{a.title}</span>
              <span className="sleeve-artist">{a.artist}</span>
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}
