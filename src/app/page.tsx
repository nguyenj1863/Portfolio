import Link from 'next/link';
import { LuArrowDown, LuArrowRight } from 'react-icons/lu';
import { EXPERIENCE, BONUS } from '@/content/experience';
import { PROJECTS } from '@/content/projects';
import { INTRO, SOCIALS } from '@/content/site';
import { TechList } from '@/content/tech';
import { JobEntry, ProjectEntry } from '@/components/home/Entries';
import { NowSpinning } from '@/components/misc/NowSpinning';
import { AlbumSleeves } from '@/components/home/AlbumSleeves';
import { RecommendForm } from '@/components/misc/RecommendForm';
import { IntroPanel } from '@/components/home/IntroPanel';
import { THEMES } from '@/content/themes';
import { Still } from '@/components/studio/Still';
import albums from '../../public/data/albums.json';

/**
 * The record, side A to side B. Each <section> is a track in the bottom nav;
 * each [data-chapter] block is a scene in the studio. All content is plain
 * HTML in reading order; the 3D canvas behind it only illustrates.
 */
export default function HomePage() {
  const email = SOCIALS.find((s) => s.key === 'email')!;
  return (
    <>
      <section id="intro" data-track="intro" className="track-section" aria-labelledby="intro-title">
        <div className="chapter chapter-intro" data-chapter="home" data-theme={THEMES.home}>
          <Still chapter="home" />
          <IntroPanel text={INTRO} />
        </div>
      </section>

      <section id="experience" data-track="experience" className="track-section" aria-labelledby="experience-title">
        <div className="section-head" data-chapter="karbon" data-theme={THEMES.karbon}>
          <div className="panel head-panel">
            <p className="eyebrow">
              <span className="eyebrow-track">02</span>
              <span>Side A</span>
            </p>
            <h2 id="experience-title" className="section-title" tabIndex={-1}>
              Experience
            </h2>
            <ol className="tracklist" aria-label="Jobs">
              {EXPERIENCE.map((j) => (
                <li key={j.id}>
                  <a href={`#${j.id}`} className="tracklist-row">
                    <span className="tl-n">{j.track}</span>
                    <span className="tl-name">{j.org}</span>
                    <span className="tl-role">{j.role}</span>
                    <span className="tl-date">{j.dates}</span>
                  </a>
                </li>
              ))}
            </ol>
            <p className="head-hint">
              <LuArrowDown aria-hidden="true" /> Scroll through each track, or{' '}
              <Link href="/overview" className="text-link">
                see everything on one page
              </Link>
              .
            </p>
          </div>
        </div>
        {EXPERIENCE.map((job, i) => (
          <JobEntry key={job.id} job={job} index={i} total={EXPERIENCE.length} />
        ))}
        <div className="bonus" data-chapter="codeninjas" data-theme={THEMES.codeninjas}>
          <div className="panel bonus-panel">
            <p className="eyebrow">
              <span className="eyebrow-track">A5</span>
              <span>Bonus track</span>
            </p>
            <h3 className="bonus-title">
              {BONUS.org} <span className="bonus-role">· {BONUS.role}</span>
            </h3>
            <p className="entry-meta">{BONUS.dates}</p>
            <p className="entry-summary">{BONUS.summary}</p>
            <TechList ids={BONUS.tech} label="Language used on Roblox" />
          </div>
        </div>
      </section>

      <section id="projects" data-track="projects" className="track-section" aria-labelledby="projects-title">
        <div className="section-head" data-chapter="studypet" data-theme={THEMES.studypet}>
          <div className="panel head-panel">
            <p className="eyebrow">
              <span className="eyebrow-track">03</span>
              <span>Side B</span>
            </p>
            <h2 id="projects-title" className="section-title" tabIndex={-1}>
              Projects
            </h2>
            <ol className="tracklist" aria-label="Projects">
              {PROJECTS.map((p) => (
                <li key={p.slug}>
                  <a href={`#${p.slug}`} className="tracklist-row">
                    <span className="tl-n">{p.track}</span>
                    <span className="tl-name">{p.name}</span>
                    <span className="tl-role">{p.achievement ?? p.context}</span>
                    <span className="tl-date">{p.date}</span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </div>
        {PROJECTS.map((p, i) => (
          <ProjectEntry key={p.slug} project={p} index={i} total={PROJECTS.length} />
        ))}
      </section>

      <section id="about" data-track="about" className="track-section" aria-labelledby="about-title">
        <div className="chapter chapter-about" data-chapter="about" data-theme={THEMES.about}>
          <Still chapter="about" />
          <div className="panel about-panel">
            <p className="eyebrow">
              <span className="eyebrow-track">04</span>
              <span>Liner notes</span>
            </p>
            <h2 id="about-title" className="section-title" tabIndex={-1}>
              About Me
            </h2>
            <div className="prose">
              <p>
                I&rsquo;m a Computer Science student at the University of Guelph (Bachelor of Computing, co-op, with a
                minor in Statistics), graduating in April 2028. I like building practical things and learning by actually
                implementing them.
              </p>
              <p>
                I got into programming by making games on Roblox. Making something other people could actually play hooked
                me, and that pull towards things people can interact with is still behind most of what I build: AI
                engineering, computer vision, interactive applications, games and graphics.
              </p>
              <p>
                When I&rsquo;m not in VS Code, you&rsquo;ll probably find me sketching, flipping through records or trying a
                new matcha spot. I also make an unnecessary number of playlists, with a soft spot for hip-hop and R&amp;B.
              </p>
            </div>
            <div className="about-music">
              <h3 className="sub-title">On the turntable</h3>
              <NowSpinning />
            </div>
          </div>
        </div>
        <div className="chapter chapter-sleeves" data-chapter="about" data-theme={THEMES.about}>
          <div className="panel sleeves-panel">
            <h3 className="sub-title">Favourite records</h3>
            <p className="muted">The list changes often. Hover or focus a sleeve for its title; the arrow keys move along the shelf.</p>
            <AlbumSleeves albums={albums} />
            <h3 className="sub-title mt-10">Recommend me something</h3>
            <p className="muted">I&rsquo;m not picky and I love listening to new things.</p>
            <RecommendForm />
          </div>
        </div>
      </section>

      <section id="contact" data-track="contact" className="track-section" aria-labelledby="contact-title">
        <div className="chapter chapter-contact" data-chapter="contact" data-theme={THEMES.contact}>
          <Still chapter="contact" />
          <div className="panel contact-panel">
            <p className="eyebrow">
              <span className="eyebrow-track">05</span>
              <span>Run-out groove</span>
            </p>
            <h2 id="contact-title" className="section-title" tabIndex={-1}>
              Say hi
            </h2>
            <p className="contact-lede">
              Whether it&rsquo;s a role, a project or a record recommendation, the fastest way to reach me is email.
            </p>
            <a href={email.href} className="contact-email">
              {email.href.replace('mailto:', '')} <LuArrowRight aria-hidden="true" />
            </a>
            <ul className="contact-links">
              {SOCIALS.filter((s) => s.key !== 'email').map((s) => (
                <li key={s.key}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className="text-link">
                    {s.label}
                  </a>
                </li>
              ))}
              <li>
                <Link href="/overview" className="text-link">
                  One-page overview
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
