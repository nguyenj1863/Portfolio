'use client';

import { useRef, useState } from 'react';

/** a short, silent recording; it plays when it is asked to */
export function Clip({ src, poster, w, h, label }: { src: string; poster: string; w: number; h: number; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  return (
    <div className="clip" data-on={on ? '' : undefined}>
      <video ref={video} src={src} poster={poster} width={w} height={h} preload="none" muted loop playsInline onPlay={() => setOn(true)} onPause={() => setOn(false)} aria-label={label} />
      <button type="button" aria-label={on ? 'Pause the recording' : 'Play the recording'} onClick={() => (on ? video.current!.pause() : void video.current!.play().catch(() => {}))}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {on ? <path d="M8 5v14M16 5v14" /> : <path className="solid" d="M7 4.5v15l13-7.5z" />}
        </svg>
        {!on && <span>Play</span>}
      </button>
    </div>
  );
}
