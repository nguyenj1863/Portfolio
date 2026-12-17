import type { Metadata } from 'next';
import Link from 'next/link';
import { LuArrowRight } from 'react-icons/lu';
import { CloudSlot } from '@/components/stage/CloudSlot';
import { SectionHeading, Sparkle } from '@/components/ui/SectionHeading';
import { ProjectLinks } from '@/components/work/ProjectLinks';
import { PROJECTS, contextLine } from '@/content/projects';
import { TechList } from '@/content/tech';

export const metadata: Metadata = {
  title: 'Recent Projects',
  description:
    'Recent projects by John Nguyen: a local-AI study assistant, an SMS maternal-health triage prototype, a motion-controlled game that placed 3rd at DandyHacks 2025, and more.',
};

export default function WorkPage() {
  return (
    <div>
      <SectionHeading as="h1" rotate={-6}>
        Recent Projects
      </SectionHeading>
      <p className="prose-site mb-10 max-w-2xl font-light">
        A few things I&rsquo;ve built recently. Each card opens a short case study on how it works and what I learned.
      </p>
      <ol className="projects">
        {PROJECTS.map((p) => (
          <li key={p.slug} className="card project">
            <div className="project-visual">
              <CloudSlot shape={p.cloud} label={p.cloudLabel} />
              {p.cloudNote && <p className="mt-1 text-center font-mono text-xs text-muted">{p.cloudNote}</p>}
            </div>
            <div>
              <p className="project-context">
                {contextLine(p)}
              </p>
              <h2 className="project-title mt-1">
                <Link href={`/work/${p.slug}`}>{p.name}</Link>
              </h2>
              <p className="project-tagline">{p.tagline}</p>
              {p.achievement && (
                <p className="project-meta">
                  <span className="achievement">
                    <Sparkle size={13} filled />
                    {p.achievement}
                  </span>
                </p>
              )}
              <p className="prose-site mt-3 font-light leading-relaxed">{p.summary}</p>
              <div className="mt-4">
                <TechList ids={p.tech} label={`Technologies used in ${p.name}`} />
              </div>
              <div className="project-actions">
                <Link href={`/work/${p.slug}`} className="pill" aria-label={`Case study: ${p.name}`}>
                  Case study
                  <LuArrowRight aria-hidden="true" />
                </Link>
                <ProjectLinks project={p} />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
