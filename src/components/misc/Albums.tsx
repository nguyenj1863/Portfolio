'use client';

import { useEffect, useRef, useState } from 'react';
import { useStage } from '@/components/stage/StageProvider';

export interface Album {
  title: string;
  artist: string;
  image: string;
}

/** Keep a cover's title bubble inside the content panel (covers at the edges). */
function place(li: HTMLElement) {
  const tip = li.querySelector<HTMLElement>('.album-tip');
  const bounds = li.closest('main')?.getBoundingClientRect();
  if (!tip || !bounds) return;
  tip.style.setProperty('--shift', '0px');
  const box = li.getBoundingClientRect();
  const half = tip.offsetWidth / 2;
  const centre = box.left + box.width / 2;
  const pad = 10;
  let shift = 0;
  if (centre - half < bounds.left + pad) shift = bounds.left + pad - (centre - half);
  else if (centre + half > bounds.right - pad) shift = bounds.right - pad - (centre + half);
  tip.style.setProperty('--shift', `${Math.round(shift)}px`);
}

/**
 * Favourite albums as a wall of covers. Hover or focus shows the title; on
 * touch, a tap toggles it. The character glances at the cover you're on.
 */
export function Albums({ albums }: { albums: Album[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const { stage } = useStage();
  const list = useRef<HTMLUListElement>(null);

  // keep every title bubble inside the panel, not just the one being hovered
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.querySelectorAll<HTMLElement>('.album').forEach(place));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (open === null) return;
    const close = () => setOpen(null);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <ul ref={list} className="albums" aria-label="Favourite albums">
      {albums.map((a, i) => (
        <li key={`${a.artist}-${a.title}`} className="album" data-open={open === i ? '1' : '0'}>
          <button
            type="button"
            className="album-button"
            aria-label={`${a.title} by ${a.artist}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              place(e.currentTarget.parentElement!);
              setOpen((o) => (o === i ? null : i));
            }}
            onPointerEnter={(e) => {
              place(e.currentTarget.parentElement!);
              if (e.pointerType === 'mouse') stage?.lookAt(e.currentTarget);
            }}
            onPointerLeave={() => stage?.lookAt(null)}
            onFocus={(e) => {
              place(e.currentTarget.parentElement!);
              stage?.lookAt(e.currentTarget);
            }}
            onBlur={() => stage?.lookAt(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          </button>
          <span className="album-tip" aria-hidden="true">
            <strong className="block font-bold">{a.title}</strong>
            {a.artist}
          </span>
        </li>
      ))}
    </ul>
  );
}
