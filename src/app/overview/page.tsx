import type { Metadata } from 'next';
import Link from 'next/link';
import { EXPERIENCE, BONUS } from '@/content/experience';
import { PROJECTS, contextLine } from '@/content/projects';
import { SKILL_GROUPS } from '@/content/skills';
import { SOCIALS, INTRO } from '@/content/site';
import { TechList } from '@/content/tech';

export const metadata: Metadata = {
  title: 'Overview',
  description: 'John Nguyen on one page: experience, projects, skills and how to get in touch.',
};

/**
 * Everything on one quiet page for recruiters: no studio, no animation,
 * nothing to wait for. Same content as the homepage tracks.
 */
export default function OverviewPage() {
  return (
    <div className="page page-overview chapter-solid" data-theme="light" data-chapter="contact">
      <div className="page-inner">
        <header className="ov-head">
          <p className="eyebrow">
            <span className="eyebrow-track">A+B</span>
            <span>The whole record on one page</span>
          </p>
          <h1 className="case-title">John Nguyen</h1>
          <p className="case-tagline">{INTRO}</p>
          <ul className="ov-contact" aria-label="Contact">
            {SOCIALS.map((s) => (
              <li key={s.key}>
                <a href={s.href} className="text-link" {...(s.key !== 'email' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  {s.key === 'email' ? s.href.replace('mailto:', '') : s.label}
                </a>
              </li>
            ))}
          </ul>
        </header>

        <section aria-labelledby="ov-exp" className="ov-section">
          <h2 id="ov-exp" className="ov-title">
            Experience
          </h2>
          <ol className="ov-list">
            {EXPERIENCE.map((j) => (
              <li key={j.id} className="ov-item">
                <div className="ov-item-head">
                  <h3>
                    {j.org} <span className="ov-role">· {j.role}</span>
                  </h3>
                  <p className="ov-date">{j.dates}</p>
                </div>
                <p>{j.summary}</p>
                <ul className="ov-outcomes">
                  {j.outcomes.map((o) => (
                    <li key={o.label}>
                      <strong>{o.value}</strong> {o.label}
                    </li>
                  ))}
                </ul>
                {j.tech ? <TechList ids={j.tech} label={j.techLabel ?? `Technologies used at ${j.org}`} /> : null}
              </li>
            ))}
            <li className="ov-item">
              <div className="ov-item-head">
                <h3>
                  {BONUS.org} <span className="ov-role">· {BONUS.role}</span>
                </h3>
                <p className="ov-date">{BONUS.dates}</p>
              </div>
              <p>{BONUS.summary}</p>
            </li>
          </ol>
        </section>

        <section aria-labelledby="ov-proj" className="ov-section">
          <h2 id="ov-proj" className="ov-title">
            Projects
          </h2>
          <ol className="ov-list">
            {PROJECTS.map((p) => (
              <li key={p.slug} className="ov-item">
                <div className="ov-item-head">
                  <h3>
                    <Link href={`/work/${p.slug}`} className="text-link">
                      {p.name}
                    </Link>
                  </h3>
                  <p className="ov-date">{contextLine(p)}</p>
                </div>
                <p>{p.tagline}</p>
                {p.achievement ? <p className="ov-achievement">{p.achievement}</p> : null}
                <TechList ids={p.tech} label={`Technologies used in ${p.name}`} />
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="ov-skills" className="ov-section">
          <h2 id="ov-skills" className="ov-title">
            Skills
          </h2>
          <div className="ov-skills">
            {SKILL_GROUPS.map((g) => (
              <div key={g.category}>
                <h3 className="ov-skill-title">{g.category}</h3>
                <TechList ids={g.items} label={g.category} />
              </div>
            ))}
          </div>
        </section>

        <p className="ov-foot">
          <Link href="/" className="btn btn-primary btn-sm">
            Back to the studio
          </Link>
        </p>
      </div>
    </div>
  );
}
