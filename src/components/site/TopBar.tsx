import { memo, useEffect, useRef, useState } from 'react';
import { INDEXES, studyOf, type Entry, type Stop, type Theme } from '@/content/stops';
import { SOCIALS } from '@/content/site';

/** the name, two indexes (everything on the site, two clicks away) and the ways to reach John */
export function TopBar({ entry, theme }: { entry: Entry; theme: Theme }) {
  const [open, setOpen] = useState<keyof typeof INDEXES | null>(null);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => setOpen(null), [entry]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      ref.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      setOpen(null);
    };
    const onWheel = (e: WheelEvent) => {
      if (!(e.target as Element).closest?.('[data-overlay]')) setOpen(null);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [open]);

  return (
    <header ref={ref} className="topbar">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="brand tone" href="/">
        John Nguyen
      </a>
      <nav className="quick" aria-label="Main">
        {(['work', 'projects'] as const).map((k) => (
          <div key={k} className="ix">
            <button type="button" className="tone" aria-expanded={open === k} aria-controls={`ix-${k}`} onClick={() => setOpen(open === k ? null : k)}>
              {k === 'work' ? 'Work' : 'Projects'}
            </button>
            <div id={`ix-${k}`} className="ix-panel" data-theme={theme} data-overlay="" data-open={open === k ? '' : undefined} inert={open !== k}>
              <Index stops={INDEXES[k]} entry={entry} />
            </div>
          </div>
        ))}
        {SOCIALS.map((s) => (
          <a key={s.key} className="tone" href={s.href} {...(s.key === 'email' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
            {s.label}
            {s.key !== 'email' && <span className="sr-only"> (opens in a new tab)</span>}
          </a>
        ))}
      </nav>
    </header>
  );
}

function Index({ stops, entry }: { stops: Stop[]; entry: Entry }) {
  return (
    <ul className="ix-list">
      {stops.map((s) =>
        s.entries.length === 1 ? (
          <Row key={s.id} e={s.entries[0]} name={s.label} here={s.entries[0] === entry} />
        ) : (
          <li key={s.id} className="ix-group">
            <p>{s.label}</p>
            <ul>
              {s.entries.map((e) => (
                <Row key={e.id} e={e} name={e.tab?.name ?? e.title} here={e === entry} />
              ))}
            </ul>
          </li>
        ),
      )}
    </ul>
  );
}

const Row = memo(function Row({ e, name, here }: { e: Entry; name: string; here: boolean }) {
  return (
    <li className="ix-row">
      <a className="ix-main" href={e.path} aria-current={here ? 'page' : undefined}>
        <strong>{name}</strong>
        <span>{e.brief[0]}</span>
      </a>
      {e.study && (
        <a className="ix-study" href={studyOf(e)}>
          Case study<span className="sr-only">: {name}</span>
        </a>
      )}
    </li>
  );
});
