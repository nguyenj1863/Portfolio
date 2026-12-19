import { STOPS, PROJECTS_STOP } from '@/content/stops';
import { SOCIALS } from '@/content/site';

type OnLink = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => void;

/** name, a plainly labelled way to the projects, and the ways to reach John */
export function TopBar({ onLink }: { onLink: OnLink }) {
  const projects = STOPS[PROJECTS_STOP].entries[0].path;
  return (
    <header className="topbar r" style={{ '--i': 0 } as React.CSSProperties}>
      <a className="brand" href="/" onClick={(e) => onLink(e, '/')}>
        John Nguyen
      </a>
      <nav className="quick" aria-label="Shortcuts">
        <a href={projects} onClick={(e) => onLink(e, projects)}>
          Projects
        </a>
        {SOCIALS.map((s) =>
          s.key === 'email' ? (
            <a key={s.key} href={s.href}>
              {s.label}
            </a>
          ) : (
            <a key={s.key} href={s.href} target="_blank" rel="noopener noreferrer">
              {s.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ),
        )}
      </nav>
    </header>
  );
}
