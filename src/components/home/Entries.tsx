import Link from 'next/link';
import { FiGithub, FiPlayCircle } from 'react-icons/fi';
import { SiDevpost } from 'react-icons/si';
import { LuArrowUpRight, LuArrowRight } from 'react-icons/lu';
import type { Experience } from '@/content/experience';
import type { Project } from '@/content/projects';
import { TechList } from '@/content/tech';
import { THEMES } from '@/content/themes';
import { Still } from '@/components/studio/Still';

/**
 * One track of the record: a job or a project. The text panel is plain,
 * complete HTML; the 3D scene behind it is decoration described by
 * `scene` for anyone who can't see it.
 */
export function JobEntry({ job, index, total }: { job: Experience; index: number; total: number }) {
  const titleId = `${job.id}-title`;
  return (
    <article id={job.id} className="entry" data-chapter={job.chapter} data-theme={THEMES[job.chapter]} aria-labelledby={titleId}>
      <div className="entry-stage" aria-hidden="true">
        <Still chapter={job.chapter} />
      </div>
      <div className="panel entry-panel">
        <p className="eyebrow">
          <span className="eyebrow-track">{job.track}</span>
          <span>
            Experience · {index + 1}/{total}
          </span>
        </p>
        <h3 id={titleId} className="entry-title" tabIndex={-1}>
          {job.org}
        </h3>
        <p className="entry-meta">
          <span>{job.role}</span>
          <span aria-hidden="true">·</span>
          <span>{job.dates}</span>
          {job.orgNote ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="entry-note">{job.orgNote}</span>
            </>
          ) : null}
        </p>
        <p className="entry-summary">{job.summary}</p>
        <ul className="outcomes" aria-label="Results">
          {job.outcomes.map((o) => (
            <li key={o.label} className="outcome">
              <span className="outcome-value">{o.value}</span>
              <span className="outcome-label">{o.label}</span>
            </li>
          ))}
        </ul>
        {job.tech ? <TechList ids={job.tech} label={job.techLabel ?? `Technologies used at ${job.org}`} /> : null}
        {job.techLabel ? <p className="tech-caption">{job.techLabel}</p> : null}
        <p className="sr-only">Scene: {job.scene}</p>
      </div>
    </article>
  );
}

export function ProjectEntry({ project, index, total }: { project: Project; index: number; total: number }) {
  const titleId = `${project.slug}-title`;
  const l = project.links;
  return (
    <article id={project.slug} className="entry" data-chapter={project.chapter} data-theme={THEMES[project.chapter]} aria-labelledby={titleId}>
      <div className="entry-stage" aria-hidden="true">
        <Still chapter={project.chapter} />
      </div>
      <div className="panel entry-panel">
        <p className="eyebrow">
          <span className="eyebrow-track">{project.track}</span>
          <span>
            Projects · {index + 1}/{total}
          </span>
        </p>
        <h3 id={titleId} className="entry-title" tabIndex={-1}>
          {project.name}
        </h3>
        <p className="entry-meta">
          <span>{project.context.includes(project.date) ? project.context : `${project.context} · ${project.date}`}</span>
        </p>
        <p className="entry-summary">{project.tagline}</p>
        {project.achievement ? (
          <p className="achievement">
            <span className="achievement-dot" aria-hidden="true" />
            {project.achievement}
          </p>
        ) : null}
        <TechList ids={project.tech} label={`Technologies used in ${project.name}`} />
        <div className="entry-links">
          <Link href={`/work/${project.slug}`} className="btn btn-primary btn-sm">
            Case study <LuArrowRight aria-hidden="true" />
          </Link>
          {l.github ? (
            <a href={l.github} className="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer">
              <FiGithub aria-hidden="true" /> Code <span className="sr-only">for {project.name} on GitHub</span>
            </a>
          ) : null}
          {l.devpost ? (
            <a href={l.devpost} className="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer">
              <SiDevpost aria-hidden="true" /> Devpost <span className="sr-only">page for {project.name}</span>
            </a>
          ) : null}
          {l.video ? (
            <a href={l.video} className="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer">
              <FiPlayCircle aria-hidden="true" /> Video <span className="sr-only">of {project.name}</span>
            </a>
          ) : null}
          {l.demo ? (
            <a href={l.demo} className="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer">
              <LuArrowUpRight aria-hidden="true" /> Live demo
            </a>
          ) : null}
        </div>
        {project.linkNote ? <p className="link-note">{project.linkNote}</p> : null}
        {project.sceneNote ? <p className="link-note">{project.sceneNote}</p> : null}
        <p className="sr-only">Scene: {project.scene}</p>
      </div>
    </article>
  );
}
