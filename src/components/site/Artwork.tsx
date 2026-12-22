import type { Ref, RefObject } from 'react';
import type { Theme } from '@/content/stops';
import { TECH, type TechId, type TechUse } from '@/content/tech';
import type { Stage } from '@/lib/stage/stage';
import type { Action } from '@/lib/stage/scenes/types';

/**
 * What belongs to the artwork but has to be HTML: the tag beside the pointer,
 * the card of the technology that was picked, and plain buttons for everything
 * the pointer can do, which show themselves when a keyboard reaches them.
 */

export function Hint({ ref, theme }: { ref: Ref<HTMLDivElement>; theme: Theme }) {
  return (
    <div ref={ref} className="hint" data-theme={theme} aria-hidden="true">
      <span />
    </div>
  );
}

export function TechCard({ ref, use, theme }: { ref: Ref<HTMLDivElement>; use: TechUse | null; theme: Theme }) {
  return (
    <div ref={ref} className="tech-card" data-theme={theme} data-on={use ? '' : undefined} aria-live="polite">
      {use && (
        <div key={use.id}>
          <strong>{TECH[use.id].label}</strong>
          <p>{use.how}</p>
        </div>
      )}
    </div>
  );
}

export function Controls({ stage, actions, uses, tech }: { stage: RefObject<Stage | null>; actions: readonly Action[]; uses: readonly TechUse[]; tech: TechId | null }) {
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
      {uses.map((u) => (
        <button key={u.id} type="button" aria-pressed={tech === u.id} onClick={() => stage.current?.showTech(tech === u.id ? null : u.id)}>
          {TECH[u.id].label}
        </button>
      ))}
    </section>
  );
}
