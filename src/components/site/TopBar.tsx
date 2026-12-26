import { memo, useEffect, useRef, useState } from 'react';
import { INDEXES, studyOf, type Entry, type Section } from '@/content/stops';
import { SOCIALS } from '@/content/site';

type Index = keyof typeof INDEXES;

/**
 * The name, two menus (everything on the site, two clicks away) and the ways
 * to reach John. A menu has no box of its own: it is set where the right
 * column stands, in the column's type, and the column makes way for it. So the
 * sculpture is never covered.
 */
export function TopBar({ entry }: { entry: Entry }) {
  const [open, setOpen] = useState<Index | null>(null);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => setOpen(null), [entry]);
  useEffect(() => {
    if (!open) return;
    document.documentElement.dataset.menu = open;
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
      delete document.documentElement.dataset.menu;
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
            <div id={`ix-${k}`} className="ix-panel" data-theme={entry.theme} data-overlay="" data-open={open === k ? '' : undefined} inert={open !== k}>
              <p className="head">{k === 'work' ? 'Work' : 'Projects'}</p>
              {INDEXES[k].map((s) => (
                <List key={s.id} section={s} entry={entry} />
              ))}
            </div>
          </div>
        ))}
        {SOCIALS.map((s) => (
          <a key={s.key} className="tone" href={s.href} data-preview={s.key} onClick={() => setOpen(null)} {...(s.key === 'email' ? { 'aria-haspopup': 'dialog' as const } : { target: '_blank', rel: 'noopener noreferrer' })}>
            {s.label}
            {s.key !== 'email' && <span className="sr-only"> (opens in a new tab)</span>}
          </a>
        ))}
      </nav>
    </header>
  );
}

function List({ section: s, entry }: { section: Section; entry: Entry }) {
  const rows = s.entries.map((e) => <Row key={e.id} e={e} here={e === entry} />);
  if (rows.length === 1) return <ul>{rows}</ul>;
  return (
    <div className="ix-group">
      <p>{s.label}</p>
      <ul>{rows}</ul>
    </div>
  );
}

const Row = memo(function Row({ e, here }: { e: Entry; here: boolean }) {
  return (
    <li className="ix-row">
      <a className="ix-main" href={e.path} aria-current={here ? 'page' : undefined}>
        <strong>{e.name}</strong>
        <span>{e.brief[0]}</span>
      </a>
      {e.study && !e.study.at && (
        <a className="ix-study" href={studyOf(e)}>
          Case study<span className="sr-only">: {e.name}</span>
        </a>
      )}
    </li>
  );
});
