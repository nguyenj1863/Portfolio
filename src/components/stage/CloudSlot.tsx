'use client';

import { useEffect, useRef } from 'react';
import { useStage } from './StageProvider';
import { onTick } from '@/lib/motion/ticker';
import type { SlotHandle } from '@/lib/stage/stage';
import type { ShapeName } from '@/lib/stage/shapes';

interface Props {
  shape: ShapeName;
  /** Accessible description of what the object shows. */
  label: string;
  className?: string;
}

/**
 * A place in the layout where the persistent point cloud can land. The stage
 * picks the slot nearest the reading line; while the live cloud is here the
 * poster (a still of the same object) fades out. Without WebGL the poster is
 * the illustration.
 */
export function CloudSlot({ shape, label, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<SlotHandle | null>(null);
  const { stage } = useStage();

  useEffect(() => {
    const el = ref.current;
    if (!stage || !el) return;
    const h = stage.registerSlot(el, shape);
    handle.current = h;
    const stop = onTick(() => {
      const live = stage.isCloudIn(el) ? '1' : '0';
      if (el.dataset.live !== live) el.dataset.live = live;
    }, 60);
    return () => {
      stop();
      h.dispose();
      handle.current = null;
      el.dataset.live = '0';
    };
    // shape changes are forwarded below without re-registering
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    handle.current?.setShape(shape);
  }, [shape]);

  return (
    <div ref={ref} role="img" aria-label={label} data-live="0" className={`cloud-slot ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={shape}
        src={`/points/posters/${shape}.webp`}
        alt=""
        className="cloud-poster"
        draggable={false}
        loading="lazy"
        decoding="async"
        onError={(e) => {
          e.currentTarget.dataset.missing = '1';
        }}
      />
    </div>
  );
}
