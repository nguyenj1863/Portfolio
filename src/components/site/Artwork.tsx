import type { RefObject } from 'react';
import type { Stage } from '@/lib/stage/stage';
import type { Action } from '@/lib/stage/scenes/types';

/**
 * Plain buttons for what the pointer can do with a sculpture. They show
 * themselves when a keyboard reaches them.
 */
export function Controls({ stage, actions }: { stage: RefObject<Stage | null>; actions: readonly Action[] }) {
  return (
    <section className="controls" aria-label="Artwork controls">
      <button type="button" onClick={() => stage.current?.spin(-5)}>
        Turn left
      </button>
      <button type="button" onClick={() => stage.current?.spin(5)}>
        Turn right
      </button>
      {actions.map((a) => (
        <button key={a.id} type="button" onClick={() => a.run()}>
          {a.label}
        </button>
      ))}
    </section>
  );
}
