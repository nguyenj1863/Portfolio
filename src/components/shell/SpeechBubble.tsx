'use client';

import { useEffect, useRef, useState } from 'react';
import { useMusic, type Track } from '@/lib/useNowPlaying';
import { useReducedMotion } from '@/lib/motion/reducedMotion';

const TYPE_MS = 45;
const SHOW_MUSIC_AFTER = 3000;

interface Props {
  message: string;
  /** Changing this restarts the typing (e.g. after the character is clicked). */
  replay: number;
  onTyping: (typing: boolean) => void;
}

/**
 * The welcome bubble: types the section's line, then (after a pause) shows
 * what John is listening to. Screen readers get the whole line at once.
 */
export function SpeechBubble({ message, replay, onTyping }: Props) {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  const [showMusic, setShowMusic] = useState(false);
  const music = useMusic();
  const typingRef = useRef(false);

  useEffect(() => {
    setShowMusic(false);
    setCount(reduced ? message.length : 0);
  }, [message, replay, reduced]);

  const typing = count < message.length;
  useEffect(() => {
    if (typingRef.current !== typing) {
      typingRef.current = typing;
      onTyping(typing);
    }
  }, [typing, onTyping]);

  useEffect(() => {
    if (typing) {
      const t = setTimeout(() => setCount((c) => c + 1), TYPE_MS);
      return () => clearTimeout(t);
    }
    if (!showMusic) {
      const t = setTimeout(() => setShowMusic(true), SHOW_MUSIC_AFTER);
      return () => clearTimeout(t);
    }
  }, [typing, count, showMusic]);

  const track = showMusic && music?.track ? music.track : null;

  return (
    <div className="bubble-wrap">
      <div className={`bubble ${track ? 'bubble--music' : ''}`}>
        <span className="sr-only">{message}</span>
        {track ? (
          <NowPlaying track={track} />
        ) : (
          <span className="neon-glow" aria-hidden="true">
            {message.slice(0, count)}
            <span className="bubble-ghost">{message.slice(count)}</span>
          </span>
        )}
      </div>
      <div className="bubble-tail" aria-hidden="true" />
    </div>
  );
}

function NowPlaying({ track }: { track: Track }) {
  return (
    <div className="flex items-center text-left" aria-live="off">
      <div className="relative shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={track.image || '/default-song.png'}
          alt=""
          width={48}
          height={48}
          className={`border border-primary w-12 h-12 rounded-full object-cover ${track.nowplaying ? 'animate-spin-slow' : ''}`}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/default-song.png';
          }}
        />
        <div className="absolute inset-0 m-auto w-3 h-3 bg-[var(--background)] rounded-full border border-primary" />
      </div>
      <div className="overflow-hidden min-w-0 pl-4">
        <div className="text-sm font-body font-light">
          {track.nowplaying ? 'Now Listening on Spotify:' : 'Last Played on Spotify:'}
        </div>
        <div className="truncate font-heading font-bold tracking-tighter neon-glow" title={track.track}>
          {track.track}
        </div>
        <div className="truncate font-body font-light text-sm" title={track.artist}>
          {track.artist}
        </div>
      </div>
    </div>
  );
}
