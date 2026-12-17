import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LuArrowLeft, LuArrowRight } from 'react-icons/lu';
import { CloudSlot } from '@/components/stage/CloudSlot';
import { Sparkle } from '@/components/ui/SectionHeading';
import { ProjectLinks } from '@/components/work/ProjectLinks';
import { PROJECTS, projectBySlug, contextLine } from '@/content/projects';
import { TechList } from '@/content/tech';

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

export default async function CaseStudyPage({ params }: Params) {
  const p = projectBySlug((await params).slug);
  if (!p) notFound();
  const i = PROJECTS.indexOf(p);
  const prev = PROJECTS[(i - 1 + PROJECTS.length) % PROJECTS.length];
  const next = PROJECTS[(i + 1) % PROJECTS.length];

  return (
    <article>
      <Link href="/work" className="pill pill--quiet mb-8">
        <LuArrowLeft aria-hidden="true" />
        All projects
      </Link>

      <header className="case-hero">
        <div>
          <p className="project-context">
            {contextLine(p)}
          </p>
          <h1 className="case-title mt-2">{p.name}</h1>
          <p className="project-tagline mt-2">{p.tagline}</p>
          {p.achievement && (
            <p className="project-meta">
              <span className="achievement">
                <Sparkle size={13} filled />
                {p.achievement}
              </span>
            </p>
          )}
          <div className="mt-5">
            <TechList ids={p.tech} label={`Technologies used in ${p.name}`} />
          </div>
          <div className="project-actions">
            <ProjectLinks project={p} />
          </div>
        </div>
        <div>
          <CloudSlot shape={p.cloud} label={p.cloudLabel} />
          {p.cloudNote && <p className="mt-1 text-center font-mono text-xs text-muted">{p.cloudNote}</p>}
        </div>
      </header>

      <div className="prose-site max-w-3xl">
        <section className="case-section" aria-labelledby="overview">
          <h2 id="overview">Overview</h2>
          <p>{p.caseStudy.overview}</p>
        </section>
        <section className="case-section" aria-labelledby="role">
          <h2 id="role">What I did</h2>
          <p>{p.role}</p>
        </section>
        <section className="case-section" aria-labelledby="how">
          <h2 id="how">How it works</h2>
          <ul className="xp-points">
            {p.caseStudy.technical.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      </div>

      {p.media.length > 0 && (
        <section className="case-section" aria-labelledby="screens">
          <h2 id="screens" className="prose-site">
            Screens
          </h2>
          <div className="case-media">
            {p.media.map((m) => (
              <figure key={m.src}>
                <Image
                  src={m.src}
                  alt={m.alt}
                  width={m.width}
                  height={m.height}
                  sizes="(max-width: 767px) 100vw, (max-width: 1023px) 90vw, 40vw"
                  unoptimized={m.src.endsWith('.gif')}
                />
                {m.caption && <figcaption>{m.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}

      <div className="prose-site max-w-3xl">
        <section className="case-section" aria-labelledby="reflection">
          <h2 id="reflection">Reflection</h2>
          <p>{p.caseStudy.reflection}</p>
        </section>
        {p.caseStudy.note && <p className="case-note">{p.caseStudy.note}</p>}
      </div>

      <nav className="case-nav" aria-label="More projects">
        <Link href={`/work/${prev.slug}`} className="pill pill--quiet">
          <LuArrowLeft aria-hidden="true" />
          {prev.name}
        </Link>
        <Link href={`/work/${next.slug}`} className="pill pill--quiet">
          {next.name}
          <LuArrowRight aria-hidden="true" />
        </Link>
      </nav>
    </article>
  );
}
