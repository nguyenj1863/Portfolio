import type { ReactNode } from 'react';

/** a heading, and what there is to say about it: beside it where there is room, under it on a phone */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="part">
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}
