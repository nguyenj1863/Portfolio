import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LuArrowLeft, LuArrowRight } from 'react-icons/lu';
import { ProjectLinks } from '@/components/work/ProjectLinks';
import { PROJECTS, projectBySlug, contextLine } from '@/content/projects';
import { TechList } from '@/content/tech';
import { THEMES } from '@/content/themes';

type Params = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return PROJECTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = projectBySlug((await params).slug);
  if (!p) return {};
  return {
    title: p.name,
    description: `${p.tagline} ${p.achievement ? p.achievement + '. ' : ''}${p.summary}`.slice(0, 300),
  };
}

/** Optional case study: the long version of a project's track. */
export default async function CaseStudyPage({ params }: Params) {
  const p = projectBySlug((await params).slug);
  if (!p) notFound();
  const i = PROJECTS.indexOf(p);
  const prev = PROJECTS[(i - 1 + PROJECTS.length) % PROJECTS.length];
  const next = PROJECTS[(i + 1) % PROJECTS.length];

  return (
    <article className="page page-case chapter-solid" data-theme={THEMES[p.chapter]} data-chapter={p.chapter}>
      <div className="page-inner">
        <Link href={`/#${p.slug}`} className="btn btn-ghost btn-sm back-link">
          <LuArrowLeft aria-hidden="true" /> Back to the record
        </Link>
        <header className="case-head">
          <p className="eyebrow">
            <span className="eyebrow-track">{p.track}</span>
            <span>{contextLine(p)}</span>
          </p>
          <h1 className="case-title">{p.name}</h1>
          <p className="case-tagline">{p.tagline}</p>
          {p.achievement ? (
            <p className="achievement">
              <span className="achievement-dot" aria-hidden="true" />
              {p.achievement}
            </p>
          ) : null}
          <TechList ids={p.tech} label={`Technologies used in ${p.name}`} />
          <div className="entry-links">
            <ProjectLinks project={p} />
          </div>
        </header>

        <div className="case-body prose">
          <section aria-labelledby="overview">
            <h2 id="overview">Overview</h2>
            <p>{p.caseStudy.overview}</p>
          </section>
          <section aria-labelledby="role">
            <h2 id="role">What I did</h2>
            <p>{p.role}</p>
          </section>
          <section aria-labelledby="how">
            <h2 id="how">How it works</h2>
            <ul className="case-points">
              {p.caseStudy.technical.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
          {p.media.length > 0 && (
            <section aria-labelledby="screens">
              <h2 id="screens">Screens</h2>
              <div className="case-media">
                {p.media.map((m) => (
                  <figure key={m.src}>
                    <Image
                      src={m.src}
                      alt={m.alt}
                      width={m.width}
                      height={m.height}
                      sizes="(max-width: 1023px) 92vw, 760px"
                      unoptimized={m.src.endsWith('.gif')}
                    />
                    {m.caption && <figcaption>{m.caption}</figcaption>}
                  </figure>
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="reflection">
            <h2 id="reflection">Reflection</h2>
            <p>{p.caseStudy.reflection}</p>
          </section>
          {p.caseStudy.note && <p className="case-note">{p.caseStudy.note}</p>}
        </div>

        <nav className="case-nav" aria-label="More projects">
          <Link href={`/work/${prev.slug}`} className="btn btn-ghost btn-sm">
            <LuArrowLeft aria-hidden="true" /> {prev.name}
          </Link>
          <Link href={`/work/${next.slug}`} className="btn btn-ghost btn-sm">
            {next.name} <LuArrowRight aria-hidden="true" />
          </Link>
        </nav>
      </div>
    </article>
  );
}
