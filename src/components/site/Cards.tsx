import { ENTRIES } from '@/content/stops';
import { PHOTO } from '@/content/previews';
import { SITE } from '@/content/site';

/**
 * What is behind the links to John's profiles, as small printed things: a
 * business card, and a GitHub profile in a few lines. (The third one, the
 * postcard, is in Postcard.tsx.) Everything on them is on the page or on the
 * profile they lead to.
 */
export type CardName = 'linkedin' | 'github';

const of = (id: string) => ENTRIES.find((e) => e.id === id)!;

/** his LinkedIn profile; the photograph on it is the one there (npm run photo), and without it the card is complete too */
function Business({ photo }: { photo: boolean }) {
  return (
    <div className="card-in" data-photo={photo ? '' : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={PHOTO} width={58} height={58} alt="" decoding="sync" />}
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

export const CARDS: Record<CardName, (p: { photo: boolean }) => React.JSX.Element> = { linkedin: Business, github: Profile };
