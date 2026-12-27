/** Whether anything may be measured in this browser at all. Pure (tested in tests/analytics.test.mjs). */

/** only the site itself counts: not this computer, not a preview of a branch */
export const HOST = 'nguyenj1863s-projects.vercel.app';

export interface Browser {
  host: string;
  /** a program is at the wheel (tests, crawlers) */
  automated: boolean;
  /** John's own switch: ?analytics=off */
  muted: boolean;
  /** the browser tells every site not to (Global Privacy Control, Do Not Track) */
  refuses: boolean;
}

/**
 * The page asks nobody. Clarity is never told that somebody has agreed, so
 * where it takes a yes (the EEA, the UK, Switzerland) it sees that by itself
 * and works without cookies.
 */
export const allowed = (b: Browser) => b.host === HOST && !b.automated && !b.muted && !b.refuses;

/** ?analytics=off or =on, and the address without it */
export function readSwitch(href: string): { set: 'off' | 'on' | null; clean: string } {
  const url = new URL(href);
  const said = url.searchParams.get('analytics');
  if (said === null) return { set: null, clean: href };
  // (by hand: URLSearchParams would write the other parameters anew)
  url.search = url.search
    .slice(1)
    .split('&')
    .filter((p) => p.split('=')[0] !== 'analytics')
    .join('&');
  return { set: said === 'off' || said === 'on' ? said : null, clean: url.href };
}
