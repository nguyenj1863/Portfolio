import { FiGithub, FiPlayCircle } from 'react-icons/fi';
import { LuExternalLink } from 'react-icons/lu';
import { SiDevpost } from 'react-icons/si';
import type { Project } from '@/content/projects';

/** External links for a project, as quiet pills. Each opens in a new tab. */
export function ProjectLinks({ project }: { project: Project }) {
  const { github, demo, devpost, video } = project.links;
  const links = [
    github && { href: github, label: 'GitHub', Icon: FiGithub },
    demo && { href: demo, label: 'Live demo', Icon: LuExternalLink },
    devpost && { href: devpost, label: 'Devpost', Icon: SiDevpost },
    video && { href: video, label: 'Demo video', Icon: FiPlayCircle },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof FiGithub }[];

  if (!links.length && !project.linkNote) return null;
  return (
    <>
      {links.map(({ href, label, Icon }) => (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="pill pill--quiet"
          aria-label={`${project.name} on ${label} (opens in a new tab)`}
        >
          <Icon aria-hidden="true" />
          {label}
        </a>
      ))}
      {project.linkNote && <span className="self-center text-sm font-light text-muted">{project.linkNote}</span>}
    </>
  );
}
