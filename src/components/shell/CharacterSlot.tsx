'use client';

import { useEffect, useRef, useState } from 'react';
import { useStage } from '@/components/stage/StageProvider';

interface Props {
  talking: boolean;
  onPoke: () => void;
}

/**
 * Where the character lives. It is a real button (click / Enter / Space to
 * say hi) and holds the original illustration, which stays visible until the
 * 3D character is drawn in exactly the same box, and remains the fallback when
 * WebGL or the model is unavailable.
 */
export function CharacterSlot({ talking, onPoke }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const { stage, characterLive } = useStage();
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (!stage) return;
    stage.setCharacterSlot(ref.current);
    return () => stage.setCharacterSlot(null);
  }, [stage]);

  useEffect(() => {
    stage?.character.setTalking(talking);
  }, [stage, talking]);

  // the illustration's two-frame talking loop, as on the original site; it
  // starts once the second frame is decoded, so it never flashes an empty frame
  useEffect(() => {
    if (characterLive || !talking) {
      setFrame(0);
      return;
    }
    let id: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    const second = new Image();
    second.src = '/images/avatar/me-listening2.webp';
    second.decode().then(
      () => {
        if (!cancelled) id = setInterval(() => setFrame((f) => (f + 1) % 2), 200);
      },
      () => {},
    );
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [talking, characterLive]);

  return (
    <button
      ref={ref}
      type="button"
      className="character-slot"
      data-live={characterLive ? '1' : '0'}
      aria-label="Say hi to John"
      onClick={() => {
        stage?.character.poke();
        onPoke();
      }}
      onPointerEnter={(e) => e.pointerType === 'mouse' && stage?.character.setHover(true)}
      onPointerLeave={() => stage?.character.setHover(false)}
      onFocus={() => stage?.character.setHover(true)}
      onBlur={() => stage?.character.setHover(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/images/avatar/me-listening${frame + 1}.webp`}
        width={600}
        height={600}
        fetchPriority="high"
        alt="Illustration of John wearing headphones and holding a record player"
        className="character-png"
        draggable={false}
      />
    </button>
  );
}
