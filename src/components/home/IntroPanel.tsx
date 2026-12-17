'use client';

import Link from 'next/link';
import { LuArrowRight } from 'react-icons/lu';
import { useDirector } from '@/components/studio/Director';
import { useStudio } from '@/components/studio/StudioProvider';
import { useReducedMotion } from '@/lib/motion/reducedMotion';

/**
 * Track 01. The copy is in the HTML from the first byte; during the opening
 * sequence it waits off-stage and settles in with the rest of the UI.
 */
export function IntroPanel({ text }: { text: string }) {
  const { goTrack } = useDirector();
  const { studio, status } = useStudio();
  const reduced = useReducedMotion();
  const [first, ...rest] = text.split(/(?<=\.)\s/);
  return (
    <div className="panel intro-panel">
      <p className="eyebrow">
        <span className="eyebrow-track">01</span>
        <span>Introduction</span>
      </p>
      <h1 id="intro-title" className="intro-copy" tabIndex={-1}>
        <span className="intro-hello">{first}</span> <span className="intro-rest">{rest.join(' ')}</span>
      </h1>
      <div className="intro-actions">
        <a
          href="#experience"
          className="btn btn-primary"
          onClick={(e) => {
            e.preventDefault();
            goTrack(1);
          }}
        >
          Explore My Work <LuArrowRight aria-hidden="true" />
        </a>
        <Link href="/overview" className="btn btn-ghost">
          One-page overview
        </Link>
      </div>
      {status === 'ready' && !reduced ? (
        <button
          type="button"
          className="replay"
          onClick={() => {
            window.scrollTo({ top: 0 });
            studio?.replayIntro();
          }}
        >
          ↺ Replay the intro
        </button>
      ) : null}
    </div>
  );
}
