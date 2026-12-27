import type { RefObject } from 'react';
import { analytics } from '@/lib/analytics/clarity';
import type { Stage } from '@/lib/stage/stage';
import type { Action } from '@/lib/stage/scenes/types';

/**
 * Plain buttons for what the pointer can do with a sculpture. They show
 * themselves when a keyboard reaches them.
 */
export function Controls({ stage, actions }: { stage: RefObject<Stage | null>; actions: readonly Action[] }) {
  const turn = (v: number) => {
    stage.current?.spin(v);
    analytics.track('model_interacted');
  };
  return (
    <section className="controls" aria-label="Artwork controls">
      <button type="button" onClick={() => turn(-5)}>
        Turn left
      </button>
      <button type="button" onClick={() => turn(5)}>
        Turn right
      </button>
      {actions.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => {
            a.run();
            analytics.track(a.id === 'feed' ? 'strawberry_interacted' : 'model_interacted');
          }}
        >
          {a.label}
        </button>
      ))}
    </section>
  );
}
