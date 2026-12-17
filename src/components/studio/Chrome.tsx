'use client';

import Link from 'next/link';
import { FiGithub } from 'react-icons/fi';
import { MdOutlineMail } from 'react-icons/md';
import { AiOutlineLinkedin } from 'react-icons/ai';
import { LuPause, LuPlay, LuSkipBack, LuSkipForward } from 'react-icons/lu';
import { SOCIALS, TRACKS } from '@/content/site';
import { useDirector } from './Director';
import { useStudio } from './StudioProvider';
import { THEMES } from '@/content/themes';

const ICONS = { email: MdOutlineMail, github: FiGithub, linkedin: AiOutlineLinkedin } as const;

/** Small identity mark (top-left) and direct contact links (top-right). */
export function TopBar() {
  const { chapter } = useDirector();
  const theme = THEMES[chapter] ?? 'dark';
  return (
    <header className="topbar" data-theme={theme}>
      <Link href="/" className="mark" aria-label="John Nguyen, home">
        <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" className="mark-disc">
          <circle cx="16" cy="16" r="15" fill="currentColor" />
          <circle cx="16" cy="16" r="11.2" fill="none" stroke="var(--bg)" strokeOpacity="0.28" strokeWidth="0.7" />
          <circle cx="16" cy="16" r="8.4" fill="none" stroke="var(--bg)" strokeOpacity="0.28" strokeWidth="0.7" />
          <circle cx="16" cy="16" r="5.2" fill="#ff681c" />
          <circle cx="16" cy="16" r="1.3" fill="var(--bg)" />
        </svg>
        <span className="mark-name">John Nguyen</span>
      </Link>
      <ul className="socials" aria-label="Contact">
        {SOCIALS.map((s) => {
          const Icon = ICONS[s.key];
          const external = s.key !== 'email';
          return (
            <li key={s.key}>
              <a
                href={s.href}
                className="icon-link"
                aria-label={s.label}
                title={s.label}
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <Icon aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
    </header>
  );
}

/**
 * The navigation is the record's progress bar: five tracks, a playhead that
 * follows the scroll position, previous/next track buttons and a pause
 * control that stops every animation on the page.
 */
export function TrackNav() {
  const { track, chapter, goTrack, paused, setPaused } = useDirector();
  const { status, studio } = useStudio();
  const theme = THEMES[chapter] ?? 'dark';
  return (
    <nav className="tracknav" aria-label="Sections" data-theme={theme}>
      <button type="button" className="skip-intro" onClick={() => studio?.skipIntro()}>
        Skip intro <span aria-hidden="true">→</span>
      </button>
      <div className="tracknav-inner">
        <div className="transport">
          <button type="button" className="tbtn" onClick={() => goTrack(track - 1)} disabled={track === 0} aria-label="Previous section">
            <LuSkipBack aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tbtn"
            onClick={() => setPaused(!paused)}
            aria-pressed={paused}
            aria-label={paused ? 'Resume animation' : 'Pause animation'}
            title={paused ? 'Resume animation' : 'Pause animation'}
            hidden={status === 'failed'}
          >
            {paused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="tbtn"
            onClick={() => goTrack(track + 1)}
            disabled={track === TRACKS.length - 1}
            aria-label="Next section"
          >
            <LuSkipForward aria-hidden="true" />
          </button>
        </div>
        <ol className="tracks">
          {TRACKS.map((t, i) => (
            <li key={t.anchor} className="track" data-on={i === track ? '1' : '0'} data-done={i < track ? '1' : '0'}>
              <a
                href={t.anchor === 'intro' ? '/#intro' : `/#${t.anchor}`}
                aria-current={i === track ? 'true' : undefined}
                onClick={(e) => {
                  if (window.location.pathname !== '/') return;
                  e.preventDefault();
                  goTrack(i);
                }}
              >
                <span className="track-n">{t.n}</span>
                <span className="track-label">{t.label}</span>
              </a>
            </li>
          ))}
        </ol>
        <div className="bar" aria-hidden="true">
          <div className="bar-fill" />
          <div className="bar-head" />
          {TRACKS.map((t, i) => (
            <span key={t.anchor} className="bar-tick" style={{ left: `${(i / TRACKS.length) * 100}%` }} />
          ))}
        </div>
      </div>
    </nav>
  );
}
