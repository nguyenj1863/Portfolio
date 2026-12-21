import { STOPS } from '@/content/stops';

type OnLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => void;

/**
 * The stops along the bottom of the screen: one mark each, the current one
 * named. Every mark is a real link, so the sequence also works as a plain
 * list of pages.
 */
export function Timeline({
  current,
  remembered,
  onLink,
  onStep,
}: {
  current: number;
  remembered: Map<string, string>;
  onLink: OnLink;
  onStep: (d: 1 | -1) => void;
}) {
  return (
    <nav className="timeline r" style={{ '--i': 4 } as React.CSSProperties} aria-label="Sections">
      <button type="button" className="tl-step" onClick={() => onStep(-1)} disabled={current === 0} aria-label="Previous section">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 12.5V3.5M3.8 7.7 8 3.5l4.2 4.2" />
        </svg>
      </button>
      <ol>
        {STOPS.map((s, i) => {
          const to = remembered.get(s.id) ?? s.entries[0].path;
          return (
            <li key={s.id} data-on={i === current ? '' : undefined} data-past={i < current ? '' : undefined}>
              <a href={to} aria-current={i === current ? 'page' : undefined} onClick={(e) => onLink(e, to)}>
                <span className="tl-n">{s.n}</span>
                <span className="tl-bar" aria-hidden="true" />
                <span className="tl-label">{s.label}</span>
              </a>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="tl-step"
        onClick={() => onStep(1)}
        disabled={current === STOPS.length - 1}
        aria-label="Next section"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 3.5v9M3.8 8.3 8 12.5l4.2-4.2" />
        </svg>
      </button>
    </nav>
  );
}

/**
 * Stops and resumes the scenes' own motion (WCAG 2.2.2). It ends the timeline
 * on wide screens; on phones the numbers need that room, and it sits beside
 * the artwork instead.
 */
export function PauseSwitch({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="tl-step pause r"
      style={{ '--i': 4 } as React.CSSProperties}
      onClick={onToggle}
      aria-pressed={paused}
      aria-label="Pause animation"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={paused ? 'M5.5 3.9v8.2L12.1 8z' : 'M6 4.25v7.5M10 4.25v7.5'} />
      </svg>
    </button>
  );
}
