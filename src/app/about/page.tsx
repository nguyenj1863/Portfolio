import type { Metadata } from 'next';
import Link from 'next/link';
import { ExperienceList } from '@/components/about/ExperienceList';
import { SectionHeading } from '@/components/ui/SectionHeading';
import { EXPERIENCE } from '@/content/experience';
import { SKILL_GROUPS } from '@/content/skills';
import { TechList } from '@/content/tech';

export const metadata: Metadata = {
  title: 'About',
  description:
    'About John Nguyen: Computer Science at the University of Guelph, experience as an AI engineer and software engineer, and the tools he builds with.',
};

export default function AboutPage() {
  return (
    <article>
      <SectionHeading as="h1" rotate={-8}>
        Hi, I&rsquo;m John!
      </SectionHeading>
      <div className="about-intro prose-site">
        <p>
          I&rsquo;m a Computer Science student at the University of Guelph (Bachelor of Computing, co-op, with a minor in
          Statistics), graduating in April 2028. I like building practical things and learning by actually implementing
          them.
        </p>
        <p>
          I got into programming by making games on Roblox and scripting them in Lua. A solo game I published passed
          10,000 plays, and I co-developed three multiplayer games along the way. Making something other people could
          actually play hooked me, and that pull towards things people can interact with is still behind most of what I
          build.
        </p>
        <p>
          These days I&rsquo;m most interested in AI engineering, machine learning and computer vision, alongside
          software engineering, interactive applications, game development, graphics programming and robotics. You can
          see where that has taken me in my{' '}
          <Link href="/work" className="text-link">
            recent projects
          </Link>
          .
        </p>
        <p>
          When I&rsquo;m not in VS Code, you&rsquo;ll probably find me sketching, flipping through records or trying a new
          matcha spot. I also make an unnecessary number of Spotify playlists, with a soft spot for hip-hop and R&amp;B (
          <Link href="/misc" className="text-link">
            here&rsquo;s what I&rsquo;m listening to
          </Link>
          ).
        </p>
      </div>

      <section aria-labelledby="experience" className="mt-16">
        <SectionHeading id="experience" rotate={-5}>
          Experience
        </SectionHeading>
        <ExperienceList
          techLists={EXPERIENCE.map((x) =>
            x.tech ? <TechList key={x.id} ids={x.tech} label={x.techLabel ?? `Technologies used at ${x.org}`} /> : null,
          )}
        />
      </section>

      <section aria-labelledby="skills" className="mt-16">
        <SectionHeading id="skills" rotate={6}>
          Technical Skills
        </SectionHeading>
        <div className="skills">
          {SKILL_GROUPS.map((g) => (
            <div key={g.category}>
              <h3>{g.category}</h3>
              <TechList ids={g.items} label={g.category} />
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
