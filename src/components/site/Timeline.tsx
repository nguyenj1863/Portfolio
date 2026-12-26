import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ENTRIES, SECTIONS, type Located } from '@/content/stops';
import { SOCIALS } from '@/content/site';

const Arrow = ({ d }: { d: 'up' | 'down' }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d={d === 'up' ? 'M8 12.5V3.5M3.8 7.7 8 3.5l4.2 4.2' : 'M8 3.5v9M3.8 8.3 8 12.5l4.2-4.2'} />
  </svg>
);

/** where a section's name leads: to its first entry, or nowhere else for whoever is in it already */
const wayTo = (s: number, at: Located) => (at.section === s ? at.entry.path : SECTIONS[s].entries[0].path);

/**
 * Every section by name along the bottom of the window. Above the names runs a
 * line with a mark for each entry (Earlier Work has three), and a dot on it
 * travels with the visitor (sync.ts). Each name is a real link, so the
 * sequence also works as a plain list of pages.
 */
export function Timeline({ at, paused, onPause }: { at: Located; paused: boolean; onPause: () => void }) {
  return (
    <nav className="timeline" aria-label="Sections">
      <span className="tl-line tone" aria-hidden="true">
        <span className="tl-done" />
        <span className="tl-mark" />
      </span>
      <ol>
        {SECTIONS.map((s, i) => (
          <li key={s.id} className="tl-item tone" data-on={i === at.section ? '' : undefined}>
            <span className="tl-ticks" aria-hidden="true">
              {s.entries.map((e) => (
                <i key={e.id} data-tick={ENTRIES.indexOf(e)} />
              ))}
            </span>
            <a href={wayTo(i, at)} aria-current={i === at.section ? 'page' : undefined}>
              <span className="tl-n" aria-hidden="true">
                {s.n}
              </span>
              <span className="tl-name">{s.label}</span>
            </a>
          </li>
        ))}
      </ol>
      <PauseSwitch paused={paused} onToggle={onPause} />
    </nav>
  );
}

/** stops and resumes the scenes' own motion (WCAG 2.2.2) */
function PauseSwitch({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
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
 * back or on, and a sheet with every section and the ways to reach John.
 */
export function Dock({ at, paused, onPause }: { at: Located; paused: boolean; onPause: () => void }) {
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { entry } = at;
  const section = SECTIONS[at.section];
  const prev = ENTRIES[at.at - 1];
  const next = ENTRIES[at.at + 1];
  /** where the visitor came in; from then on sync.ts moves the line */
  const [first] = useState(at.at);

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
    <nav className="dock" aria-label="Sections, compact">
      <span className="dock-line tone" aria-hidden="true" style={{ '--k': first / (ENTRIES.length - 1) } as CSSProperties} />
      {prev ? (
        <a className="dock-step tone" href={prev.path} aria-label={`Previous: ${prev.name}`}>
          <Arrow d="up" />
        </a>
      ) : (
        <span className="dock-step tone" data-off="" aria-hidden="true">
          <Arrow d="up" />
        </span>
      )}
      <button ref={button} type="button" className="dock-name tone" aria-expanded={open} aria-controls="all-sections" onClick={() => setOpen(!open)}>
        <strong>{section.label}</strong>
        <span>
          {at.section + 1} of {SECTIONS.length}
        </span>
        <span className="sr-only">. Show all sections</span>
      </button>
      {next ? (
        <a className="dock-step tone" href={next.path} aria-label={`Next: ${next.name}`}>
          <Arrow d="down" />
        </a>
      ) : (
        <span className="dock-step tone" data-off="" aria-hidden="true">
          <Arrow d="down" />
        </span>
      )}
      <PauseSwitch paused={paused} onToggle={onPause} />
      <div ref={sheet} id="all-sections" className="sheet" data-theme={entry.theme} data-overlay="" data-open={open ? '' : undefined} inert={!open}>
        <button type="button" className="sheet-close" onClick={() => setOpen(false)}>
          Close
        </button>
        <ol>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              {s.entries.length === 1 ? (
                <a href={s.entries[0].path} aria-current={s.entries[0] === entry ? 'page' : undefined} onClick={() => setOpen(false)}>
                  <span aria-hidden="true">{s.n}</span>
                  <strong>{s.label}</strong>
                </a>
              ) : (
                <>
                  <p>
                    <span aria-hidden="true">{s.n}</span>
                    <strong>{s.label}</strong>
                  </p>
                  <ul>
                    {s.entries.map((e) => (
                      <li key={e.id}>
                        <a href={e.path} aria-current={e === entry ? 'page' : undefined} onClick={() => setOpen(false)}>
                          {e.name}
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
            <a key={s.key} href={s.href} {...(s.key === 'email' ? { 'aria-haspopup': 'dialog' as const } : { target: '_blank', rel: 'noopener noreferrer' })}>
              {s.label}
            </a>
          ))}
        </p>
      </div>
      {open && <button type="button" className="sheet-back" data-overlay="" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(false)} />}
    </nav>
  );
}
