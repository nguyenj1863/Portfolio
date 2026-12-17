'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CloudSlot } from '@/components/stage/CloudSlot';
import { EXPERIENCE } from '@/content/experience';

/**
 * Work history with one shared object beside it: the point cloud reshapes
 * into whichever role you are reading (by scroll position), hovering or
 * focusing. On small screens each role carries its own small slot and the
 * cloud hops between them as you scroll. Tech lists are rendered on the
 * server and passed in, so no icon code ships to the browser.
 */
export function ExperienceList({ techLists }: { techLists: ReactNode[] }) {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
        }
      },
      // a thin band around the stage's reading line
      { rootMargin: '-38% 0px -56% 0px' },
    );
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const current = EXPERIENCE[active];
  return (
    <div className="xp">
      <ol className="xp-list">
        {EXPERIENCE.map((x, i) => (
          <li
            key={x.id}
            ref={(el) => {
              items.current[i] = el;
            }}
            data-index={i}
            data-active={i === active ? '1' : '0'}
            className="xp-item"
            onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(i)}
            onFocus={() => setActive(i)}
          >
            <CloudSlot className="xp-mini" shape={x.cloud} label={x.cloudLabel} />
            <div className="xp-head">
              <h3 className="xp-org">{x.org}</h3>
              <span className="xp-dates">{x.dates}</span>
            </div>
            <p className="xp-role">
              {x.role}
              {x.orgNote && <span className="xp-note"> · {x.orgNote}</span>}
            </p>
            <ul className="xp-points">
              {x.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            {techLists[i] && (
              <div className="xp-tech">
                {x.techLabel && <p className="eyebrow mb-2">{x.techLabel}</p>}
                {techLists[i]}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="xp-aside">
        <CloudSlot className="xp-stage" shape={current.cloud} label={current.cloudLabel} />
        <p className="xp-caption" aria-hidden="true">
          {current.org}
        </p>
      </div>
    </div>
  );
}
