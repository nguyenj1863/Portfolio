'use client';

import { useStudio } from './StudioProvider';
import type { ChapterId } from '@/lib/studio/chapters';

/**
 * When the studio can't run (no WebGL, a connection asking to save data, ?nogl, or a failed load) a chapter
 * shows a still of its scene in the place the studio would have stood: one frame of the same set, rendered with
 * a clear background so it sits on either theme. While the studio is coming or running this renders nothing, so
 * those visitors never download it. Every still is the same shape, with the set standing on its bottom edge.
 */
export function Still({ chapter }: { chapter: ChapterId }) {
  const { status } = useStudio();
  if (status !== 'failed') return null;
  const src = (w: number) => `/images/stills/${chapter}-${w}.webp`;
  return (
    <div className="still" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed; it must not load unless the studio fails */}
      <img
        src={src(800)}
        srcSet={`${src(800)} 800w, ${src(1400)} 1400w`}
        sizes="(min-width: 1024px) 50vw, 92vw"
        width={1400}
        height={1273}
        alt=""
        loading={chapter === 'home' ? 'eager' : 'lazy'}
        decoding="async"
      />
    </div>
  );
}
