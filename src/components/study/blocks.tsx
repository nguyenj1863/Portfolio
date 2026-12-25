import type { ReactNode } from 'react';

/** the parts a case study is put together from; what is shown in them is each study's own */

export function Facts({ of }: { of: [name: string, value: ReactNode][] }) {
  return (
    <dl className="facts">
      {of.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** a heading, and what there is to say about it beside it */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="part">
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

/** a few figures worth remembering */
export function Numbers({ of }: { of: [value: string, what: string][] }) {
  return (
    <dl className="numbers">
      {of.map(([v, what]) => (
        <div key={what}>
          <dt>{what}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
