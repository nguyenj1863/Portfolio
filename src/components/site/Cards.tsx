import { ENTRIES } from '@/content/stops';
import { SITE, SOCIALS } from '@/content/site';

/**
 * What is behind the three links that lead to John, as small printed things: a
 * business card, a GitHub profile in a few lines, and an envelope that is
 * already addressed. Everything on them is on the page or on the profile they
 * lead to.
 */
export type CardName = 'linkedin' | 'github' | 'email';

const of = (id: string) => ENTRIES.find((e) => e.id === id)!;

function Business() {
  return (
    <div className="card-in">
      <p className="card-top">
        <strong>{SITE.name}</strong>
        <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true">
          <rect x="0.7" y="0.7" width="18.6" height="18.6" rx="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M6 8.6v5.9M9.6 14.5V8.6m0 3.2c0-2 1-3.1 2.4-3.1s2.2 1 2.2 2.7v3.1" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="6" cy="5.9" r="1.1" fill="currentColor" />
        </svg>
      </p>
      <p>Software engineering and AI</p>
      <ul>
        {[of('karbon'), of('kal')].map((e) => (
          <li key={e.id}>
            <span>{e.role}</span>
            <strong>{e.name}</strong>
          </li>
        ))}
        <li>
          <span>Computer Science</span>
          <strong>University of Guelph</strong>
        </li>
      </ul>
    </div>
  );
}

/** public repositories of his own, and what is in them */
const REPOS: [name: string, what: string][] = [
  ['Chromaticity', 'TypeScript'],
  ['john-website', 'This site'],
  ['Audio-CNN', 'Python'],
];

function Profile() {
  return (
    <div className="card-gh">
      <p className="card-who">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/previews/avatar.webp" width={58} height={58} alt="" decoding="sync" />
        <span>
          <strong>{SITE.name}</strong>
          @nguyenj1863
        </span>
      </p>
      <ul>
        {REPOS.map(([name, what]) => (
          <li key={name}>
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <path d="M3.4 13.2V3.3c0-.9.6-1.5 1.5-1.5h7.7v9.6H4.7c-.8 0-1.3.6-1.3 1.3 0 .8.5 1.5 1.3 1.5h7.9" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            <strong>{name}</strong>
            <span>{what}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Envelope() {
  return (
    <div className="card-mail">
      <p className="mail-from">
        {SITE.name}
        <br />
        University of Guelph
      </p>
      <span className="mail-stamp">
        <svg viewBox="0 0 40 46" aria-hidden="true">
          <path d="M8 35c-1.6-3-2.3-6.400-2-9.600C6.600 17 12.200 11 20 11s13.400 6 14 14.400c.3 3.200-.4 6.600-2 9.600-3 2.800-7.200 4-12 4s-9-1.200-12-4Z" fill="#f7f5ee" />
          <circle cx="13.600" cy="24.200" r="2" fill="#161816" />
          <circle cx="26.400" cy="24.200" r="2" fill="#161816" />
          <path d="M18.200 27.300h3.600l-1.800 2Z" fill="#161816" stroke="#161816" strokeLinejoin="round" strokeWidth=".8" />
          <path d="M20 29.300c-.3 1.700-1.600 2.500-3.200 2.300M20 29.300c.3 1.700 1.600 2.500 3.200 2.300" fill="none" stroke="#161816" strokeLinecap="round" strokeWidth="1" />
          <path d="M11 30.300l-4.200.5M11.300 32l-3.800 1.500M29 30.300l4.200.5M28.700 32l3.800 1.500" stroke="#161816" strokeLinecap="round" strokeWidth=".6" opacity=".6" />
        </svg>
      </span>
      <svg className="mail-mark" viewBox="0 0 76 44" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1">
          <circle cx="22" cy="22" r="18" />
          <circle cx="22" cy="22" r="12.500" />
          <path d="M43 11c6-4 10 4 16 0s10 4 16 0M44 18c6-4 10 4 16 0s9 3 15 0M44 25c6-4 10 4 16 0s9 3 15 0M43 32c6-4 10 4 16 0s10 4 16 0" />
        </g>
      </svg>
      <p className="mail-to">{SOCIALS.find((s) => s.key === 'email')!.href.replace('mailto:', '')}</p>
    </div>
  );
}

export const CARDS: Record<CardName, () => React.JSX.Element> = { linkedin: Business, github: Profile, email: Envelope };
