import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { STOPS, type Entry, type Stop, type Theme } from '@/content/stops';
import { SOCIALS } from '@/content/site';

const Arrow = ({ d }: { d: 'up' | 'down' }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d={d === 'up' ? 'M8 12.5V3.5M3.8 7.7 8 3.5l4.2 4.2' : 'M8 3.5v9M3.8 8.3 8 12.5l4.2-4.2'} />
  </svg>
);

/** where a stop's name leads: the entry last seen there */
const entryOf = (stop: Stop, i: number, remembered: Map<number, number>) => stop.entries[remembered.get(i) ?? 0];

/**
 * Every stop by name along the bottom of the window. The mark on the line
 * moves with the visitor (sync.ts), and each name is a real link, so the
 * sequence also works as a plain list of pages.
 */
export function Timeline({ current, remembered, paused, onPause }: { current: number; remembered: Map<number, number>; paused: boolean; onPause: () => void }) {
  return (
    <nav className="timeline settle" aria-label="Sections">
      <span className="tl-line tone" aria-hidden="true">
        <span className="tl-done" />
        <span className="tl-mark" />
      </span>
      <ol>
        {STOPS.map((s, i) => (
          <li key={s.id} className="tl-item tone" data-on={i === current ? '' : undefined}>
            <a href={entryOf(s, i, remembered).path} aria-current={i === current ? 'page' : undefined} data-preview={`stop:${s.id}`}>
              <span className="tl-n" aria-hidden="true">
                {s.n}
              </span>
              <span className="tl-name" data-name={s.label}>
                {s.label}
              </span>
            </a>
          </li>
        ))}
      </ol>
      <PauseSwitch paused={paused} onToggle={onPause} />
    </nav>
  );
}

/** stops and resumes the scenes' own motion (WCAG 2.2.2) */
export function PauseSwitch({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="pause tone" onClick={onToggle} aria-pressed={paused} aria-label="Pause animation">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={paused ? 'M5.5 3.9v8.2L12.1 8z' : 'M6 4.25v7.5M10 4.25v7.5'} />
      </svg>
    </button>
  );
}

/**
 * The same sequence on a small screen: where you are, how far along, one step
 * back or on, and a sheet with every stop and the ways to reach John.
 */
export function Dock({
  current,
  entry,
  remembered,
  theme,
  paused,
  onPause,
}: {
  current: number;
  entry: Entry;
  remembered: Map<number, number>;
  theme: Theme;
  paused: boolean;
  onPause: () => void;
}) {
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const prev = STOPS[current - 1];
  const next = STOPS[current + 1];
  /** where the visitor came in; from then on sync.ts moves the line */
  const [first] = useState(current);

  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    html.dataset.overlay = '';
    sheet.current?.querySelector<HTMLElement>('[aria-current="page"], a')?.focus({ preventScroll: true });
    // from the top, unless where the visitor is doesn't fit on it
    sheet.current?.scrollTo(0, 0);
    sheet.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      delete html.dataset.overlay;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  // going somewhere closes it
  useEffect(() => setOpen(false), [entry]);

  return (
    <nav className="dock settle" aria-label="Sections, compact">
      <span className="dock-line tone" aria-hidden="true" style={{ '--k': first / (STOPS.length - 1) } as CSSProperties} />
      {prev ? (
        <a className="dock-step tone" href={entryOf(prev, current - 1, remembered).path} aria-label={`Previous: ${prev.label}`}>
          <Arrow d="up" />
        </a>
      ) : (
        <span className="dock-step tone" data-off="" aria-hidden="true">
          <Arrow d="up" />
        </span>
      )}
      <button ref={button} type="button" className="dock-name tone" aria-expanded={open} aria-controls="all-sections" onClick={() => setOpen(!open)}>
        <strong>{STOPS[current].label}</strong>
        <span>
          {current + 1} of {STOPS.length}
        </span>
        <span className="sr-only">. Show all sections</span>
      </button>
      {next ? (
        <a className="dock-step tone" href={entryOf(next, current + 1, remembered).path} aria-label={`Next: ${next.label}`}>
          <Arrow d="down" />
        </a>
      ) : (
        <span className="dock-step tone" data-off="" aria-hidden="true">
          <Arrow d="down" />
        </span>
      )}
      <PauseSwitch paused={paused} onToggle={onPause} />
      <div ref={sheet} id="all-sections" className="sheet" data-theme={theme} data-overlay="" data-open={open ? '' : undefined} inert={!open}>
        <button type="button" className="sheet-close" onClick={() => setOpen(false)}>
          Close
        </button>
        <ol>
          {STOPS.map((s, i) => (
            <li key={s.id}>
              {s.entries.length === 1 ? (
                <a href={s.entries[0].path} aria-current={s.entries[0] === entry ? 'page' : undefined} onClick={() => setOpen(false)}>
                  <span aria-hidden="true">{s.n}</span>
                  <strong>{s.label}</strong>
                </a>
              ) : (
                <>
                  <a href={entryOf(s, i, remembered).path} onClick={() => setOpen(false)}>
                    <span aria-hidden="true">{s.n}</span>
                    <strong>{s.label}</strong>
                  </a>
                  <ul>
                    {s.entries.map((e) => (
                      <li key={e.id}>
                        <a href={e.path} aria-current={e === entry ? 'page' : undefined} onClick={() => setOpen(false)}>
                          {e.tab}
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </li>
          ))}
        </ol>
        <p className="sheet-contact">
          {SOCIALS.map((s) => (
            <a key={s.key} href={s.href} {...(s.key === 'email' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
              {s.label}
            </a>
          ))}
        </p>
      </div>
      {open && <button type="button" className="sheet-back" data-overlay="" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(false)} />}
    </nav>
  );
}
